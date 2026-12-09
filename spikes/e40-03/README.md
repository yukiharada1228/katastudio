# E40-03 spike: localhost origin / cookie separation and port takeover

Throwaway measurement code. Not an npm workspace and not product code. The report is
`docs/spikes/E40-03.md`.

- `lib/servers.mjs`: a small server that follows the E19-01 design (Studio). Each defence can be turned off
  for negative controls. It also has a stand-in dev server or attacker site (`createApp`).
- `lib/ws.mjs`: the smallest WebSocket handshake needed to tell "accepted" from "rejected".
- `run.mjs`: the browser suite (Playwright). It writes `results/<browser>.json`. It includes the Service Worker
  cases S-02b (a stale SW exchanges the launch token itself), S-03 (a per-launch random `<x>.localhost` origin)
  and S-04 (a self-unregistering SW + `Clear-Site-Data`).
- `port-takeover.mjs`: socket-level bind and port-takeover cases. It writes `results/port-takeover.json`
  and redacts the LAN address.

```sh
cd spikes/e40-03
npm ci --ignore-scripts
npx playwright install chromium firefox webkit   # downloads into the Playwright cache, no sudo
node port-takeover.mjs
node run.mjs chromium chrome firefox webkit      # "chrome" = installed Google Chrome (channel)
```

All secrets are canaries (`CANARY-...`) or random tokens made per run. The suite records only whether a token
appeared somewhere, never the token itself. Servers listen only on loopback.
