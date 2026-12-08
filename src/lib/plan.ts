/**
 * The real Firebase project (unithub-a4b55) is on the free Spark plan for
 * now, which can't run Cloud Functions or (for new projects) Cloud Storage.
 * Flip this to `false` once it's on Blaze and the functions/storage rules
 * are deployed — that's the whole switch.
 */
const PROJECT_ON_FREE_PLAN = true;

/**
 * Owner-only "personal rent book" mode, for release builds against a
 * free-plan project. Every feature that needs a callable or Storage is
 * hidden rather than left to fail:
 *
 *  - owners sign up with a plain client write (`chooseRole`) and skip the
 *    mandatory recovery PIN (setRecoveryCredential is a callable) — so a
 *    lost/reset phone means a lost account;
 *  - no tenant role or linking (link codes/invites are callables), no
 *    account recovery, move-out, payment voiding or account deletion;
 *  - no repair photos (Storage).
 *
 * `__DEV__` builds always get full mode: they talk to the local emulator
 * suite, which has Functions and Storage regardless of the real plan.
 */
export const FREE_PLAN_MODE: boolean = !__DEV__ && PROJECT_ON_FREE_PLAN;
