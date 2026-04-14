import bcrypt from 'bcryptjs';
import { DataStore } from '../db/store';
import { randomId } from '../utils/crypto';
import { isExpired, minutesFromNowIso, nowIso } from '../utils/time';
import type { Account, MfaChallenge, SubjectType } from '../types';

const MFA_CHALLENGE_MINUTES = 5;

export class AuthService {
  constructor(private readonly store: DataStore) {}

  findAccount(subjectType: SubjectType, username: string): Account | undefined {
    return this.store.data.accounts.find(
      (item) => item.subjectType === subjectType && item.username === username,
    );
  }

  getAccountById(accountId: string): Account | undefined {
    return this.store.data.accounts.find((item) => item.id === accountId);
  }

  async verifyPassword(account: Account, password: string): Promise<boolean> {
    return bcrypt.compare(password, account.passwordHash);
  }

  sanitizeAccount(account: Account): Omit<Account, 'passwordHash' | 'passkeys'> & {
    passkeyCount: number;
  } {
    return {
      id: account.id,
      subjectType: account.subjectType,
      username: account.username,
      displayName: account.displayName,
      mfaEnabled: account.mfaEnabled,
      createdAt: account.createdAt,
      passkeyCount: account.passkeys.length,
    };
  }

  async createMfaChallenge(accountId: string, baseMethod: MfaChallenge['baseMethod']): Promise<MfaChallenge> {
    const challenge: MfaChallenge = {
      id: randomId(),
      accountId,
      baseMethod,
      createdAt: nowIso(),
      expiresAt: minutesFromNowIso(MFA_CHALLENGE_MINUTES),
    };
    this.store.data.mfaChallenges.push(challenge);
    await this.store.save();
    return challenge;
  }

  async consumeMfaChallenge(challengeId: string): Promise<MfaChallenge | undefined> {
    const challenge = this.store.data.mfaChallenges.find((item) => item.id === challengeId);
    if (!challenge || isExpired(challenge.expiresAt)) {
      return undefined;
    }

    this.store.data.mfaChallenges = this.store.data.mfaChallenges.filter(
      (item) => item.id !== challenge.id,
    );
    await this.store.save();
    return challenge;
  }

  async saveAccount(account: Account): Promise<void> {
    const index = this.store.data.accounts.findIndex((item) => item.id === account.id);
    if (index === -1) {
      throw new Error('Account not found while saving');
    }
    this.store.data.accounts[index] = account;
    await this.store.save();
  }
}
