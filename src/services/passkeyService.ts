import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { DataStore } from '../db/store';
import { randomId } from '../utils/crypto';
import { isExpired, minutesFromNowIso, nowIso } from '../utils/time';
import type { Account, WebAuthnChallenge } from '../types';

const CHALLENGE_MINUTES = 5;

interface PasskeyConfig {
  rpName: string;
  rpID: string;
  expectedOrigin: string;
}

export class PasskeyService {
  constructor(
    private readonly store: DataStore,
    private readonly config: PasskeyConfig,
  ) {}

  async createRegistrationOptions(account: Account): Promise<{ challengeId: string; options: unknown }> {
    const options = await generateRegistrationOptions({
      rpName: this.config.rpName,
      rpID: this.config.rpID,
      userID: new TextEncoder().encode(account.id),
      userName: account.username,
      userDisplayName: account.displayName,
      timeout: 60_000,
      attestationType: 'none',
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'preferred',
      },
      excludeCredentials: account.passkeys.map((pk) => ({
        id: pk.id,
        transports: pk.transports as never,
      })),
    });

    const challenge = await this.createChallengeRecord(account.id, 'register', options.challenge);
    return { challengeId: challenge.id, options };
  }

  async verifyRegistration(params: {
    account: Account;
    challengeId: string;
    response: Record<string, unknown>;
  }): Promise<Awaited<ReturnType<typeof verifyRegistrationResponse>>> {
    const challenge = await this.consumeChallenge(params.account.id, 'register', params.challengeId);
    if (!challenge) {
      throw new Error('Registration challenge not found or expired');
    }

    return verifyRegistrationResponse({
      response: params.response as unknown as Parameters<typeof verifyRegistrationResponse>[0]['response'],
      expectedChallenge: challenge.challenge,
      expectedOrigin: this.config.expectedOrigin,
      expectedRPID: this.config.rpID,
      requireUserVerification: false,
    });
  }

  async createAuthenticationOptions(account: Account): Promise<{ challengeId: string; options: unknown }> {
    const options = await generateAuthenticationOptions({
      rpID: this.config.rpID,
      timeout: 60_000,
      userVerification: 'preferred',
      allowCredentials: account.passkeys.map((pk) => ({
        id: pk.id,
        transports: pk.transports as never,
      })),
    });

    const challenge = await this.createChallengeRecord(account.id, 'login', options.challenge);
    return { challengeId: challenge.id, options };
  }

  async verifyAuthentication(params: {
    account: Account;
    challengeId: string;
    response: Record<string, unknown>;
  }): Promise<Awaited<ReturnType<typeof verifyAuthenticationResponse>>> {
    const challenge = await this.consumeChallenge(params.account.id, 'login', params.challengeId);
    if (!challenge) {
      throw new Error('Login challenge not found or expired');
    }

    const responseId = params.response.id;
    const passkey = params.account.passkeys.find((pk) => pk.id === responseId);
    if (!passkey) {
      throw new Error('Passkey not registered for this account');
    }

    return verifyAuthenticationResponse({
      response: params.response as unknown as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
      expectedChallenge: challenge.challenge,
      expectedOrigin: this.config.expectedOrigin,
      expectedRPID: this.config.rpID,
      requireUserVerification: false,
      credential: {
        id: passkey.id,
        publicKey: Buffer.from(passkey.publicKey, 'base64url'),
        counter: passkey.counter,
        transports: passkey.transports as never,
      },
    });
  }

  private async createChallengeRecord(
    accountId: string,
    kind: WebAuthnChallenge['kind'],
    challengeValue: string,
  ): Promise<WebAuthnChallenge> {
    const record: WebAuthnChallenge = {
      id: randomId(),
      accountId,
      kind,
      challenge: challengeValue,
      createdAt: nowIso(),
      expiresAt: minutesFromNowIso(CHALLENGE_MINUTES),
    };
    this.store.data.webauthnChallenges.push(record);
    await this.store.save();
    return record;
  }

  private async consumeChallenge(
    accountId: string,
    kind: WebAuthnChallenge['kind'],
    challengeId: string,
  ): Promise<WebAuthnChallenge | undefined> {
    const challenge = this.store.data.webauthnChallenges.find(
      (item) => item.accountId === accountId && item.kind === kind && item.id === challengeId,
    );
    if (!challenge || isExpired(challenge.expiresAt)) {
      return undefined;
    }

    this.store.data.webauthnChallenges = this.store.data.webauthnChallenges.filter(
      (item) => item.id !== challenge.id,
    );
    await this.store.save();
    return challenge;
  }
}
