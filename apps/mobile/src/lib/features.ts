/**
 * Feature flags (build time). Timesheets are parked: WIRKY already runs them in BoondManager (ADR 0010).
 * Set EXPO_PUBLIC_FEATURE_TIMESHEETS=true to bring the timesheet screens back.
 */
export const features = {
  timesheets: process.env.EXPO_PUBLIC_FEATURE_TIMESHEETS === 'true',
} as const;
