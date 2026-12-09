"""Helpers for editing the issue DSL (issues-*.txt) from a small patch script.

    from edit_lib import D, L, S, H, RMLINE, save
    D('E19-01', add=['E04-03'])            # add/remove dependencies
    L('E19-01', 'A given | when | then')    # append lines to an issue block
    S('E19-01', 'old text', 'new text')     # replace text inside an issue block
    H('E19-01', 1, 'R1')                    # set a header field (1=milestone, 2=priority, ...)
    save()

Then rebuild: python3 -I planning/src/build.py . && python3 planning/tools/gen_docs.py && python3 planning/validate-plan.py --write
"""
import pathlib,re
SRC=pathlib.Path(__file__).resolve().parent
files={f:f.read_text().split('\n') for f in sorted(SRC.glob('issues-*.txt'))}
def find(i):
    for f,ls in files.items():
        for n,l in enumerate(ls):
            if l.startswith('## ') and l[3:].split('|')[0].strip()==i:
                e=n+1
                while e<len(ls) and not ls[e].startswith('## ') and not ls[e].startswith('// ====='): e+=1
                while ls[e-1].strip()=='' : e-=1
                return f,n,e
    raise KeyError(i)
def D(i,add=(),rm=()):
    f,n,e=find(i); ls=files[f]; cur=[]
    keep=[]
    for l in ls[n+1:e]:
        if l.startswith('D '): cur+=[x.strip() for x in l[2:].split(',') if x.strip()]
        else: keep.append(l)
    for r in rm: assert r in cur,(i,'rm',r); cur.remove(r)
    for a in add:
        if a not in cur: cur.append(a)
    files[f]=ls[:n+1]+(['D '+', '.join(cur)] if cur else [])+keep+ls[e:]
def L(i,*lines):
    f,n,e=find(i); files[f]=files[f][:e]+list(lines)+files[f][e:]
def S(i,old,new):
    f,n,e=find(i); ls=files[f]; t='\n'.join(ls[n:e]); assert old in t,(i,old); files[f]=ls[:n]+t.replace(old,new).split('\n')+ls[e:]
def H(i,idx,val):
    f,n,e=find(i); p=[x.strip() for x in files[f][n][3:].split('|')]; p[idx]=val; files[f][n]='## '+' | '.join(p)
def RMLINE(i,prefix):
    f,n,e=find(i); ls=files[f]; files[f]=ls[:n+1]+[l for l in ls[n+1:e] if not l.startswith(prefix)]+ls[e:]


def save():
    for f, ls in files.items():
        f.write_text('\n'.join(ls))
