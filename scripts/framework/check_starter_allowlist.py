#!/usr/bin/env python3
"""Check packages/starter/dependency-allowlist.json against an export of VideoQ at the fixed commit (E38-01, ADR-031).

usage: check_starter_allowlist.py [--facts OUT.json] <videoq export or clone> [allowlist.json] [inventory.json]
The VideoQ tree is read only (e.g. https://codeload.github.com/videoq-jp/videoq/tar.gz/<commit>, extracted outside
this repository). Nothing is written to it. CI has no VideoQ tree, so this is run by hand and its output recorded
in the ADR-031 block of planning/src/adrs.txt; tests/framework/starter-dependency-allowlist.test.ts checks the JSON
on its own. The starter itself is checked against the allowlist by packages/starter/scripts/check-dependencies.mjs
(npm run deps:check, E38-04, in CI); this script checks the allowlist against VideoQ and is not replaced by it.

Facts recomputed from the tree (and compared with the allowlist):
 (1) the sha256 of package-lock.json and the root "overrides"
 (2) for every direct dependency of the workspace manifests: the lockfile version resolved from each declaring
     workspace and the "license" field of that lockfile entry
 (3) import presence: the number of source files (.ts .tsx .js .mjs .cjs .jsx .mts .cts .css) that import the
     package (static/dynamic import, require, vi.mock, CSS @import/@plugin), in the whole tree and in the files
     that tests/fixtures/videoq-inventory.json classifies core/optional (longest matching path row)
 (4) the transitive closure of the core/optional direct dependencies in the lockfile (dependencies,
     optionalDependencies and non-optional peerDependencies, resolved with npm's nested node_modules lookup):
     package count and "license" histogram, and for every root override whether its target is in that closure
 (5) peer ranges named in "peer_constraints" equal the lockfile entry of the resolved package
 (6) design premises (design §26.2/26.4): no form library in the lockfile, apps/web does not import zod, msw is
     imported only from apps/web/.storybook/ and *.stories.* files, and the core/optional files that import
     "playwright" directly
 (7) uses that are not imports: a package's bin run in command position from a workspace package.json script
     (with the files it is given), tsconfig compilerOptions.types, `/// <reference types>` and require.resolve.
     Every such use of an excluded package from a core/optional manifest or file must be listed in
     "non_import_uses" of its excluded entry, with "on_extraction" saying how the extraction removes it; a use from
     a whole-extracted file fails like an import does
--facts writes the recomputed facts as JSON (used to author the allowlist).
Exit code 0 = all checks passed, 1 = mismatch (listed), 2 = usage error.
"""
import collections, hashlib, json, os, re, sys

argv = sys.argv[1:]
FACTS_OUT = None
if '--facts' in argv:
    i = argv.index('--facts')
    FACTS_OUT = argv[i + 1]
    del argv[i:i + 2]
if not argv:
    print(__doc__); sys.exit(2)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
R = argv[0]
AL = argv[1] if len(argv) > 1 else os.path.join(ROOT, 'packages', 'starter', 'dependency-allowlist.json')
INV = argv[2] if len(argv) > 2 else os.path.join(ROOT, 'tests', 'fixtures', 'videoq-inventory.json')
inv = json.load(open(INV, encoding='utf8'))
errors = []

FORM_LIBS = ['react-hook-form', 'formik', '@tanstack/react-form', 'final-form', 'react-final-form', '@hookform/resolvers']
SRC_EXT = ('.ts', '.tsx', '.js', '.mjs', '.cjs', '.jsx', '.mts', '.cts', '.css')
SPEC = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|vi\.mock\(\s*|@import\s+(?:url\()?|@plugin\s+)['"]([^'"\n]+)['"]""")


def check(cond, msg):
    if not cond:
        errors.append(msg)


def pkg_of(spec):
    if spec.startswith(('.', '/', 'node:', '@/', 'virtual:', 'cloudflare:')):
        return None
    parts = spec.split('/')
    return '/'.join(parts[:2]) if spec.startswith('@') else parts[0]


lock_raw = open(os.path.join(R, 'package-lock.json'), 'rb').read()
lock = json.loads(lock_raw)
pk = lock['packages']
root_manifest = json.load(open(os.path.join(R, 'package.json'), encoding='utf8'))


def resolve(base, name):
    """npm's lookup: <base>/node_modules/<name>, then each enclosing node_modules up to the root."""
    while True:
        cand = f'{base}/node_modules/{name}' if base else f'node_modules/{name}'
        if cand in pk:
            e = pk[cand]
            return e['resolved'] if e.get('link') else cand
        if not base:
            return None
        i = base.rfind('/node_modules/')
        base = base[:i] if i != -1 else ''


# (2) direct dependencies per workspace
MANIFESTS = sorted({d['manifest'] for dep in inv['dependencies'] for d in dep['declared']})
cls = {d['name']: d['classification'] for d in inv['dependencies']}
direct = {}
for mf in MANIFESTS:
    ws = os.path.dirname(mf)
    m = json.load(open(os.path.join(R, mf), encoding='utf8'))
    for section in ('dependencies', 'devDependencies', 'optionalDependencies'):
        for name, rng in (m.get(section) or {}).items():
            key = resolve(ws, name)
            e = pk.get(key, {}) if key else {}
            d = direct.setdefault(name, {'declared': [], 'licenses': set()})
            # a workspace package (link) is recorded as link:<path>, as in the inventory
            link = key is not None and 'node_modules/' not in key
            d['declared'].append({'manifest': mf, 'section': section, 'range': rng, 'resolved': f'link:{key}' if link else e.get('version')})
            if e.get('version'):
                d['licenses'].add(e.get('license') or 'UNKNOWN')
check(set(direct) == set(cls), f'direct dependency set differs from inventory: {sorted(set(direct) ^ set(cls))}')

# (3) imports
files = []
for d, dirs, fs in os.walk(R):
    dirs[:] = [x for x in dirs if x not in ('node_modules', '.git')]
    files += [os.path.relpath(os.path.join(d, f), R) for f in fs if f.endswith(SRC_EXT)]
files.sort()
importers = collections.defaultdict(set)
for f in files:
    try:
        text = open(os.path.join(R, f), encoding='utf8').read()
    except (UnicodeDecodeError, OSError):
        continue
    for mm in SPEC.finditer(text):
        p = pkg_of(mm.group(1))
        if p:
            importers[p].add(f)


def owner(f):
    best = None
    for p in inv['paths']:
        hit = f.startswith(p['path']) if p['kind'] == 'dir' else f == p['path']
        if hit and (best is None or len(p['path']) > len(best['path'])):
            best = p
    return best


def extracted(f):
    return (owner(f) or {}).get('classification') in ('core', 'optional')


# (4) closure of core/optional direct dependencies of the core workspaces (apps/docs and apps/demo-video are excluded)
core_ws = {p['path'] for p in inv['packages'] if p['classification'] == 'core' and p['manager'].startswith('npm workspace')}
seeds = []
for mf in MANIFESTS:
    ws = os.path.dirname(mf)
    if (ws or 'package.json') not in core_ws:
        continue
    m = json.load(open(os.path.join(R, mf), encoding='utf8'))
    for section in ('dependencies', 'devDependencies', 'optionalDependencies'):
        for name in (m.get(section) or {}):
            if cls.get(name) in ('core', 'optional'):
                k = resolve(ws, name)
                if k:
                    seeds.append(k)
seen, stack = set(), list(seeds)
while stack:
    k = stack.pop()
    if k in seen:
        continue
    seen.add(k)
    e = pk.get(k, {})
    meta = e.get('peerDependenciesMeta') or {}
    names = list((e.get('dependencies') or {})) + list((e.get('optionalDependencies') or {}))
    names += [n for n in (e.get('peerDependencies') or {}) if not (meta.get(n) or {}).get('optional')]
    for n in names:
        r = resolve(k, n)
        if r and r not in seen:
            stack.append(r)
closure = sorted(k for k in seen if pk.get(k, {}).get('version'))
lic_hist = collections.Counter(pk[k].get('license') or 'UNKNOWN' for k in closure)
PERMISSIVE = {'MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'BlueOak-1.0.0', 'CC0-1.0',
              '(MIT OR CC0-1.0)', 'MIT OR Apache-2.0', 'Apache-2.0 AND MIT', 'MIT AND ISC'}
other_lic = collections.defaultdict(set)
for k in closure:
    lic = pk[k].get('license') or 'UNKNOWN'
    if lic not in PERMISSIVE:
        other_lic[lic].add(f"{k.rsplit('node_modules/', 1)[-1]}@{pk[k]['version']}")
closure_names = {k.rsplit('node_modules/', 1)[-1] for k in closure}


def override_targets(spec_key):
    # "undici@7" -> undici ; nested objects name the parent and the overridden child
    return re.sub(r'(?<=.)@.*$', '', spec_key)


overrides = []
for key, val in (root_manifest.get('overrides') or {}).items():
    tgt = override_targets(key)
    if isinstance(val, dict):
        for child, cv in val.items():
            overrides.append({'key': f'{key} > {child}', 'value': cv, 'in_starter_closure': tgt in closure_names and child in closure_names})
    else:
        overrides.append({'key': key, 'value': val, 'in_starter_closure': tgt in closure_names})

# core/optional direct dependencies whose root copy (what root-level packages such as vitest, storybook and
# @vitest/browser-playwright resolve, typically as a peer) differs from the version the declaring workspace gets
split_versions = {}
for n, d in sorted(direct.items()):
    if cls.get(n) not in ('core', 'optional'):
        continue
    root_e = pk.get(f'node_modules/{n}', {})
    ws_versions = {x['manifest']: x['resolved'] for x in d['declared']}
    if root_e.get('version') and any(v != root_e['version'] for v in ws_versions.values()):
        split_versions[n] = {'root': root_e['version'], 'root_is_peer': bool(root_e.get('peer')), 'declared': ws_versions}
whole_excluded = sorted(f'{n}: {f}' for n in direct if cls.get(n) == 'excluded' for f in importers.get(n, ())
                        if extracted(f) and owner(f)['extraction'] == 'whole')

# (7) uses that are not imports: a bin run from a workspace package.json script, a tsconfig "types" entry,
# `/// <reference types>` and require.resolve. Recorded for every direct dependency; for the excluded ones every use
# from a core/optional manifest, tsconfig or file must be listed in "non_import_uses" of its allowlist entry.
bins = {}  # (workspace, bin name) -> package
for mf in MANIFESTS:
    ws = os.path.dirname(mf)
    for n in direct:
        k = resolve(ws, n)
        b = (pk.get(k, {}) if k else {}).get('bin') or {}
        for bn in (b if isinstance(b, dict) else {n.split('/')[-1]: b}):
            bins.setdefault((ws, bn), n)
SKIP_TOKENS = {'npx', 'exec', 'npm', 'cross-env', 'node', '--', 'env'}
non_import = collections.defaultdict(list)
for mf in MANIFESTS:
    ws = os.path.dirname(mf)
    m = json.load(open(os.path.join(R, mf), encoding='utf8'))
    for script, cmd in sorted((m.get('scripts') or {}).items()):
        for seg in re.split(r'&&|\|\||[;|]', cmd):
            toks = [t.strip('\'"') for t in seg.split()]
            toks = [t for t in toks if not re.match(r'^[A-Z_][A-Z0-9_]*=', t)]
            for i, t in enumerate(toks):
                n = bins.get((ws, t))
                if n is None or any(x not in SKIP_TOKENS and not x.startswith('-') for x in toks[:i]):
                    continue  # only a bin in command position (after env assignments, npx, npm exec, node, flags)
                refs = []
                for a in toks[i + 1:]:
                    p = os.path.normpath(os.path.join(ws, a))
                    if not a.startswith('-') and os.path.isfile(os.path.join(R, p)):
                        refs.append(p)
                non_import[n].append({'kind': 'script', 'manifest': mf, 'script': script, 'command': cmd.strip(), 'files': refs})
TYPES_REF = re.compile(r'^\s*///\s*<reference\s+types=["\']([^"\']+)["\']', re.M)
RESOLVE = re.compile(r'\brequire\.resolve\s*\(\s*[\'"]([^\'"\n]+)[\'"]')
for f in files:
    try:
        text = open(os.path.join(R, f), encoding='utf8').read()
    except (UnicodeDecodeError, OSError):
        continue
    for kind, rx in (('reference_types', TYPES_REF), ('require_resolve', RESOLVE)):
        for mm in rx.finditer(text):
            p = pkg_of(mm.group(1))
            for n in ({p, f'@types/{p}'} & set(direct)) if p else ():
                non_import[n].append({'kind': kind, 'files': [f]})
for d, dirs, fs in os.walk(R):
    dirs[:] = [x for x in dirs if x not in ('node_modules', '.git')]
    for fn in fs:
        if not (fn.startswith('tsconfig') and fn.endswith('.json')):
            continue
        f = os.path.relpath(os.path.join(d, fn), R)
        try:
            text = re.sub(r'^\s*//.*$', '', open(os.path.join(R, f), encoding='utf8').read(), flags=re.M)
            types = (json.loads(re.sub(r',(\s*[}\]])', r'\1', text)).get('compilerOptions') or {}).get('types') or []
        except (ValueError, OSError):
            continue
        for t in types:
            for n in {t, f'@types/{t}'} & set(direct):
                non_import[n].append({'kind': 'tsconfig_types', 'files': [f]})


def use_extracted(u):
    # a script counts when its manifest is core/optional and it runs a core/optional file (or names no file)
    if u['kind'] == 'script':
        return extracted(u['manifest']) and (not u['files'] or any(extracted(x) for x in u['files']))
    return any(extracted(x) for x in u['files'])


excluded_non_import = {n: sorted((u for u in non_import[n] if use_extracted(u)), key=lambda u: json.dumps(u, sort_keys=True))
                       for n in sorted(non_import) if cls.get(n) == 'excluded'}
excluded_non_import = {n: v for n, v in excluded_non_import.items() if v}
whole_excluded += sorted(f'{n}: {x} ({u["kind"]})' for n, us in excluded_non_import.items() for u in us
                         for x in u['files'] if extracted(x) and owner(x)['extraction'] == 'whole')

# (6) premises
msw_files = sorted(importers.get('msw', set()))
facts = {
    'commit': inv['source']['commit'],
    'lockfile_sha256': hashlib.sha256(lock_raw).hexdigest(),
    'lockfile_version': lock.get('lockfileVersion'),
    'lockfile_packages': sum(1 for k, e in pk.items() if k and e.get('version')),
    'overrides': overrides,
    'direct': {
        n: {
            'declared': d['declared'],
            'licenses': sorted(d['licenses']),
            'import_files': len(importers.get(n, ())),
            'import_files_extracted': sorted(f for f in importers.get(n, ()) if extracted(f)),
        } for n, d in sorted(direct.items())
    },
    'closure': {'packages': len(closure), 'licenses': dict(sorted(lic_hist.items())),
                'not_permissive': {k: sorted(v) for k, v in sorted(other_lic.items())}},
    'split_versions': split_versions,
    'excluded_imported_by_whole_files': whole_excluded,
    'non_import_uses': {n: len(v) for n, v in sorted(non_import.items())},
    'excluded_non_import_uses_extracted': excluded_non_import,
    'premises': {
        'form_libraries_in_lockfile': sorted({n for n in FORM_LIBS for k in pk if k.endswith('node_modules/' + n)}),
        'web_zod_importers': sorted(f for f in importers.get('zod', ()) if f.startswith('apps/web/')),
        'msw_importers_outside_storybook': [f for f in msw_files if not (f.startswith('apps/web/.storybook/') or '.stories.' in f)],
        'msw_importers': len(msw_files),
        'playwright_importers': len(importers.get('playwright', ())),
        'playwright_importers_extracted': sorted(f for f in importers.get('playwright', ()) if extracted(f)),
        'browser_playwright_importers': sorted(importers.get('@vitest/browser-playwright', ())),
    },
}
if FACTS_OUT:
    json.dump(facts, open(FACTS_OUT, 'w', encoding='utf8'), ensure_ascii=False, indent=1)

# ---- compare with the allowlist
if os.path.exists(AL):
    al = json.load(open(AL, encoding='utf8'))
    src = al['source']
    check(src['commit'] == facts['commit'], 'commit differs')
    check(src['lockfile_sha256'] == facts['lockfile_sha256'], f"lockfile sha256 {facts['lockfile_sha256']} != {src['lockfile_sha256']}")
    check(src['lockfile_packages'] == facts['lockfile_packages'], f"lockfile_packages {facts['lockfile_packages']} != {src['lockfile_packages']}")
    for p in al['packages'] + al['workspace_packages'] + al['excluded']:
        n = p['name']
        f = facts['direct'].get(n)
        v = p.get('videoq')
        if v is None:
            check(n not in facts['direct'], f'{n}: in VideoQ but has no "videoq" record')
            continue
        if f is None:
            errors.append(f'{n}: not a direct dependency of VideoQ'); continue
        check(sorted((d['manifest'], d['section'], d['range'], d['resolved']) for d in v['declared']) ==
              sorted((d['manifest'], d['section'], d['range'], d['resolved']) for d in f['declared']), f'{n}: declared/resolved differs: {f["declared"]}')
        check(v['licenses'] == f['licenses'], f'{n}: licenses {f["licenses"]} != {v["licenses"]}')
        check(v['import_files'] == f['import_files'], f'{n}: import_files {f["import_files"]} != {v["import_files"]}')
        check(v['import_files_extracted'] == len(f['import_files_extracted']), f'{n}: import_files_extracted {len(f["import_files_extracted"])} != {v["import_files_extracted"]}')
    al_over = {o['key']: o for o in al['overrides']['videoq']}
    check(set(al_over) == {o['key'] for o in overrides}, f'override keys differ: {sorted(set(al_over) ^ {o["key"] for o in overrides})}')
    for o in overrides:
        a = al_over.get(o['key'])
        if a:
            check(a['value'] == o['value'], f"override {o['key']}: value {o['value']} != {a['value']}")
            check(a['in_starter_closure'] == o['in_starter_closure'], f"override {o['key']}: in_starter_closure {o['in_starter_closure']} != {a['in_starter_closure']}")
    check(al['closure'] == facts['closure'], f"closure {facts['closure']} != {al['closure']}")
    for pc in al['peer_constraints']:
        k = None
        for d in facts['direct'].get(pc['package'], {}).get('declared', []):
            k = resolve(os.path.dirname(d['manifest']), pc['package'])
            break
        if pc['package'] not in facts['direct']:
            k = resolve('', pc['package'])
        got = (pk.get(k, {}).get('peerDependencies') or {}).get(pc['peer']) if k else None
        if 'videoq_range' in pc:
            check(got == pc['videoq_range'], f"peer {pc['package']} -> {pc['peer']}: {got} != {pc['videoq_range']}")
    pr = facts['premises']
    for item in al['design_diffs']:
        exp = item.get('videoq_fact')
        if isinstance(exp, dict) and 'key' in exp:
            check(pr.get(exp['key']) == exp['value'], f"premise {exp['key']}: {pr.get(exp['key'])} != {exp['value']}")
    mv = {m['name']: m['videoq'] for m in al['multiple_versions']}
    for n, v in split_versions.items():
        if n.startswith('@swc/core-linux-') and n != '@swc/core-linux-arm64-gnu':
            continue  # recorded once for the four @swc/core-linux-* binaries
        check(mv.get(n) == v, f'multiple_versions {n}: {v} != {mv.get(n)}')
    check(set(mv) <= set(split_versions), f'multiple_versions not in the lockfile: {sorted(set(mv) - set(split_versions))}')
    check(not whole_excluded, f'excluded packages imported by whole-extracted files: {whole_excluded}')
    for x in al['excluded']:
        want = excluded_non_import.get(x['name'], [])
        got = x.get('non_import_uses', [])
        key = lambda u: (u['kind'], u.get('manifest', ''), u.get('script', ''), tuple(u['files']))
        check(sorted(map(key, got)) == sorted(map(key, want)), f"{x['name']}: non_import_uses from core/optional parts {want} != {got}")
        if want:
            check(bool(x.get('on_extraction', '').strip()), f"{x['name']}: used by core/optional parts without an imported module; needs on_extraction")
else:
    errors.append(f'allowlist not found: {AL}')

print(f"commit {facts['commit']}: lockfile sha256 {facts['lockfile_sha256'][:12]}…, {facts['lockfile_packages']} lockfile packages, "
      f"{len(direct)} direct dependencies, starter closure {facts['closure']['packages']} packages, {len(overrides)} root overrides")
if errors:
    for e in errors:
        print('MISMATCH:', e)
    print(f'FAILED ({len(errors)})'); sys.exit(1)
print('OK')
