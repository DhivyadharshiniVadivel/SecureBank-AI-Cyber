import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getDb } from '../database/client.js';
import { AuthUser } from '../types/express.d.js';

export const CUSTOMER_COOKIE = 'sb_customer_token';
export const ADMIN_COOKIE = 'sb_admin_token';
export const CSRF_COOKIE = 'sb_csrf_token';

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(user, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function issueCsrfToken(res: Response): string {
  const token = crypto.randomBytes(24).toString('hex');
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: false,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 4 * 60 * 60 * 1000,
    path: '/',
  });
  return token;
}

export function setAuthCookie(res: Response, cookieName: string, token: string): void {
  res.cookie(cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 4 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response, cookieName: string): void {
  res.clearCookie(cookieName, { path: '/' });
}

function extractToken(req: Request, preferredRole?: 'CUSTOMER' | 'ADMIN'): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (preferredRole === 'ADMIN') {
    return (req.cookies?.[ADMIN_COOKIE] as string) || null;
  }
  if (preferredRole === 'CUSTOMER') {
    return (req.cookies?.[CUSTOMER_COOKIE] as string) || null;
  }
  return (
    (req.cookies?.[CUSTOMER_COOKIE] as string) ||
    (req.cookies?.[ADMIN_COOKIE] as string) ||
    null
  );
}

async function verifySessionActive(sessionId: string): Promise<boolean> {
  const db = await getDb();
  const sql =
    db.getDriver() === 'mysql'
      ? 'SELECT id FROM session_records WHERE session_id = ? AND is_revoked = 0 AND expires_at > NOW()'
      : "SELECT id FROM session_records WHERE session_id = ? AND is_revoked = 0 AND expires_at > datetime('now')";
  const rows = await db.query<{ id: number }>(sql, [sessionId]);
  return rows.length > 0;
}

export function requireAuth(requiredRole: 'CUSTOMER' | 'ADMIN') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req, requiredRole);
      if (!token) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }

      const decoded = jwt.verify(token, env.jwtSecret) as AuthUser;
      if (decoded.role !== requiredRole) {
        res.status(403).json({ success: false, message: 'Insufficient role permissions.' });
        return;
      }

      const active = await verifySessionActive(decoded.sessionId);
      if (!active) {
        res.status(401).json({ success: false, message: 'Session expired or revoked. Please log in again.' });
        return;
      }

      req.authUser = decoded;
      next();
    } catch {
      res.status(401).json({ success: false, message: 'Invalid or expired authentication session.' });
    }
  };
}

export async function attachOptionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (token) {
    try {
      const decoded = jwt.verify(token, env.jwtSecret) as AuthUser;
      const active = await verifySessionActive(decoded.sessionId);
      if (active) req.authUser = decoded;
    } catch {
      // Ignore invalid optional token
    }
  }
  next();
}
