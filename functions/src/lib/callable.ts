import { defineBoolean } from 'firebase-functions/params';
import type { CallableOptions } from 'firebase-functions/v2/https';

/**
 * App Check enforcement for every callable, as one deploy-time switch.
 * Rollout (docs/SETUP.md §9): ship the app with App Check first and leave
 * this `false` while the console's App Check metrics show how much traffic
 * carries a valid token; flip to `true` in functions/.env and redeploy once
 * they do. Unenforced, a missing/invalid token is still logged, not
 * rejected — and the Functions emulator never enforces it either way.
 *
 * firebase-functions resolves this param when each onCall is constructed
 * (module load), which logs a harmless "value() invoked during function
 * deployment" warning during discovery; at runtime the instance loads with
 * functions/.env applied, so the deployed value is the one enforced.
 */
export const ENFORCE_APP_CHECK = defineBoolean('ENFORCE_APP_CHECK', {
  default: false,
  description: 'Reject callable requests without a valid App Check token.',
});

export const CALLABLE_OPTIONS: CallableOptions = { enforceAppCheck: ENFORCE_APP_CHECK };
