/** The words of the activity log. The server uses them too, so a search finds what people see. */
export const ACTIONS: Record<string, string> = {
  login: 'signed in', login_failed: 'entered a wrong password', setup: 'set up the system', password_change: 'changed their password', password_reset: 'reset the password of', password_ask: 'asked for a password reset link', password_email: 'set a new password with an email link', email_change: 'changed their email',
  user_create: 'created the account', invite: 'made a new invitation link for', invite_mail: 'emailed the invitation link to', join: 'set their password with the invitation link', user_update: 'changed the account', user_delete: 'deleted the account',
  create: 'added a record to', update: 'edited a record in', delete: 'deleted a record from', restore: 'restored a deleted record in', purge: 'permanently deleted a record from',
  import: 'imported readings into', sync: 'read new data from ZENTRA for', notify: 'notified the team about', care: 'changed the maintenance list of', care_remind: 'changed the maintenance reminder of', visit: 'recorded a visit to', visit_delete: 'deleted a visit to', photo: 'added a photo of', photo_delete: 'deleted a photo of',
  report_submit: 'marked as submitted the report', report_unsubmit: 'marked as not submitted the report', report_remind: 'reminded the team about the report', check_out: 'left out a reading of', check_real: 'confirmed as real a reading of', check_check: 'undid the decision on a reading of', gauge: 'marked the rain gauge as cleaned at',
  station_create: 'added the station', station_update: 'changed the station', station_delete: 'removed the station',
  pa_create: 'added the protected area', pa_update: 'renamed the protected area', pa_delete: 'removed the protected area',
  zentra_key: 'saved the ZENTRA key', zentra_key_delete: 'removed the ZENTRA key', map: 'changed the map', report: 'edited the report', ai: 'asked the AI to write for', ai_approve: 'approved an AI text for the report of', settings: 'changed the settings', roles: 'changed the role permissions',
  backup: 'made a backup', backup_restore: 'restored from a backup', audit_clear: 'deleted the whole activity log',
};
export const TABLE_NAMES: Record<string, string> = {
  events: 'Disasters and programs', data_requests: 'Data requests', instruments: 'Instruments', contacts: 'Alert contacts', stations: 'Stations', readings: 'Zentra readings', days: 'Daily summaries', alerts: 'Alerts', care_tasks: 'Maintenance list', care_visits: 'Station visits', care_photos: 'Visit photos', checks: 'Data check', drive_folders: 'Google Drive folders', report_texts: 'Report texts', ai_texts: 'AI texts', ai_usage: 'AI use',
  recycle: 'Recycle bin', area_settings: 'Protected area settings', users: 'Accounts', password_resets: 'Password reset links', invites: 'Invitation links', sessions: 'Sign-in check', login_failures: 'Sign-in check', protected_areas: 'Protected areas', site_settings: 'Settings', audit_log: 'Activity log', server_errors: 'Error log', d1_migrations: 'Database update check',
};
export interface LogRow { id: number; at: number; who: string | null; action: string; tbl: string | null; record: string | null; pa: string | null; detail: string | null; n: number }
