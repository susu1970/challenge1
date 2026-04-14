import { DataStore } from '../db/store';
import { randomDigits, randomId } from '../utils/crypto';
import { isExpired, minutesFromNowIso, nowIso } from '../utils/time';
import type { OtpCode } from '../types';

const OTP_MINUTES = 5;

export class OtpService {
  constructor(private readonly store: DataStore) {}

  async issueOtp(accountId: string, purpose: OtpCode['purpose']): Promise<OtpCode> {
    const code: OtpCode = {
      id: randomId(),
      accountId,
      purpose,
      code: randomDigits(6),
      createdAt: nowIso(),
      expiresAt: minutesFromNowIso(OTP_MINUTES),
    };
    this.store.data.otpCodes.push(code);
    await this.store.save();
    return code;
  }

  async consumeOtp(accountId: string, purpose: OtpCode['purpose'], code: string): Promise<boolean> {
    const record = this.store.data.otpCodes
      .filter((item) => item.accountId === accountId && item.purpose === purpose && !item.consumedAt)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .find((item) => item.code === code);

    if (!record || isExpired(record.expiresAt)) {
      return false;
    }

    record.consumedAt = nowIso();
    await this.store.save();
    return true;
  }
}
