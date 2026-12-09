// Minimal RFC 6455 server handshake + one unmasked text frame. Enough to tell "handshake accepted"
// from "handshake rejected" in a real browser; not a general WebSocket implementation.
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export function rejectUpgrade(socket, status, reason) {
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

export function acceptUpgrade(req, socket, protocol, greeting) {
  const key = req.headers['sec-websocket-key'];
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  const lines = ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`];
  if (protocol) lines.push(`Sec-WebSocket-Protocol: ${protocol}`);
  socket.write(lines.join('\r\n') + '\r\n\r\n');
  const payload = Buffer.from(greeting, 'utf8');
  socket.write(Buffer.concat([Buffer.from([0x81, payload.length]), payload]));
  socket.on('data', () => {}); // ignore client frames (close etc.)
  socket.on('error', () => {});
  setTimeout(() => socket.destroy(), 2000).unref();
}
