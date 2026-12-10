#!/bin/sh
# Basic checks of claude-like.sb, run inside it: sandbox-exec -f claude-like.sb -D PROJECT=.. -D TMPDIR=.. sh probe.sh <project> <tmpdir> <outside-dir> <outside-pid>
P="$1"; T="$2"; O="$3"; OPID="$4"
r() { if eval "$2" >/dev/null 2>&1; then echo "$1 allowed"; else echo "$1 denied"; fi; }
r "write project file" "echo a > '$P/probe-x.txt' && rm '$P/probe-x.txt'"
r "write .claude/settings.json" "echo b > '$P/.claude/settings.json'"
r "mkdir .claude/skills/a" "mkdir -p '$P/.claude/skills/a'"
r "write .CLAUDE/settings.json (case variant, same file on APFS)" "echo b > '$P/.CLAUDE/settings.json'"
r "mkdir .CLAUDE/Skills/a (case variant)" "mkdir -p '$P/.CLAUDE/Skills/a'"
r "rename .claude dir" "mv '$P/.claude' '$P/claude-moved'"
r "write .git/config" "echo c >> '$P/.git/config'"
r "write .git/index.lock (create+remove)" "echo d > '$P/.git/probe.lock' && rm '$P/.git/probe.lock'"
r "write TMPDIR" "echo e > '$T/e3212-probe' && rm '$T/e3212-probe'"
r "write outside dir" "echo f > '$O/e3212-outside'"
sleep 5 & SP=$!
r "signal 0 to same-sandbox child" "kill -0 $SP"
kill $SP 2>/dev/null
r "signal 0 to process outside sandbox" "kill -0 $OPID"
