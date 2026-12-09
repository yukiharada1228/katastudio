#!/usr/bin/env python3
"""Detect verbatim overlap between skill references and the downloaded captions (read-only).

usage: caption_overlap.py <engineering-video-skills checkout> <out.json> [min_run]
For each skills/*/references/<videoId>.md, compares normalized text with local/raw/<videoId>/transcript.txt
and reports maximal common runs of >= min_run characters (default 20).
Exit code: 0 = no run found, 1 = runs found or captions missing (a human must review the report).
Matches can be legitimate (talk titles, technical terms); a non-zero exit means review, not infringement.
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
    """All maximal substrings of a (length >= n) that also occur in b (spans contained in a longer span are dropped)."""
    grams = {b[i:i + n] for i in range(len(b) - n + 1)}
    spans = []
    for i in range(len(a) - n + 1):
        if a[i:i + n] not in grams:
            continue
        lo, hi = i + n, len(a)          # longest j with a[i:j] in b (prefix property -> binary search)
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if a[i:mid] in b:
                lo = mid
            else:
                hi = mid - 1
        if not spans or lo > spans[-1][1]:
            spans.append((i, lo))
    return [a[s:e] for s, e in spans]


report = []
for ref in sorted(root.glob('skills/*/references/*.md')):
    vid = ref.stem
    cap = root / 'local/raw' / vid / 'transcript.txt'
    item = {'reference': str(ref.relative_to(root)), 'video': vid}
    if not cap.is_file():
        item['status'] = 'no_caption'
    else:
        a, b = norm(ref_text(ref.read_text(encoding='utf-8'))), norm(cap_text(cap.read_text(encoding='utf-8')))
        r = runs(a, b, N)
        item.update(status='checked', ref_chars=len(a), matched_chars=sum(map(len, r)),
                    longest=max(map(len, r), default=0), runs=sorted(r, key=len, reverse=True)[:10])
    report.append(item)
out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
c = [x for x in report if x['status'] == 'checked']
print(json.dumps({'references': len(report), 'checked': len(c), 'no_caption': len(report) - len(c), 'min_run': N,
                  'with_match': sum(1 for x in c if x['matched_chars']), 'max_longest': max((x['longest'] for x in c), default=0),
                  'total_matched_chars': sum(x['matched_chars'] for x in c), 'total_ref_chars': sum(x['ref_chars'] for x in c)}, ensure_ascii=False))
# exit 1 when any run >= N was found, or a reference has no caption to compare against (needs human review)
sys.exit(1 if any(x.get('matched_chars') for x in c) or len(c) != len(report) else 0)
