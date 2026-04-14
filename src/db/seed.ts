import bcrypt from 'bcryptjs';
import { randomId } from '../utils/crypto';
import { nowIso } from '../utils/time';
import type { Account, Database } from '../types';

const createAccount = (
  subjectType: Account['subjectType'],
  username: string,
  displayName: string,
  password: string,
  mfaEnabled = false,
): Account => ({
  id: randomId(),
  subjectType,
  username,
  displayName,
  passwordHash: bcrypt.hashSync(password, 10),
  mfaEnabled,
  passkeys: [],
  createdAt: nowIso(),
});

export const createSeedData = (): Database => ({
  accounts: [
    createAccount('member', 'member.alice', 'Alice Member', 'Member123!'),
    createAccount('community_staff', 'community.bob', 'Bob Community', 'Community123!'),
    createAccount('platform_staff', 'platform.claire', 'Claire Platform', 'Platform123!', true),
  ],
  sessions: [],
  otpCodes: [],
  webauthnChallenges: [],
  mfaChallenges: [],
});
