export interface Env {
  DB: D1Database; ASSETS: Fetcher;
  ACCESS_TEAM_DOMAIN?: string; ACCESS_AUD?: string; ALERT_EMAIL_FROM?: string;
  DEV_NO_AUTH?: string; ZENTRA_API_KEY?: string; /** tests only */ ZENTRA_BASE_URL?: string; TELEGRAM_BOT_TOKEN?: string; RESEND_API_KEY?: string;
}
