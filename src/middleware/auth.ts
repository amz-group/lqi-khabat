import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isStoredAdminUid, upsertAdminUser } from '../db/submissionsRepo.ts';

const BOOTSTRAPPED_ADMIN_EMAIL = 'muhammadbarzan889@gmail.com';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAdminAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }

  if (!decoded.email_verified) {
    res.status(403).json({ error: 'Forbidden: Email not verified' });
    return;
  }

  const email = (decoded.email ?? '').trim().toLowerCase();
  const isBootstrappedAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  try {
    if (isBootstrappedAdmin) {
      await upsertAdminUser(decoded.uid, email);
      req.user = decoded;
      next();
      return;
    }

    const allowed = await isStoredAdminUid(decoded.uid);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden: Admin access required' });
      return;
    }

    req.user = decoded;
    next();
  } catch (error) {
    console.error('Admin verification check failed:', error);
    res.status(500).json({ error: 'Failed to verify admin access' });
  }
};
