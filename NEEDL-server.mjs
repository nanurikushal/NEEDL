import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Run beside NEEDL.html with Node. Keep the MusicKit .p8 file outside the served files.
// Set APPLE_TEAM_ID, APPLE_KEY_ID and MUSICKIT_KEY_PATH in the server environment.
// For an HTTPS reverse proxy set NEEDL_ORIGIN to the public origin.
export function developerToken(team, keyId, key, origin) {
  const now = Math.floor(Date.now() / 1000);
  const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url');
  const header = encode({ alg: 'ES256', kid: keyId });
  const claims = encode({ iss: team, iat: now, exp: now + 3600, origin: [origin] });
  const payload = header + '.' + claims;
  const signature = sign('sha256', Buffer.from(payload), { key, dsaEncoding: 'ieee-p1363' });
  return payload + '.' + signature.toString('base64url');
}

export function serve(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') return response.writeHead(405).end();
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/spotify.mjs') {
    response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    return response.end(readFileSync(new URL('public/spotify.mjs', import.meta.url)));
  }
  if (pathname === '/' || pathname === '/NEEDL.html') {
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    return response.end(readFileSync(new URL('public/index.html', import.meta.url)));
  }
  if (request.url !== '/api/music-token') return response.writeHead(404).end();
  response.setHeader('Content-Type', 'application/json');
  const { APPLE_TEAM_ID, APPLE_KEY_ID, MUSICKIT_KEY_PATH, NEEDL_ORIGIN } = process.env;
  try {
    if (!APPLE_TEAM_ID || !APPLE_KEY_ID || !MUSICKIT_KEY_PATH) throw Error();
    const key = readFileSync(MUSICKIT_KEY_PATH);
    const token = developerToken(APPLE_TEAM_ID, APPLE_KEY_ID, key, NEEDL_ORIGIN || 'http://localhost:4173');
    response.end(JSON.stringify({ developerToken: token }));
  } catch {
    response.writeHead(503).end(JSON.stringify({ error: 'MusicKit credentials unavailable' }));
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer(serve).listen(4173, '127.0.0.1', () => console.log('http://localhost:4173'));
}
