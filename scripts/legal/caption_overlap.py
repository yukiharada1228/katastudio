#!/usr/bin/env python3
"""Detect verbatim overlap between skill references and the downloaded captions (read-only).

usage: caption_overlap.py <engineering-video-skills checkout> <out.json> [min_run]
For each skills/*/references/<videoId>.md, compares normalized text with local/raw/<videoId>/transcript.txt
and reports maximal common runs of >= min_run characters (default 20).
"""
import json, pathlib, re, sys, unicodedata

root, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
N = int(sys.argv[3]) if len(sys.argv) > 3 else 20
PUNCT = re.compile(r'[\s\W_]+', re.UNICODE)

def norm(s):
    s = unicodedata.normalize('NFKC', s)
    return PUNCT.sub('', s).lower()

def ref_text(md):
    md = re.sub(r'\]\([^)]*\)', ']', md)          # drop link targets
    md = re.sub(r'https?://\S+', '', md)
    return md

def cap_text(txt):
    return '\n'.join(re.sub(r'^\[\d+\]\s?', '', l) for l in txt.splitlines())

def runs(a, b, n):
    """maximal substrings of a (len>=n) that occur in b."""
    grams = {b[i:i + n] for i in range(len(b) - n + 1)}
    res, i = [], 0
    while i <= len(a) - n:
        if a[i:i + n] in grams:
            j = i + n
            while j < len(a) and a[i:j + 1] in b:
                j += 1
            res.append(a[i:j]); i = j
        else:
            i += 1
    return res

report = []
for ref in sorted(root.glob('skills/*/references/*.md')):
    vid = ref.stem
    cap = root / 'local/raw' / vid / 'transcript.txt'
    item = {'reference': str(ref.relative_to(root)), 'video': vid}
    if not cap.is_file():
        item['status'] = 'no_caption'
    else:
        a, b = norm(ref_text(ref.read_text())), norm(cap_text(cap.read_text()))
        r = runs(a, b, N)
        item.update(status='checked', ref_chars=len(a), matched_chars=sum(map(len, r)),
                    longest=max(map(len, r), default=0), runs=sorted(r, key=len, reverse=True)[:10])
    report.append(item)
out.write_text(json.dumps(report, ensure_ascii=False, indent=1))
c = [x for x in report if x['status'] == 'checked']
print(json.dumps({'references': len(report), 'checked': len(c), 'no_caption': len(report) - len(c), 'min_run': N,
                  'with_match': sum(1 for x in c if x['matched_chars']), 'max_longest': max((x['longest'] for x in c), default=0),
                  'total_matched_chars': sum(x['matched_chars'] for x in c), 'total_ref_chars': sum(x['ref_chars'] for x in c)}, ensure_ascii=False))
