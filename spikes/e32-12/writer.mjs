#!/usr/bin/env node
// Stand-in for an IDE saving a file, run as a separate process. Reads one JSON command per stdin line:
//   {"path": "<abs>", "content": "<text>", "delayUs": <n>, "mode": "inplace"|"atomic", "signal"?: "<abs>"}
// optionally busy-polls until the signal file exists (prints {"armed": true} first), then busy-waits
// delayUs, saves, and prints {"done": true, "error"?: code}. Output uses fs.writeSync (pipes are async on macOS).
// inplace: open(O_TRUNC)+write on the existing path (editors that overwrite in place).
// atomic : write a sibling temp file and rename it over the path (editors that save via rename).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const rl = readline.createInterface({ input: process.stdin });
fs.writeSync(1, '{"ready":true}\n');
rl.on('line', (line) => {
  const cmd = JSON.parse(line);
  if (cmd.signal) {
    fs.writeSync(1, '{"armed":true}\n');
    const deadline = Date.now() + 10_000;
    while (!fs.existsSync(cmd.signal) && Date.now() < deadline) {
      /* busy poll */
    }
  }
  const until = process.hrtime.bigint() + BigInt(Math.round(cmd.delayUs * 1000));
  while (process.hrtime.bigint() < until) {
    /* busy wait */
  }
  let error;
  try {
    if (cmd.mode === 'atomic') {
      const tmp = path.join(path.dirname(cmd.path), `.${path.basename(cmd.path)}.ide-${process.pid}`);
      fs.writeFileSync(tmp, cmd.content);
      fs.renameSync(tmp, cmd.path);
    } else {
      fs.writeFileSync(cmd.path, cmd.content);
    }
  } catch (e) {
    error = e.code;
  }
  fs.writeSync(1, `${JSON.stringify({ done: true, error })}\n`);
});
