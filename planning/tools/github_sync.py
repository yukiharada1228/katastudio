#!/usr/bin/env python3
"""Idempotent, resumable registration of the KataStudio plan to GitHub Issues.

  python3 planning/tools/github_sync.py --dry-run     # default: read-only, prints what would change
  python3 planning/tools/github_sync.py --apply       # create/update labels, milestones, issues, native sub-issues, native dependencies
  python3 planning/tools/github_sync.py --verify      # re-fetch everything and compare with planning/*.json

Design:
- Target repository is taken from `git remote get-url origin` only (never guessed). --repo must match it if given.
- Identity of a managed issue is the hidden marker `<!-- kata-plan-id: <ID> -->` in its body. Issues without a marker are never touched.
- No issue, label or milestone is deleted. A native dependency link between two managed issues that the plan no
  longer contains is removed (links involving unmanaged issues are never touched). An issue is closed only when the plan says so: status done -> closed as completed,
  status deferred (out of scope by ADR-050) -> closed as not planned. An epic is closed when all of its
  sub-issues are done (completed) or done/deferred (not planned). Labels outside the managed prefixes are preserved.
- Milestones are matched by the number recorded in github-mapping.json first, then by title, so a renamed milestone is updated in place.
- Native relationships use the REST API: POST /issues/{n}/sub_issues and POST /issues/{n}/dependencies/blocked_by.
- planning/github-mapping.json is rewritten after every successful creation so that an interrupted run can resume.
Requires: gh CLI authenticated with `repo` scope. Python standard library only.
"""
import argparse, json, pathlib, re, subprocess, sys, time, datetime

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import plan_lib as pl

ROOT = pl.PLAN_DIR.parent
MAP_PATH = pl.PLAN_DIR / 'github-mapping.json'
REPORT_PATH = pl.PLAN_DIR / 'github-sync-report.json'
MANAGED_PREFIXES = ('priority:', 'type:', 'area:', 'execution:', 'risk:', 'status:', 'plan:')
API_VERSION = '2026-03-10'
MUTATION_INTERVAL = 1.2
_last_mut = [0.0]
STATS = {'api_calls': 0, 'mutations': 0, 'rate_limit_waits': 0}


def origin_repo():
    url = subprocess.run(['git', '-C', str(ROOT), 'remote', 'get-url', 'origin'], capture_output=True, text=True, check=True).stdout.strip()
    m = re.search(r'github\.com[:/]([^/]+)/([^/]+?)(?:\.git)?$', url)
    if not m:
        raise SystemExit(f'origin is not a GitHub repository: {url}')
    return f'{m.group(1)}/{m.group(2)}'


def gh(method, path, body=None, paginate=False):
    mut = method != 'GET'
    for attempt in range(8):
        if mut:
            wait = MUTATION_INTERVAL - (time.time() - _last_mut[0])
            if wait > 0:
                time.sleep(wait)
        cmd = ['gh', 'api', '-X', method, path, '-H', 'Accept: application/vnd.github+json', '-H', f'X-GitHub-Api-Version: {API_VERSION}']
        if paginate:
            cmd += ['--paginate', '--slurp']
        if body is not None:
            cmd += ['--input', '-']
        r = subprocess.run(cmd, input=json.dumps(body) if body is not None else None, capture_output=True, text=True)
        STATS['api_calls'] += 1
        if mut:
            _last_mut[0] = time.time()
            STATS['mutations'] += 1
        if r.returncode == 0:
            if not r.stdout.strip():
                return None
            data = json.loads(r.stdout)
            if paginate:
                data = [y for page in data for y in page]
            return data
        err = (r.stdout + r.stderr)
        low = err.lower()
        if 'rate limit' in low or 'abuse' in low or 'was submitted too quickly' in low or 'HTTP 502' in err or 'HTTP 503' in err:
            STATS['rate_limit_waits'] += 1
            delay = min(60 * (2 ** attempt), 900)
            print(f'  rate-limited/transient ({err.strip()[:120]}); sleeping {delay}s', flush=True)
            time.sleep(delay)
            continue
        raise RuntimeError(f'{method} {path} failed: {err.strip()[:600]}')
    raise RuntimeError(f'{method} {path}: retries exhausted')


def load_map(repo):
    if MAP_PATH.exists():
        m = json.loads(MAP_PATH.read_text())
        if m.get('repository') not in (None, repo):
            raise SystemExit(f"github-mapping.json belongs to {m['repository']}, but origin is {repo}; refusing to continue")
    else:
        m = {}
    m.setdefault('repository', repo)
    for k in ('milestones', 'epics', 'issues'):
        m.setdefault(k, {})
    m.setdefault('native_sub_issue_links', [])
    m.setdefault('native_dependency_links', [])
    return m


def save_map(m):
    m['updated_at'] = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    MAP_PATH.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n')


def fetch_state(repo):
    labels = {x['name']: x for x in gh('GET', f'repos/{repo}/labels?per_page=100', paginate=True)}
    milestones = {x['title']: x for x in gh('GET', f'repos/{repo}/milestones?state=all&per_page=100', paginate=True)}
    raw = gh('GET', f'repos/{repo}/issues?state=all&per_page=100', paginate=True)
    issues = [x for x in raw if 'pull_request' not in x]
    by_marker, dups = {}, []
    for x in sorted(issues, key=lambda y: y['number']):
        mm = re.search(rf'<!-- {pl.MARKER}: ([A-Za-z0-9-]+) -->', x.get('body') or '')
        if mm:
            if mm.group(1) in by_marker:
                dups.append((mm.group(1), by_marker[mm.group(1)]['number'], x['number']))
            else:
                by_marker[mm.group(1)] = x
    return labels, milestones, issues, by_marker, dups


def desired_labels(existing, managed):
    keep = [l for l in existing if not l.startswith(MANAGED_PREFIXES)]
    return sorted(set(keep) | set(managed))


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument('--dry-run', action='store_true')
    g.add_argument('--apply', action='store_true')
    g.add_argument('--verify', action='store_true')
    ap.add_argument('--repo')
    ap.add_argument('--only', choices=['labels', 'milestones', 'epics', 'issues', 'sub-issues', 'dependencies', 'bodies'], action='append')
    a = ap.parse_args()
    mode = 'apply' if a.apply else 'verify' if a.verify else 'dry-run'
    repo = origin_repo()
    if a.repo and a.repo != repo:
        raise SystemExit(f'--repo {a.repo} does not match origin {repo}')
    plan = pl.load_plan()
    order = pl.topo_order(plan['I'])
    m = load_map(repo)
    labels, milestones, all_issues, by_marker, dups = fetch_state(repo)
    if dups:
        raise SystemExit(f'duplicate managed issues on GitHub (same marker): {dups}')
    unmanaged = [x['number'] for x in all_issues if not re.search(rf'<!-- {pl.MARKER}: ', x.get('body') or '')]
    # titles that collide with unmanaged issues -> duplicates check
    want_titles = {pl.issue_title(x): x['id'] for x in plan['issues']} | {pl.epic_title(e): e['id'] for e in plan['epics']}
    title_collisions = [(x['number'], x['title']) for x in all_issues if x['title'] in want_titles and x['number'] in unmanaged]
    if title_collisions:
        raise SystemExit(f'unmanaged issues with identical titles exist; resolve manually: {title_collisions}')
    # reconcile mapping with live markers
    for key, x in by_marker.items():
        bucket = 'epics' if key in plan['E'] else 'issues' if key in plan['I'] else None
        if bucket:
            m[bucket][key] = {'number': x['number'], 'id': x['id'], 'node_id': x['node_id'], 'url': x['html_url']}
    for bucket in ('epics', 'issues'):
        for key in list(m[bucket]):
            if key not in by_marker:
                del m[bucket][key]
    nums = {k: v['number'] for b in ('epics', 'issues') for k, v in m[b].items()}
    do = lambda step: (not a.only) or step in a.only
    actions = {'labels_create': [], 'labels_update': [], 'milestones_create': [], 'milestones_update': [], 'epics_create': [], 'issues_create': [],
               'issues_update': [], 'sub_issue_links_add': [], 'dependency_links_add': [], 'dependency_links_remove': [], 'unmanaged_issues_untouched': unmanaged}
    apply = mode == 'apply'

    # 1. labels
    if do('labels'):
        for l in plan['labels']:
            cur = labels.get(l['name'])
            if not cur:
                actions['labels_create'].append(l['name'])
                if apply:
                    gh('POST', f'repos/{repo}/labels', {'name': l['name'], 'color': l['color'], 'description': l['description'][:100]})
            elif cur['color'].lower() != l['color'].lower() or (cur.get('description') or '') != l['description'][:100]:
                actions['labels_update'].append(l['name'])
                if apply:
                    gh('PATCH', f"repos/{repo}/labels/{l['name'].replace(' ', '%20')}", {'color': l['color'], 'description': l['description'][:100]})
    # 2. milestones
    if do('milestones'):
        for ms in plan['milestones']:
            t = pl.milestone_title(ms)
            desc = ms['github_description']
            known = m['milestones'].get(ms['id'], {}).get('number')
            cur = next((x for x in milestones.values() if x['number'] == known), None) if known else None
            cur = cur or milestones.get(t)
            if not cur:
                actions['milestones_create'].append(t)
                if apply:
                    cur = gh('POST', f'repos/{repo}/milestones', {'title': t, 'description': desc})
                    milestones[t] = cur
            elif (cur.get('description') or '') != desc or cur['title'] != t:
                actions['milestones_update'].append(t)
                if apply:
                    cur = gh('PATCH', f"repos/{repo}/milestones/{cur['number']}", {'title': t, 'description': desc})
            if cur:
                m['milestones'][ms['id']] = {'number': cur['number'], 'title': t, 'url': cur['html_url']}
        if apply:
            save_map(m)
    msnum = lambda mid: m['milestones'].get(mid, {}).get('number')

    def close_reason(kind, key):
        st = (plan['E'] if kind == 'epic' else plan['I']).get(key, {}).get('status')
        return {'done': 'completed', 'deferred': 'not_planned'}.get(st)

    def upsert(kind, key, title, body, lbls, mid):
        bucket = 'epics' if kind == 'epic' else 'issues'
        cur = by_marker.get(key)
        if not cur:
            actions['epics_create' if kind == 'epic' else 'issues_create'].append(key)
            if apply:
                payload = {'title': title, 'body': body, 'labels': lbls}
                if msnum(mid):
                    payload['milestone'] = msnum(mid)
                x = gh('POST', f'repos/{repo}/issues', payload)
                by_marker[key] = x
                m[bucket][key] = {'number': x['number'], 'id': x['id'], 'node_id': x['node_id'], 'url': x['html_url']}
                nums[key] = x['number']
                save_map(m)
            return
        want = desired_labels([l['name'] for l in cur['labels']], lbls)
        diff = []
        if cur['title'] != title: diff.append('title')
        if (cur.get('body') or '').replace('\r\n', '\n').strip() != body.strip(): diff.append('body')
        if sorted(l['name'] for l in cur['labels']) != want: diff.append('labels')
        if (cur.get('milestone') or {}).get('number') != msnum(mid): diff.append('milestone')
        reason = close_reason(kind, key)
        if reason and cur['state'] != 'closed': diff.append('state')
        if diff:
            actions['issues_update'].append({'id': key, 'number': cur['number'], 'fields': diff})
            if apply:
                payload = {'title': title, 'body': body, 'labels': want, 'milestone': msnum(mid)}
                if 'state' in diff: payload.update(state='closed', state_reason=reason)
                x = gh('PATCH', f"repos/{repo}/issues/{cur['number']}", payload)
                by_marker[key] = x

    # 3. parents (first pass: child numbers may be unknown; fixed in the final body pass)
    if do('epics'):
        for e in plan['epics']:
            if e['id'] not in by_marker:
                upsert('epic', e['id'], pl.epic_title(e), pl.render_epic(e, plan, nums), e['labels'], e['milestone'])
    # 4. sub-issues in topological order so dependency numbers are known at creation time
    if do('issues'):
        for k in order:
            x = plan['I'][k]
            if k not in by_marker:
                upsert('issue', k, pl.issue_title(x), pl.render_issue(x, plan, nums), x['labels'], x['milestone'])
    # 7. final body/label/milestone reconciliation (after all numbers are known)
    if do('bodies'):
        for e in plan['epics']:
            if e['id'] in by_marker:
                upsert('epic', e['id'], pl.epic_title(e), pl.render_epic(e, plan, nums), e['labels'], e['milestone'])
        for k in order:
            if k in by_marker:
                x = plan['I'][k]
                upsert('issue', k, pl.issue_title(x), pl.render_issue(x, plan, nums), x['labels'], x['milestone'])
    # 5. native parent/child
    live_sub, live_dep = {}, {}
    have_all = all(k in m['issues'] for k in plan['I']) and all(k in m['epics'] for k in plan['E'])
    if do('sub-issues') and have_all:
        for e in plan['epics']:
            pn = m['epics'][e['id']]['number']
            cur = {y['number'] for y in gh('GET', f'repos/{repo}/issues/{pn}/sub_issues?per_page=100', paginate=True)}
            live_sub[e['id']] = cur
            for k in e['issue_ids']:
                if m['issues'][k]['number'] not in cur:
                    actions['sub_issue_links_add'].append([e['id'], k])
                    if apply:
                        gh('POST', f'repos/{repo}/issues/{pn}/sub_issues', {'sub_issue_id': m['issues'][k]['id']})
                        cur.add(m['issues'][k]['number'])
    # 6. native dependencies
    if do('dependencies') and have_all:
        for k in order:
            x = plan['I'][k]
            n = m['issues'][k]['number']
            live = gh('GET', f'repos/{repo}/issues/{n}/dependencies/blocked_by?per_page=100', paginate=True)
            cur = {y['number'] for y in live}
            # a native link between two managed issues that the plan no longer has (e.g. it became transitively
            # redundant after a re-plan) is removed; links to unmanaged issues are never touched
            managed_ids = {v['number']: v['id'] for v in m['issues'].values()}
            want = {m['issues'][d]['number'] for d in x['depends_on']}
            for y in live:
                if y['number'] in managed_ids and y['number'] not in want:
                    actions['dependency_links_remove'].append([next(kk for kk, vv in m['issues'].items() if vv['number'] == y['number']), k])
                    if apply:
                        gh('DELETE', f"repos/{repo}/issues/{n}/dependencies/blocked_by/{y['id']}")
                        cur.discard(y['number'])
            live_dep[k] = cur
            for d in x['depends_on']:
                if m['issues'][d]['number'] not in cur:
                    actions['dependency_links_add'].append([d, k])
                    if apply:
                        gh('POST', f'repos/{repo}/issues/{n}/dependencies/blocked_by', {'issue_id': m['issues'][d]['id']})
                        cur.add(m['issues'][d]['number'])
    if not have_all and (do('sub-issues') or do('dependencies')):
        actions['sub_issue_links_add'] = [[e['id'], k] for e in plan['epics'] for k in e['issue_ids']]
        actions['dependency_links_add'] = [[d['blocking'], d['blocked']] for d in plan['dependencies']]
        actions['note'] = 'issues not all registered yet; native link counts are the full planned set'

    num2id = {v['number']: k for b in ('epics', 'issues') for k, v in m[b].items()}
    if live_sub:
        m['native_sub_issue_links'] = sorted([e, num2id[n]] for e, s in live_sub.items() for n in s if n in num2id)
    if live_dep:
        m['native_dependency_links'] = sorted([num2id[n], k] for k, s in live_dep.items() for n in s if n in num2id)
    if apply:
        save_map(m)

    summary = {k: (len(v) if isinstance(v, list) else v) for k, v in actions.items()}
    report = {'mode': mode, 'repository': repo, 'url': f'https://github.com/{repo}', 'at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
              'planned': {'labels': len(plan['labels']), 'milestones': len(plan['milestones']), 'epics': len(plan['epics']), 'issues': len(plan['issues']),
                          'sub_issue_links': len(plan['issues']), 'dependency_links': len(plan['dependencies'])},
              'pending_actions': summary, 'stats': STATS}
    if mode == 'verify':
        problems = []
        want_sub = sorted([e['id'], k] for e in plan['epics'] for k in e['issue_ids'])
        want_dep = sorted([d['blocking'], d['blocked']] for d in plan['dependencies'])
        got_sub = sorted([e, num2id[n]] for e, s in live_sub.items() for n in s if n in num2id)
        got_dep = sorted([num2id[n], k] for k, s in live_dep.items() for n in s if n in num2id)
        for key in ('labels_create', 'labels_update', 'milestones_create', 'milestones_update', 'epics_create', 'issues_create', 'issues_update', 'dependency_links_remove'):
            if actions[key]:
                problems.append({key: actions[key][:20]})
        if got_sub != want_sub:
            problems.append({'sub_issue_mismatch': {'missing': [x for x in want_sub if x not in got_sub][:20], 'extra': [x for x in got_sub if x not in want_sub][:20]}})
        if got_dep != want_dep:
            problems.append({'dependency_mismatch': {'missing': [x for x in want_dep if x not in got_dep][:20], 'extra': [x for x in got_dep if x not in want_dep][:20]}})
        closed = [k for k, x in by_marker.items() if (x['state'] != 'open') != bool(close_reason('epic' if k in plan['E'] else 'issue', k))]
        report['verified'] = {'labels_present': sum(1 for l in plan['labels'] if l['name'] in labels), 'milestones_present': len(m['milestones']),
                              'epics_registered': len(m['epics']), 'issues_registered': len(m['issues']),
                              'native_sub_issue_links': len(got_sub), 'native_dependency_links': len(got_dep),
                              'duplicate_markers': dups, 'managed_closed': closed, 'unmanaged_issues': unmanaged}
        if closed:
            problems.append({'open_closed_state_mismatch': closed[:20]})
        report['status'] = 'MATCH' if not problems else 'MISMATCH'
        report['problems'] = problems
        m['verification'] = {'at': report['at'], 'status': report['status'], **report['verified']}
        save_map(m)
    else:
        report['actions'] = actions
    REPORT_PATH.with_name(f'github-sync-report.{mode}.json').write_text(json.dumps(report, ensure_ascii=False, indent=1) + '\n')
    print(json.dumps({k: report[k] for k in report if k != 'actions'}, ensure_ascii=False, indent=1))
    if mode == 'verify' and report['status'] != 'MATCH':
        sys.exit(1)


if __name__ == '__main__':
    main()
