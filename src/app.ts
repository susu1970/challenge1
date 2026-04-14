import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { DataStore } from './db/store';
import { AuthService } from './services/authService';
import { OtpService } from './services/otpService';
import { SessionService } from './services/sessionService';
import { PasskeyService } from './services/passkeyService';
import { requireAuth, type AuthedRequest } from './middleware/auth';
import type { SubjectType } from './types';

interface AppConfig {
  dataFilePath: string;
  frontendPath: string;
  rpName: string;
  rpID: string;
  expectedOrigin: string;
}

const getClientIp = (ipValue: string | undefined): string => ipValue || 'unknown';

const parseSubjectType = (value: unknown): SubjectType | null => {
  if (value === 'member' || value === 'community_staff' || value === 'platform_staff') {
    return value;
  }
  return null;
};

export const createApp = async (config: AppConfig) => {
  const app = express();
  const store = new DataStore(config.dataFilePath);
  await store.init();

  const authService = new AuthService(store);
  const otpService = new OtpService(store);
  const sessionService = new SessionService(store);
  const passkeyService = new PasskeyService(store, {
    rpName: config.rpName,
    rpID: config.rpID,
    expectedOrigin: config.expectedOrigin,
  });

  const authMiddleware = requireAuth(authService, sessionService);

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'multi-subject-auth-demo' });
  });

  app.get('/api/demo/accounts', (_req, res) => {
    res.json({
      accounts: [
        {
          subjectType: 'member',
          username: 'member.alice',
          password: 'Member123!',
          note: '普通会员账户',
        },
        {
          subjectType: 'community_staff',
          username: 'community.bob',
          password: 'Community123!',
          note: '社区运营账户',
        },
        {
          subjectType: 'platform_staff',
          username: 'platform.claire',
          password: 'Platform123!',
          note: '平台运营账户，默认开启 MFA',
        },
      ],
    });
  });

  app.post('/api/auth/password/login', async (req, res) => {
    const subjectType = parseSubjectType(req.body.subjectType);
    const username = String(req.body.username || '');
    const password = String(req.body.password || '');
    const deviceLabel = String(req.body.deviceLabel || '');

    if (!subjectType || !username || !password) {
      res.status(400).json({ error: 'subjectType, username and password are required' });
      return;
    }

    const account = authService.findAccount(subjectType, username);
    if (!account || !(await authService.verifyPassword(account, password))) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    if (account.mfaEnabled) {
      const challenge = await authService.createMfaChallenge(account.id, 'password');
      const otp = await otpService.issueOtp(account.id, 'mfa');
      res.json({
        ok: true,
        mfaRequired: true,
        challengeId: challenge.id,
        demoOtp: otp.code,
        message: 'MFA required. Use the OTP to complete sign-in.',
      });
      return;
    }

    const result = await sessionService.createSession({
      account,
      authMethod: 'password',
      deviceLabel,
      userAgent: String(req.headers['user-agent'] || ''),
      ip: getClientIp(req.ip),
    });

    res.json({
      ok: true,
      token: result.token,
      account: authService.sanitizeAccount(account),
      session: result.session,
    });
  });

  app.post('/api/auth/otp/request', async (req, res) => {
    const subjectType = parseSubjectType(req.body.subjectType);
    const username = String(req.body.username || '');
    const purpose = req.body.purpose === 'mfa' ? 'mfa' : 'login';

    if (!subjectType || !username) {
      res.status(400).json({ error: 'subjectType and username are required' });
      return;
    }

    const account = authService.findAccount(subjectType, username);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const otp = await otpService.issueOtp(account.id, purpose);
    res.json({ ok: true, demoOtp: otp.code, expiresAt: otp.expiresAt });
  });

  app.post('/api/auth/otp/login', async (req, res) => {
    const subjectType = parseSubjectType(req.body.subjectType);
    const username = String(req.body.username || '');
    const code = String(req.body.code || '');
    const deviceLabel = String(req.body.deviceLabel || '');
    if (!subjectType || !username || !code) {
      res.status(400).json({ error: 'subjectType, username and code are required' });
      return;
    }

    const account = authService.findAccount(subjectType, username);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const ok = await otpService.consumeOtp(account.id, 'login', code);
    if (!ok) {
      res.status(401).json({ error: 'OTP invalid or expired' });
      return;
    }

    const result = await sessionService.createSession({
      account,
      authMethod: 'otp',
      deviceLabel,
      userAgent: String(req.headers['user-agent'] || ''),
      ip: getClientIp(req.ip),
    });

    res.json({
      ok: true,
      token: result.token,
      account: authService.sanitizeAccount(account),
      session: result.session,
    });
  });

  app.post('/api/auth/mfa/verify', async (req, res) => {
    const challengeId = String(req.body.challengeId || '');
    const code = String(req.body.code || '');
    const deviceLabel = String(req.body.deviceLabel || '');

    if (!challengeId || !code) {
      res.status(400).json({ error: 'challengeId and code are required' });
      return;
    }

    const challenge = await authService.consumeMfaChallenge(challengeId);
    if (!challenge) {
      res.status(401).json({ error: 'MFA challenge invalid or expired' });
      return;
    }

    const account = authService.getAccountById(challenge.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const ok = await otpService.consumeOtp(account.id, 'mfa', code);
    if (!ok) {
      res.status(401).json({ error: 'MFA OTP invalid or expired' });
      return;
    }

    const authMethod = challenge.baseMethod === 'password' ? 'password+mfa' : 'passkey+mfa';
    const result = await sessionService.createSession({
      account,
      authMethod,
      deviceLabel,
      userAgent: String(req.headers['user-agent'] || ''),
      ip: getClientIp(req.ip),
    });

    res.json({
      ok: true,
      token: result.token,
      account: authService.sanitizeAccount(account),
      session: result.session,
    });
  });

  app.post('/api/auth/passkey/register/options', async (req, res) => {
    const subjectType = parseSubjectType(req.body.subjectType);
    const username = String(req.body.username || '');
    if (!subjectType || !username) {
      res.status(400).json({ error: 'subjectType and username are required' });
      return;
    }

    const account = authService.findAccount(subjectType, username);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const result = await passkeyService.createRegistrationOptions(account);
    res.json({ ok: true, challengeId: result.challengeId, options: result.options });
  });

  app.post('/api/auth/passkey/register/verify', async (req, res) => {
    const subjectType = parseSubjectType(req.body.subjectType);
    const username = String(req.body.username || '');
    const challengeId = String(req.body.challengeId || '');
    const credential = req.body.credential as Record<string, unknown>;

    if (!subjectType || !username || !challengeId || !credential) {
      res.status(400).json({ error: 'subjectType, username, challengeId and credential are required' });
      return;
    }

    const account = authService.findAccount(subjectType, username);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    try {
      const verification = await passkeyService.verifyRegistration({
        account,
        challengeId,
        response: credential,
      });

      const info = (verification as unknown as { registrationInfo?: { credential?: { id: string; publicKey: Uint8Array; counter: number; transports?: string[]; deviceType?: string; backedUp?: boolean } } }).registrationInfo;
      const credentialInfo = info?.credential;

      if (!verification.verified || !credentialInfo) {
        res.status(400).json({ error: 'Passkey registration verification failed' });
        return;
      }

      const existing = account.passkeys.find((pk) => pk.id === credentialInfo.id);
      if (!existing) {
        account.passkeys.push({
          id: credentialInfo.id,
          publicKey: Buffer.from(credentialInfo.publicKey).toString('base64url'),
          counter: credentialInfo.counter,
          transports: credentialInfo.transports,
          deviceType: credentialInfo.deviceType,
          backedUp: credentialInfo.backedUp,
        });
        await authService.saveAccount(account);
      }

      res.json({ ok: true, message: 'Passkey registered successfully', passkeyCount: account.passkeys.length });
    } catch (error) {
      res.status(400).json({ error: (error as Error).message });
    }
  });

  app.post('/api/auth/passkey/login/options', async (req, res) => {
    const subjectType = parseSubjectType(req.body.subjectType);
    const username = String(req.body.username || '');
    if (!subjectType || !username) {
      res.status(400).json({ error: 'subjectType and username are required' });
      return;
    }

    const account = authService.findAccount(subjectType, username);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }
    if (account.passkeys.length === 0) {
      res.status(400).json({ error: 'No passkeys registered for this account yet' });
      return;
    }

    const result = await passkeyService.createAuthenticationOptions(account);
    res.json({ ok: true, challengeId: result.challengeId, options: result.options });
  });

  app.post('/api/auth/passkey/login/verify', async (req, res) => {
    const subjectType = parseSubjectType(req.body.subjectType);
    const username = String(req.body.username || '');
    const challengeId = String(req.body.challengeId || '');
    const deviceLabel = String(req.body.deviceLabel || '');
    const credential = req.body.credential as Record<string, unknown>;

    if (!subjectType || !username || !challengeId || !credential) {
      res.status(400).json({ error: 'subjectType, username, challengeId and credential are required' });
      return;
    }

    const account = authService.findAccount(subjectType, username);
    if (!account) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    try {
      const verification = await passkeyService.verifyAuthentication({
        account,
        challengeId,
        response: credential,
      });

      if (!verification.verified) {
        res.status(401).json({ error: 'Passkey authentication failed' });
        return;
      }

      const responseId = String(credential.id || '');
      const passkey = account.passkeys.find((pk) => pk.id === responseId);
      if (!passkey) {
        res.status(401).json({ error: 'Credential not linked to account' });
        return;
      }

      const info = (verification as unknown as { authenticationInfo?: { newCounter: number } }).authenticationInfo;
      if (typeof info?.newCounter === 'number') {
        passkey.counter = info.newCounter;
        await authService.saveAccount(account);
      }

      if (account.mfaEnabled) {
        const challenge = await authService.createMfaChallenge(account.id, 'passkey');
        const otp = await otpService.issueOtp(account.id, 'mfa');
        res.json({
          ok: true,
          mfaRequired: true,
          challengeId: challenge.id,
          demoOtp: otp.code,
        });
        return;
      }

      const result = await sessionService.createSession({
        account,
        authMethod: 'passkey',
        deviceLabel,
        userAgent: String(req.headers['user-agent'] || ''),
        ip: getClientIp(req.ip),
      });

      res.json({
        ok: true,
        token: result.token,
        account: authService.sanitizeAccount(account),
        session: result.session,
      });
    } catch (error) {
      res.status(400).json({ error: (error as Error).message });
    }
  });

  app.get('/api/auth/me', authMiddleware, (req, res) => {
    const authedReq = req as AuthedRequest;
    res.json({
      ok: true,
      account: authService.sanitizeAccount(authedReq.account),
      session: authedReq.session,
    });
  });

  app.post('/api/auth/logout', authMiddleware, async (req, res) => {
    const authedReq = req as AuthedRequest;
    await sessionService.revokeSession(authedReq.account.id, authedReq.session.id);
    res.json({ ok: true });
  });

  app.get('/api/sessions', authMiddleware, async (req, res) => {
    const authedReq = req as AuthedRequest;
    const sessions = await sessionService.listForAccount(authedReq.account.id);
    res.json({
      ok: true,
      currentSessionId: authedReq.session.id,
      sessions,
    });
  });

  app.delete('/api/sessions/:sessionId', authMiddleware, async (req, res) => {
    const authedReq = req as AuthedRequest;
    const removed = await sessionService.revokeSession(authedReq.account.id, String(req.params.sessionId));
    if (!removed) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/store', (_req, res) => {
    const sessions = store.data.sessions.map((s) => ({
      id: s.id,
      accountId: s.accountId,
      subjectType: s.subjectType,
      deviceLabel: s.deviceLabel,
      authMethod: s.authMethod,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
    }));
    const accounts = store.data.accounts.map((a) => authService.sanitizeAccount(a));
    res.json({ ok: true, accounts, sessions, otpRecords: store.data.otpCodes.length });
  });

  app.use('/', express.static(path.resolve(config.frontendPath)));

  app.use((_req, res) => {
    res.sendFile(path.resolve(config.frontendPath, 'index.html'));
  });

  return app;
};
