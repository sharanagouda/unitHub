import { getFunctions, httpsCallable, type Functions } from '@react-native-firebase/functions';

let instance: Functions | undefined;

/** The default-app Functions instance, created once and reused. */
export function functionsInstance(): Functions {
  instance ??= getFunctions();
  return instance;
}

/**
 * Typed client-side wrappers for functions/src/*.ts's callables. Kept in
 * sync by hand — functions/ is a separate npm package (see docs/SETUP.md),
 * so it can't export its request/response types for this package to import.
 */

export interface ClaimTenantInviteRequest {
  tenancyId: string;
  inviteToken?: string;
}
export interface ClaimTenantInviteResponse {
  tenancyId: string;
  unitId: string;
}

export function claimTenantInvite(data: ClaimTenantInviteRequest) {
  return httpsCallable<ClaimTenantInviteRequest, ClaimTenantInviteResponse>(
    functionsInstance(),
    'claimTenantInvite',
  )(data);
}

export interface CreateTenantInviteRequest {
  tenancyId: string;
}
export interface CreateTenantInviteResponse {
  tenancyId: string;
  inviteToken: string;
}

export function createTenantInvite(data: CreateTenantInviteRequest) {
  return httpsCallable<CreateTenantInviteRequest, CreateTenantInviteResponse>(
    functionsInstance(),
    'createTenantInvite',
  )(data);
}

export interface EndTenancyRequest {
  tenancyId: string;
  moveOutDate: string;
}
export interface EndTenancyResponse {
  tenancyId: string;
}

export function endTenancy(data: EndTenancyRequest) {
  return httpsCallable<EndTenancyRequest, EndTenancyResponse>(functionsInstance(), 'endTenancy')(data);
}

export interface VoidPaymentRequest {
  paymentId: string;
  reason: string;
}
export interface VoidPaymentResponse {
  paymentId: string;
}

export function voidPayment(data: VoidPaymentRequest) {
  return httpsCallable<VoidPaymentRequest, VoidPaymentResponse>(functionsInstance(), 'voidPayment')(data);
}

export interface CreateLinkCodeRequest {
  tenancyId: string;
}
export interface CreateLinkCodeResponse {
  tenancyId: string;
  code: string;
  expiresAtMillis: number;
}

export function createLinkCode(data: CreateLinkCodeRequest) {
  return httpsCallable<CreateLinkCodeRequest, CreateLinkCodeResponse>(functionsInstance(), 'createLinkCode')(data);
}

export interface RedeemLinkCodeRequest {
  code: string;
}
export interface RedeemLinkCodeResponse {
  tenancyId: string;
  unitId: string;
}

export function redeemLinkCode(data: RedeemLinkCodeRequest) {
  return httpsCallable<RedeemLinkCodeRequest, RedeemLinkCodeResponse>(functionsInstance(), 'redeemLinkCode')(data);
}

export interface BecomeOwnerResponse {
  uid: string;
}

/** Adds the owner role to the caller's own account — see
 *  functions/src/becomeOwner.ts's doc comment. */
export function becomeOwner() {
  return httpsCallable<Record<string, never>, BecomeOwnerResponse>(functionsInstance(), 'becomeOwner')({});
}

export interface DeleteAccountResponse {
  uid: string;
}

/** Permanently deletes the caller's account and data — see
 *  functions/src/deleteAccount.ts. The Auth user is gone afterwards; the
 *  caller should sign out locally. */
export function deleteAccount() {
  return httpsCallable<Record<string, never>, DeleteAccountResponse>(functionsInstance(), 'deleteAccount')({});
}

export interface DevSignInAsSeedRequest {
  uid: string;
}
export interface DevSignInAsSeedResponse {
  customToken: string;
}

/** Emulator-only — see functions/src/devSignInAsSeed.ts's doc comment. */
export function devSignInAsSeed(data: DevSignInAsSeedRequest) {
  return httpsCallable<DevSignInAsSeedRequest, DevSignInAsSeedResponse>(functionsInstance(), 'devSignInAsSeed')(data);
}

export interface SetRecoveryCredentialRequest {
  phone: string;
  pin: string;
  /** Also grant the owner role, atomically with the credential — see
   *  functions/src/setRecoveryCredential.ts. */
  becomeOwner?: boolean;
}
export interface SetRecoveryCredentialResponse {
  uid: string;
}

export function setRecoveryCredential(data: SetRecoveryCredentialRequest) {
  return httpsCallable<SetRecoveryCredentialRequest, SetRecoveryCredentialResponse>(
    functionsInstance(),
    'setRecoveryCredential',
  )(data);
}

export interface RecoverAccountRequest {
  phone: string;
  pin: string;
}
export interface RecoverAccountResponse {
  customToken: string;
}

export function recoverAccount(data: RecoverAccountRequest) {
  return httpsCallable<RecoverAccountRequest, RecoverAccountResponse>(functionsInstance(), 'recoverAccount')(data);
}
