export interface Env {
  DB: D1Database; ASSETS: Fetcher;
  ALERT_EMAIL_FROM?: string;
  /** one-time code for creating the first administrator */ SETUP_CODE?: string; ZENTRA_API_KEY?: string; /** tests only */ ZENTRA_BASE_URL?: string; TELEGRAM_BOT_TOKEN?: string; RESEND_API_KEY?: string;
}
