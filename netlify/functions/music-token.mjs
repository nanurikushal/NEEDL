import { developerToken } from '../../NEEDL-server.mjs';

export const config = { path: '/api/music-token' };

export default function musicToken(request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } });
  }
  const { APPLE_TEAM_ID, APPLE_KEY_ID, MUSICKIT_PRIVATE_KEY, NEEDL_ORIGIN } = process.env;
  try {
    if (!APPLE_TEAM_ID || !APPLE_KEY_ID || !MUSICKIT_PRIVATE_KEY) throw Error();
    const origin = new URL(NEEDL_ORIGIN || request.url).origin;
    const key = MUSICKIT_PRIVATE_KEY.replaceAll('\\n', '\n');
    const token = developerToken(APPLE_TEAM_ID, APPLE_KEY_ID, key, origin);
    return Response.json({ developerToken: token }, { headers });
  } catch {
    return Response.json({ error: 'MusicKit credentials unavailable' }, { status: 503, headers });
  }
}
