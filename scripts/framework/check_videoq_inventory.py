#!/usr/bin/env python3
"""Check tests/fixtures/videoq-inventory.json against a read-only clone of VideoQ at the fixed commit (E09-01).

usage: check_videoq_inventory.py <videoq clone> [inventory.json]
The clone must have full history (blame and log --follow are recomputed) and the fixed commit checked out or
present. Nothing is written to the clone. CI has no clone, so this is run by hand and its output recorded in
docs/framework/videoq-inventory.md; tests/framework/videoq-inventory.test.ts checks the JSON on its own.

Checks: (1) every inventory path exists at the commit, (2) every tracked file is covered by exactly one
longest-prefix path and covered_files matches, (3) the direct npm dependencies of every workspace manifest equal
the inventory (range, resolved version, all lockfile versions), (4) version_diffs and multiple_versions match the
lockfile, (5) non-author commits (git log --follow) and surviving non-author lines (git blame -M -C) for every
core/optional file match. Only author names are read from git; e-mail fields are never requested or printed.
Exit code 0 = all checks passed, 1 = mismatch (listed), 2 = usage error.
"""
import collections, json, os, re, subprocess, sys

if len(sys.argv) < 2:
    print(__doc__); sys.exit(2)
R = sys.argv[1]
INV = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..', 'tests', 'fixtures', 'videoq-inventory.json')
inv = json.load(open(INV, encoding='utf8'))
SHA = inv['source']['commit']
errors = []


def git(*a):
    return subprocess.run(['git', '-C', R, *a], capture_output=True, text=True, check=True).stdout


def check(cond, msg):
    if not cond:
        errors.append(msg)


files = [f for f in git('ls-tree', '-r', '--name-only', SHA).split('\n') if f]
check(len(files) == inv['source']['tracked_files'], f"tracked_files {len(files)} != {inv['source']['tracked_files']}")
check(int(git('rev-list', '--count', SHA)) == inv['source']['history_commits'], 'history_commits differs')

# (1)(2) paths
rules = {p['path']: p for p in inv['paths']}
fileset = set(files)
for p in rules:
    check(p in fileset if not p.endswith('/') else any(f.startswith(p) for f in files), f'path not at commit: {p}')


def owner(f):
    best = None
    for p in rules:
        if (p.endswith('/') and f.startswith(p)) or f == p:
            if best is None or len(p) > len(best):
                best = p
    return best


cover = collections.Counter()
inscope = []
for f in files:
    o = owner(f)
    check(o is not None, f'unclassified file: {f}')
    if o:
        cover[o] += 1
        if rules[o]['classification'] in ('core', 'optional'):
            inscope.append(f)
for p, e in rules.items():
    check(cover[p] == e['covered_files'], f"covered_files {p}: {cover[p]} != {e['covered_files']}")

# (3) dependencies
lock = json.load(open(os.path.join(R, 'package-lock.json'), encoding='utf8'))['packages']
ws_manifests = ['package.json']
for w in json.load(open(os.path.join(R, 'package.json'), encoding='utf8'))['workspaces']:
    if w.endswith('/*'):
        ws_manifests += [f for f in files if re.fullmatch(re.escape(w[:-1]) + r'[^/]+/package\.json', f)]
    else:
        ws_manifests.append(w + '/package.json')
recorded_manifests = {d['manifest'] for x in inv['dependencies'] for d in x['declared']}
check(recorded_manifests <= set(ws_manifests), f'inventory names a non-workspace manifest: {sorted(recorded_manifests - set(ws_manifests))}')
actual = collections.defaultdict(list)
for m in ws_manifests:
    j = json.load(open(os.path.join(R, m), encoding='utf8'))
    ws = m.rsplit('/package.json', 1)[0] if '/' in m else ''
    for sec in ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']:
        for n, v in (j.get(sec) or {}).items():
            res = None
            for c in ([ws + '/node_modules/' + n] if ws else []) + ['node_modules/' + n]:
                if c in lock:
                    res = ('link:' + lock[c]['resolved']) if lock[c].get('link') else lock[c].get('version')
                    break
            actual[n].append({'manifest': m, 'section': sec, 'range': v, 'resolved': res})
allv = collections.defaultdict(set)
for k, meta in lock.items():
    if k and 'version' in meta:
        allv[k.split('node_modules/')[-1]].add(meta['version'])
recorded = {d['name']: d for d in inv['dependencies']}
check(set(recorded) == set(actual), f'dependency set differs: missing {sorted(set(actual) - set(recorded))} extra {sorted(set(recorded) - set(actual))}')
for n, d in recorded.items():
    key = lambda e: (e['manifest'], e['section'])
    check(sorted(d['declared'], key=key) == sorted(actual.get(n, []), key=key), f'declared/resolved differs: {n}')
    check(d['lockfile_versions'] == sorted(allv[n]), f'lockfile versions differ: {n}')

# (4) version diffs and multiple versions
for v in inv['version_diffs']:
    e = next((x for x in actual[v['name']] if x['manifest'] == v['manifest']), None)
    check(e is not None and e['range'] == v['manifest_declared'] and e['resolved'] == v['resolved'], f"version_diffs row differs: {v['name']} {v['manifest']}")
multi = [{'name': n, 'versions': sorted(allv[n])} for n in recorded if len(allv[n]) > 1]
check(sorted(multi, key=lambda x: x['name']) == sorted(inv['multiple_versions'], key=lambda x: x['name']), 'multiple_versions differ')

# (5) contributors
con = inv['contributors']
AUTHOR = set(con['author_identities'])
check(len(inscope) == con['files_examined'], f"files_examined {len(inscope)} != {con['files_examined']}")
fmt = '%H%x1f%an%x1f%(trailers:key=Co-authored-by,valueonly,separator=%x1e)%x1d'
na = collections.defaultdict(lambda: collections.defaultdict(set))
tr = collections.defaultdict(lambda: collections.defaultdict(set))
for f in inscope:
    for rec in [x.strip('\n') for x in git('log', '--follow', '--format=' + fmt, SHA, '--', f).split('\x1d') if x.strip()]:
        h, an, t = rec.split('\x1f')
        if an not in AUTHOR:
            na[an][h].add(f)
        for x in [y for y in t.split('\x1e') if y.strip()]:
            name = x.split('<')[0].strip()
            if name not in AUTHOR:
                tr[name][h].add(f)
got = {n: {h: sorted(fs) for h, fs in c.items()} for n, c in na.items()}
want = {a['name']: {c['sha']: c['files'] for c in a['commits']} for a in con['non_author_commits']}
check(got == want, 'non_author_commits differ')
gott = {n: (sorted(c), sorted(set().union(*c.values()))) for n, c in tr.items()}
wantt = {t['name']: (t['commits'], t['files']) for t in con['co_author_trailers']}
check(gott == wantt, 'co_author_trailers differ')
surv = {}
total = 0
for f in inscope:
    cnt = collections.Counter()
    for line in git('blame', '-M', '-C', '--line-porcelain', SHA, '--', f).split('\n'):
        if line.startswith('author '):
            total += 1
            if line[7:] not in AUTHOR:
                cnt[line[7:]] += 1
    if cnt:
        surv[f] = dict(cnt)
check(total == con['blame']['total_lines'], f"blame total_lines {total} != {con['blame']['total_lines']}")
wants = {s['file']: {x['name']: x['lines'] for x in s['non_author_lines']} for s in con['blame']['files_with_non_author_lines']}
check(surv == wants, 'surviving non-author lines differ')
check(len(inscope) - len(surv) == con['files_without_non_author_lines'], 'files_without_non_author_lines differs')

# (6) license / copyright notices inside core/optional files (third-party code that carries a notice)
scan = con['third_party_notice_scan']
pat = re.compile(scan['pattern'], re.I)
hits = []
for f in inscope:
    blob = subprocess.run(['git', '-C', R, 'show', f'{SHA}:{f}'], capture_output=True, check=True).stdout
    for i, line in enumerate(blob.decode('utf8', 'replace').split('\n'), 1):
        if pat.search(line):
            hits.append(f'{f}:{i}')
check(hits == scan['hits'] and scan['files_scanned'] == len(inscope), f'third-party notice scan differs: {hits[:10]}')

for e in errors:
    print('MISMATCH:', e)
print(f"commit {SHA}: {len(files)} tracked files, {len(rules)} inventory paths, {len(recorded)} direct npm dependencies, "
      f"{len(inscope)} core/optional files, non-author authors {sorted(got)}, surviving non-author lines in {len(surv)} files")
print('OK' if not errors else f'FAILED ({len(errors)})')
sys.exit(1 if errors else 0)
