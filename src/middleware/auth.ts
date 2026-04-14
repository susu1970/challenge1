import type { NextFunction, Request, Response } from 'express';
import type { Account, SessionRecord } from '../types';
import { AuthService } from '../services/authService';
import { SessionService } from '../services/sessionService';

export interface AuthedRequest extends Request {
  account: Account;
  session: SessionRecord;
}

export const requireAuth = (authService: AuthService, sessionService: SessionService) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const session = await sessionService.getByToken(token);
    if (!session) {
      res.status(401).json({ error: 'Session invalid or expired' });
      return;
    }

    const account = authService.getAccountById(session.accountId);
    if (!account) {
      res.status(401).json({ error: 'Account no longer exists' });
      return;
    }

    (req as AuthedRequest).account = account;
    (req as AuthedRequest).session = session;
    next();
  };
};
