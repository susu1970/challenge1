import { randomId, randomToken, sha256 } from '../utils/crypto';
import { minutesFromNowIso, nowIso } from '../utils/time';
import type { Account, AuthMethod, SessionRecord } from '../types';
import { DataStore } from '../db/store';

const SESSION_MINUTES = 60 * 24 * 7;

export class SessionService {
  constructor(private readonly store: DataStore) {}

  async createSession(params: {
    account: Account;
    authMethod: AuthMethod;
    deviceLabel?: string;
    userAgent: string;
    ip: string;
  }): Promise<{ token: string; session: SessionRecord }> {
    const token = randomToken();
    const session: SessionRecord = {
      id: randomId(),
      accountId: params.account.id,
      subjectType: params.account.subjectType,
      tokenHash: sha256(token),
      deviceId: randomId(),
      deviceLabel: params.deviceLabel?.trim() || 'Unnamed Device',
      userAgent: params.userAgent,
      ip: params.ip,
      authMethod: params.authMethod,
      createdAt: nowIso(),
      expiresAt: minutesFromNowIso(SESSION_MINUTES),
      lastSeenAt: nowIso(),
    };
    this.store.data.sessions.push(session);
    await this.store.save();
    return { token, session };
  }

  async getByToken(token: string): Promise<SessionRecord | undefined> {
    const tokenHash = sha256(token);
    const session = this.store.data.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) {
      return undefined;
    }
    if (Date.parse(session.expiresAt) <= Date.now()) {
      this.store.data.sessions = this.store.data.sessions.filter((s) => s.id !== session.id);
      await this.store.save();
      return undefined;
    }
    session.lastSeenAt = nowIso();
    await this.store.save();
    return session;
  }

  async listForAccount(accountId: string): Promise<SessionRecord[]> {
    return this.store.data.sessions
      .filter((s) => s.accountId === accountId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  async revokeSession(accountId: string, sessionId: string): Promise<boolean> {
    const before = this.store.data.sessions.length;
    this.store.data.sessions = this.store.data.sessions.filter(
      (s) => !(s.accountId === accountId && s.id === sessionId),
    );
    const changed = before !== this.store.data.sessions.length;
    if (changed) {
      await this.store.save();
    }
    return changed;
  }
}
