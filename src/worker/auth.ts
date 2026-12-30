import type { Env } from './env.ts';

const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64(s)));
let cache: { at: number; keys: (JsonWebKey & { kid: string })[] } | null = null;

/** Verify the Cloudflare Access token. Returns the user's email, or null. Fails closed when Access is not configured. */
export async function authenticate(req: Request, env: Env): Promise<string | null> {
  if (env.DEV_NO_AUTH === 'true' && ['localhost', '127.0.0.1'].includes(new URL(req.url).hostname)) return 'local developer';
  const token = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  try {
    const [h, p, s] = token.split('.');
    const head = json(h), body = json(p), iss = `https://${env.ACCESS_TEAM_DOMAIN.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
    if (head.alg !== 'RS256' || body.iss !== iss || ![body.aud].flat().includes(env.ACCESS_AUD.trim()) || body.exp * 1000 < Date.now()) return null;
    if (!cache || Date.now() - cache.at > 36e5 || !cache.keys.some((k) => k.kid === head.kid))
      cache = { at: Date.now(), keys: ((await (await fetch(`${iss}/cdn-cgi/access/certs`)).json()) as { keys: (JsonWebKey & { kid: string })[] }).keys };
    const jwk = cache.keys.find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', jwk, alg, false, ['verify']);
    return (await crypto.subtle.verify(alg, key, b64(s), new TextEncoder().encode(`${h}.${p}`))) ? body.email ?? 'service' : null;
  } catch { return null; }
}
