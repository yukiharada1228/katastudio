// Logs every proxy request (CONNECT host:port or absolute URL) to the file in argv[3] and refuses it (403).
// Used as HTTPS_PROXY/HTTP_PROXY so that wrangler's outbound requests are recorded but never leave the machine.
import http from "node:http";
import fs from "node:fs";
const port = Number(process.argv[2]);
const log = process.argv[3];
const note = (s) => fs.appendFileSync(log, s + "\n");
const srv = http.createServer((req, res) => {
  note(`${req.method} ${req.url}`);
  res.writeHead(403);
  res.end();
});
srv.on("connect", (req, sock) => {
  note(`CONNECT ${req.url}`);
  sock.end("HTTP/1.1 403 Forbidden\r\n\r\n");
});
srv.listen(port, "127.0.0.1", () => console.log(`proxy-log listening on 127.0.0.1:${port}`));
