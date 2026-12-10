#!/usr/bin/env python3
"""Compare the license text shipped in each allowed starter package with its declared license (E38-01, ADR-031).

usage: check_starter_licenses.py <work dir outside the repository> [allowlist.json] [--json OUT.json]
For every entry of "packages" in packages/starter/dependency-allowlist.json, downloads the tarball of
<name>@<version> (or <alias_of>@<version> for an npm alias) from https://registry.npmjs.org/ with
`npm pack --ignore-scripts` into the work dir (nothing is installed and no package code is run), finds the license
files at the tarball root (LICENSE*, LICENCE*, COPYING*) and recognises the license text. Each package gets a status:
text_matches (every SPDX id of its "license" is recognised), text_partial (only some are), no_license_file (the
tarball ships none; only package.json states the license) or text_differs (none is recognised; a failure).
Needs network access to the npm registry, so it is run by hand and its output recorded in ADR-031; it is not part
of `npm run check`.
--json writes {name: {"spec", "files", "recognised", "status"}} (the "license_text" field of the allowlist).
Exit code 0 = every package fetched and none text_differs, 1 = otherwise (listed), 2 = usage error.
"""
import json, os, re, subprocess, sys, tarfile

argv = sys.argv[1:]
OUT = None
if '--json' in argv:
    i = argv.index('--json'); OUT = argv[i + 1]; del argv[i:i + 2]
if not argv:
    print(__doc__); sys.exit(2)
WORK = os.path.abspath(argv[0])
REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
AL = argv[1] if len(argv) > 1 else os.path.join(REPO, 'packages', 'starter', 'dependency-allowlist.json')
if os.path.commonpath([WORK, REPO]) == REPO:
    print('work dir must be outside the repository'); sys.exit(2)
os.makedirs(WORK, exist_ok=True)

# text markers of each license (from the canonical texts)
MARKERS = {
    'MIT': r'Permission is hereby granted, free of charge',
    'ISC': r'Permission to use, copy, modify, and/or distribute this software for any',
    'Apache-2.0': r'Apache License\s+Version 2\.0',
    'MPL-2.0': r'Mozilla Public License,? [Vv]ersion 2\.0',
    'BSD-2-Clause': r'Redistribution and use in source and binary forms',
}
# the tarball root is "package/" for most packages and the folder name for DefinitelyTyped ("node/" for @types/node)
LICENSE_FILE = re.compile(r'^[^/]+/(LICEN[CS]E|COPYING)[^/]*$', re.I)
al = json.load(open(AL, encoding='utf8'))
errors, result = [], {}
for p in al['packages']:
    spec = f"{p.get('alias_of', p['name'])}@{p['version']}"
    r = subprocess.run(['npm', 'pack', spec, '--ignore-scripts', '--json', '--pack-destination', WORK,
                        '--registry', 'https://registry.npmjs.org/'], capture_output=True, text=True, cwd=WORK)
    if r.returncode != 0:
        errors.append(f'{spec}: npm pack failed: {r.stderr.strip()[:200]}'); continue
    fn = json.loads(r.stdout)[0]['filename']
    with tarfile.open(os.path.join(WORK, fn)) as t:
        members = [m for m in t.getmembers() if m.isfile() and LICENSE_FILE.match(m.name)]
        text = '\n'.join(t.extractfile(m).read().decode('utf8', 'replace') for m in members)
    recognised = sorted(k for k, pat in MARKERS.items() if re.search(pat, text))
    files = sorted(m.name.split('/', 1)[1] for m in members)
    declared = set(re.findall(r'[A-Za-z0-9.-]+-[0-9.]+|MIT|ISC', p['license']))
    if not files:
        status = 'no_license_file'
    elif declared <= set(recognised):
        status = 'text_matches'
    elif declared & set(recognised):
        status = 'text_partial'
    else:
        status = 'text_differs'
        errors.append(f'{spec}: declared {p["license"]}, recognised {recognised} in {files}')
    result[p['name']] = {'spec': spec, 'files': files, 'recognised': recognised, 'status': status}
    print(f'{spec}: {p["license"]} -> {status} {files} {recognised}')
if OUT:
    json.dump(result, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
if errors:
    for e in errors:
        print('MISMATCH:', e)
    print(f'FAILED ({len(errors)})'); sys.exit(1)
counts = {}
for v in result.values():
    counts[v['status']] = counts.get(v['status'], 0) + 1
print(f'OK ({len(result)} packages: {dict(sorted(counts.items()))})')
