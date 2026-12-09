#!/usr/bin/env python3
"""Recompute the status:* label of every open plan-managed issue from GitHub's live state (E44-01).

  python3 planning/tools/sync_status.py --dry-run    # print the label changes it would make
  python3 planning/tools/sync_status.py --apply      # apply them

Runs in .github/workflows/plan.yml when an issue is closed or reopened, so that successors become
status:ready (or status:needs-decision) as soon as their blockers close, before the plan JSON is re-synced.

Rules (the same as planning/validate-plan.py, but using live GitHub state):
- An issue's dependencies are planning/issues.json `depends_on` (verified equal to the native blocked-by links
  by `github_sync.py --verify`).
- A blocker is satisfied when its GitHub issue is closed. A closed spike/ADR blocker only satisfies successors
  other than adr/documentation when its outcome is go or conditional: the outcome:* label on GitHub, or, until that
  label arrives, the outcome recorded in the plan (outcome_final). With no-go or no outcome it does not. adr/documentation successors may start
  on any closed blocker, because they process the result.
- A blocker that is deferred in the plan (closed as not planned) is satisfied.
- Satisfied issues with start-time human decisions get status:needs-decision, otherwise status:ready.
Only open issues labelled plan:managed with a plan marker are touched, and only their status:* labels.
Python standard library + gh CLI.
"""
import argparse, json, pathlib, re, subprocess, sys, time

PLAN = pathlib.Path(__file__).resolve().parent.parent
MARKER = re.compile(r'<!-- kata-plan-id: ([A-Z0-9-]+) -->')
START_ON_ANY_RESULT = ('adr', 'documentation')  # same rule as validate-plan.py
STATUS_LABELS = ('status:ready', 'status:blocked', 'status:needs-decision', 'status:deferred')


def compute(issues, live):
    """issues: plan issue records. live: {id: {'state': 'open'|'closed', 'labels': [...]}} for registered issues.
    Returns {id: wanted status label} for open, non-deferred issues present in live."""
    I = {x['id']: x for x in issues}
    out = {}
    for k, x in I.items():
        lv = live.get(k)
        if not lv or lv['state'] != 'open' or x['status'] in ('deferred', 'done'):
            continue
        blocked = False
        for d in x['depends_on']:
            dep, dl = I[d], live.get(d)
            if dep['status'] == 'deferred':
                continue
            if not dl or dl['state'] != 'closed':
                blocked = True
                break
            if dep['type'] in ('spike', 'adr') and x['type'] not in START_ON_ANY_RESULT:
                # the outcome label on GitHub wins; until it arrives, the plan's recorded outcome is used
                labels = [l for l in dl['labels'] if l.startswith('outcome:')]
                outcome = labels[0].split(':', 1)[1] if labels else dep.get('outcome_final')
                if outcome not in ('go', 'conditional'):
                    blocked = True
                    break
        start_pre = [q for q in x.get('pre_start_decisions', []) if not q.startswith('完了時')]
        out[k] = 'status:blocked' if blocked else ('status:needs-decision' if start_pre else 'status:ready')
    return out


def gh(args, body=None, retries=4):
    for attempt in range(retries):
        r = subprocess.run(['gh', 'api', '-H', 'Accept: application/vnd.github+json', *args], input=body, capture_output=True, text=True)
        if r.returncode == 0:
            return r.stdout
        err = (r.stdout + r.stderr).lower()
        if 'rate limit' in err or 'secondary' in err or 'http 502' in err or 'http 503' in err:
            if attempt < retries - 1:
                time.sleep(min(20 * 2 ** attempt, 120))  # 20+40+80s, well inside the job timeout
            continue
        raise RuntimeError(f"gh api {' '.join(args)} failed: {(r.stdout + r.stderr).strip()[:400]}")
    raise RuntimeError('retries exhausted')


def repo_from_origin():
    url = subprocess.run(['git', '-C', str(PLAN.parent), 'remote', 'get-url', 'origin'], capture_output=True, text=True, check=True).stdout.strip()
    m = re.search(r'github\.com[:/]([^/]+)/([^/]+?)(?:\.git)?$', url)
    if not m:
        raise SystemExit(f'origin is not a GitHub repository: {url}')
    return f'{m.group(1)}/{m.group(2)}'


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument('--dry-run', action='store_true')
    g.add_argument('--apply', action='store_true')
    a = ap.parse_args()
    repo = repo_from_origin()
    issues = json.loads((PLAN / 'issues.json').read_text())
    pages = json.loads(gh(['--paginate', '--slurp', f'repos/{repo}/issues?state=all&labels=plan:managed&per_page=100']))
    live, number = {}, {}
    for it in (y for page in pages for y in page):
        if 'pull_request' in it:
            continue
        m = MARKER.search(it.get('body') or '')
        if m:
            live[m.group(1)] = {'state': it['state'], 'labels': [l['name'] for l in it['labels']]}
            number[m.group(1)] = it['number']
    want = compute(issues, live)
    changes, done, failed = [], [], []
    for k, label in sorted(want.items()):
        have = [l for l in live[k]['labels'] if l in STATUS_LABELS]
        if have == [label]:
            continue
        changes.append({'id': k, 'number': number[k], 'from': have, 'to': label})
    if a.apply:
        for c in changes:
            try:
                for old in c['from']:
                    gh(['-X', 'DELETE', f"repos/{repo}/issues/{c['number']}/labels/{old.replace(':', '%3A')}"])
                gh(['-X', 'POST', f"repos/{repo}/issues/{c['number']}/labels", '--input', '-'], json.dumps({'labels': [c['to']]}))
                done.append(c['id'])
            except RuntimeError as e:
                failed.append({'id': c['id'], 'error': str(e)})
    print(json.dumps({'mode': 'apply' if a.apply else 'dry-run', 'repository': repo, 'open_managed': len(want),
                      'changes': changes, 'applied': done, 'failed': failed}, ensure_ascii=False, indent=1))
    if failed:
        sys.exit(1)


if __name__ == '__main__':
    main()
