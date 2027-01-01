export interface Env {
  /** central: accounts and the list of protected areas */ DB: D1Database; ASSETS: Fetcher;
  /** opens the keys saved in Settings */ SETTINGS_KEY?: string; CF_ACCOUNT_ID?: string; /** Cloudflare's own AI */ AI?: Ai; /** tests only */ AI_TEST_URL?: string; /** tests only */ DRIVE_TEST_URL?: string;
  ALERT_EMAIL_FROM?: string; /** tests only */ MAIL_HOST?: string; /** tests only */ MAIL_PIPE?: () => import('./mail.ts').Pipe;
  /** one-time code for creating the first administrator */ SETUP_CODE?: string; ZENTRA_API_KEY?: string; /** tests only */ ZENTRA_BASE_URL?: string; /** tests only */ CF_API_URL?: string; TELEGRAM_BOT_TOKEN?: string; RESEND_API_KEY?: string;
}
/** Each protected area keeps its data in its own database, bound as PA_<CODE> in wrangler.jsonc. */
export const paDb = (env: Env, code: string | null | undefined): D1Database | null => (/^[A-Z][A-Z0-9]{1,11}$/.test(code ?? '') && (env as unknown as Record<string, D1Database | undefined>)[`PA_${code}`]) || null;
export const paCodes = (env: Env) => Object.keys(env).filter((k) => k.startsWith('PA_') && paDb(env, k.slice(3))).map((k) => k.slice(3)).sort();
/** Areas in use. The other PA_ databases are spare, waiting for a new protected area. */
export async function usedCodes(env: Env) { const have = new Set(paCodes(env)); return (await env.DB.prepare('SELECT code FROM protected_areas ORDER BY code').all<{ code: string }>()).results.map((r) => r.code).filter((c) => have.has(c)); }
/** The same environment, but DB is the database of one protected area. */
export interface PaEnv extends Env { pa: string; /** accounts and their devices */ central: D1Database }
export function inPa(env: Env, code: string | null | undefined): PaEnv | null { const DB = paDb(env, code); return DB && { ...env, DB, pa: code!, central: env.DB }; }
