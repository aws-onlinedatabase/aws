import type { Env } from './env.ts';
import { Bad } from './errors.ts';
/** Keys typed in Settings are stored encrypted. The Worker secret SETTINGS_KEY opens them; the database alone cannot. */
async function key(env: Env) {
  if (!env.SETTINGS_KEY) throw new Bad('Keys cannot be saved yet: the Worker secret SETTINGS_KEY is missing.', 503);
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.SETTINGS_KEY)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)), un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** `use` names what the value is for, so a sealed value copied to another place does not open there. */
export async function seal(env: Env, use: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(use) }, await key(env), new TextEncoder().encode(text));
  return JSON.stringify({ iv: b64(iv), c: b64(new Uint8Array(c)), hint: text.slice(-4) });
}
export async function unseal(env: Env, use: string, sealed: string): Promise<string> {
  const { iv, c } = JSON.parse(sealed) as { iv: string; c: string };
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(iv), additionalData: new TextEncoder().encode(use) }, await key(env), un64(c))); }
  catch (e) { if (e instanceof Bad) throw e; throw new Bad('The saved key can no longer be opened. Save it again in Settings.'); }
}
export const hintOf = (sealed: string) => (JSON.parse(sealed) as { hint: string }).hint;
