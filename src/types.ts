export type SubjectType = 'member' | 'community_staff' | 'platform_staff';

export type AuthMethod =
  | 'password'
  | 'otp'
  | 'passkey'
  | 'password+mfa'
  | 'passkey+mfa';

export interface PasskeyRecord {
  id: string;
  publicKey: string;
  counter: number;
  transports?: string[];
  deviceType?: string;
  backedUp?: boolean;
}

export interface Account {
  id: string;
  subjectType: SubjectType;
  username: string;
  displayName: string;
  passwordHash: string;
  mfaEnabled: boolean;
  passkeys: PasskeyRecord[];
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  accountId: string;
  subjectType: SubjectType;
  tokenHash: string;
  deviceId: string;
  deviceLabel: string;
  userAgent: string;
  ip: string;
  authMethod: AuthMethod;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

export interface OtpCode {
  id: string;
  accountId: string;
  purpose: 'login' | 'mfa';
  code: string;
  expiresAt: string;
  consumedAt?: string;
  createdAt: string;
}

export interface WebAuthnChallenge {
  id: string;
  accountId: string;
  kind: 'register' | 'login';
  challenge: string;
  expiresAt: string;
  createdAt: string;
}

export interface MfaChallenge {
  id: string;
  accountId: string;
  baseMethod: 'password' | 'passkey';
  expiresAt: string;
  createdAt: string;
}

export interface Database {
  accounts: Account[];
  sessions: SessionRecord[];
  otpCodes: OtpCode[];
  webauthnChallenges: WebAuthnChallenge[];
  mfaChallenges: MfaChallenge[];
}

export interface AuthResult {
  token: string;
  session: SessionRecord;
}
