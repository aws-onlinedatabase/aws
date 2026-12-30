import { expect, it } from 'vitest';
import { b64u, encrypt, un64u } from '../src/worker/push.ts';

/** What a browser does with the message, written from RFC 8291 and apart from the sender. */
export async function open(body: Uint8Array, pair: CryptoKeyPair, auth: Uint8Array): Promise<string> {
  const salt = body.slice(0, 16), rs = new DataView(body.buffer, body.byteOffset).getUint32(16), n = body[20], as = body.slice(21, 21 + n), data = body.slice(21 + n), te = new TextEncoder();
  expect([rs, n]).toEqual([4096, 65]);
  const mac = async (k: Uint8Array, d: Uint8Array) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', k as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), d as BufferSource));
  const cat = (...x: Uint8Array[]) => Uint8Array.from(x.flatMap((y) => [...y])), one = new Uint8Array([1]), ua = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, false, []) } as never, pair.privateKey, 256));
  const ikm = await mac(await mac(auth, ecdh), cat(te.encode('WebPush: info\0'), ua, as, one)), prk = await mac(salt, ikm);
  const cek = (await mac(prk, cat(te.encode('Content-Encoding: aes128gcm\0'), one))).slice(0, 16), iv = (await mac(prk, cat(te.encode('Content-Encoding: nonce\0'), one))).slice(0, 12);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), data));
  expect(plain.at(-1)).toBe(2); return new TextDecoder().decode(plain.slice(0, -1));
}
it('encrypts so that only the device can read it', async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair, auth = crypto.getRandomValues(new Uint8Array(16)), p256dh = b64u((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  expect(un64u(b64u(auth))).toEqual(auth);
  expect(await open(await encrypt({ endpoint: '', p256dh, auth: b64u(auth) }, 'Low battery, 12% ñ'), pair, auth)).toBe('Low battery, 12% ñ');
});
it('gives the standard key of the example in RFC 8291', async () => {
  const jwk = { kty: 'EC', crv: 'P-256', x: 'JXGyvs3942BVGq8e0PTNNmwRzr5VX4m8t7GGpTM5FzE', y: 'aHiOLhqBtaVK2BsvU6AAECo4lU9iixvqvR1uTMhKG2w'.slice(0, 43), d: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94' };
  const ua = un64u('BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'), key = await crypto.subtle.importKey('jwk', { ...jwk, x: b64u(ua.slice(1, 33)), y: b64u(ua.slice(33)) }, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  const body = un64u('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  expect(await open(body, { privateKey: key, publicKey: pub } as CryptoKeyPair, un64u('BTBZMqHH6r4Tts7J_aSIgg'))).toBe('When I grow up, I want to be a watermelon');
});
