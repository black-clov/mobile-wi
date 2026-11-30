/**
 * Feature flags read at build time. Timesheets are parked since WIRKY uses BoondManager for them
 * (re-enable with NEXT_PUBLIC_FEATURE_TIMESHEETS=true; routes and code are kept).
 */
export const TIMESHEETS_ENABLED = process.env.NEXT_PUBLIC_FEATURE_TIMESHEETS === 'true';
