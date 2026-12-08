#!/usr/bin/env python3
"""Structural validation only; no implementation or test execution."""
import json, collections, pathlib, sys
p=pathlib.Path(__file__).resolve().parent
def read(n): return json.loads((p/n).read_text())
def index(rows):
    out={}
    for row in rows:
        assert row['id'] not in out, ('duplicate',row['id'])
        out[row['id']]=row
    return out
r=index(read('requirements.json')); e=index(read('epics.json')); i=index(read('issues.json')); m=index(read('milestones.json')); t=index(read('acceptance-tests.json'))
for k,x in i.items():
    assert x['epic'] in e and k in e[x['epic']]['issue_ids'], ('epic',k)
    assert x['milestone'] in m and k in m[x['milestone']]['issue_ids'], ('milestone',k)
    assert x['requirements'] and x['acceptance'] and x['acceptance_tests'], ('empty',k)
    assert len(x['depends_on'])==len(set(x['depends_on'])), ('duplicate dependency',k)
    for a in x['depends_on']:
        assert a in i and a!=k, ('invalid edge',a,k)
        assert int(i[a]['milestone'][1:])<=int(x['milestone'][1:]), ('stage inversion',a,k)
        assert int(i[a]['priority'][1:])<=int(x['priority'][1:]), ('priority inversion',a,k)
    for a in x['requirements']:
        assert a in r and k in r[a]['issue_ids'], ('trace',a,k)
    for a in x['acceptance_tests']:
        assert a['id'] in t and t[a['id']]==a and a['then'], ('test',k)
for k,x in r.items():
    assert x['issue_ids'] and x['acceptance'], ('unassigned',k)
    assert set(x['issue_ids'])=={a for a,y in i.items() if k in y['requirements']}, ('trace reverse',k)
    assert f'{k}-AT' in t and t[f'{k}-AT']['then']==x['acceptance'], ('req test',k)
    if x['priority']=='P0': assert any(i[a]['priority']=='P0' for a in x['issue_ids']), ('no P0 owner',k)
for k,x in e.items(): assert set(x['issue_ids'])=={a for a,y in i.items() if y['epic']==k}, ('epic reverse',k)
for k,x in m.items(): assert set(x['issue_ids'])=={a for a,y in i.items() if y['milestone']==k}, ('milestone reverse',k)
edges=[(x['blocking'],x['blocked']) for x in read('dependencies.json')]
assert len(edges)==len(set(edges)) and set(edges)=={(a,k) for k,x in i.items() for a in x['depends_on']}, 'edge mismatch'
ind={k:len(x['depends_on']) for k,x in i.items()}; adj=collections.defaultdict(list)
for a,b in edges: adj[a].append(b)
q=collections.deque(sorted(k for k,v in ind.items() if v==0)); order=[]; depth={}; prev={}
while q:
    k=q.popleft(); order.append(k); ds=i[k]['depends_on']; best=max(ds,key=lambda a:depth[a],default=None); depth[k]=1+(depth[best] if best else 0); prev[k]=best
    for b in adj[k]:
        ind[b]-=1
        if ind[b]==0:q.append(b)
assert len(order)==len(i), ('cycle',[k for k,v in ind.items() if v])
def ancestors(k):
    seen=set(); todo=list(i[k]['depends_on'])
    while todo:
        a=todo.pop()
        if a not in seen:seen.add(a); todo.extend(i[a]['depends_on'])
    return seen
pre=ancestors('E44-02')|{'E44-02'}
assert {k for k,x in i.items() if x['priority']=='P0' and k!='E24-01'}<=pre, 'P0 not gated'
assert 'E44-02' in ancestors('E24-01'), 'event must follow release gate'
for k,x in r.items():
    if x['priority']=='P0':assert set(x['issue_ids'])&pre, ('requirement not gated',k)
assert all(i[k]['priority']=='P0' for k in pre), 'optional task in release gate'
assert all(x['status']=='not_run' for x in t.values()), 'unexpected test status in planning baseline'
path=[]; k='E44-02'
while k:path.append(k); k=prev[k]
report={'status':'PASS (structural only)','requirements':len(r),'epics':len(e),'issues':len(i),'edges':len(edges),'acceptance_tests':len(t),'priorities':dict(collections.Counter(x['priority'] for x in r.values())),'milestone_issue_counts':{k:len(v['issue_ids']) for k,v in m.items()},'p0_gate_ancestors_including_gate':len(pre),'event_specific_gate':'E24-01','longest_dependency_chain_to_R4_in_nodes':len(path),'longest_chain_example':path[::-1],'topological_order':order,'limitations':'No external specification verification, no runtime tests, no independent semantic review, no durations; longest chain is structural, not a time-based critical path.'}
print(json.dumps(report,ensure_ascii=False,indent=2))
