import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb } from '../database/client.js';
import {
  ADMIN_COOKIE,
  clearAuthCookie,
  CUSTOMER_COOKIE,
  issueCsrfToken,
  setAuthCookie,
  signAuthToken,
} from '../middleware/auth.js';
import {
  createSecurityAlert,
  getClientIp,
  recordSecurityEvent,
} from '../security/preventionEngine.js';
import { emitSecurityAlert } from '../sockets/socketHub.js';
import { generateAccountNumber } from '../utils/masking.js';

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
    email: z.string().trim().email('Valid email address is required').max(160),
    mobileNumber: z
      .string()
      .trim()
      .regex(/^[+0-9\-\s]{8,20}$/, 'Valid mobile number is required'),
    username: z
      .string()
      .trim()
      .min(3, 'Username must be at least 3 characters')
      .max(60)
      .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may only contain letters, numbers, underscores, dots, and hyphens'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(100),
    confirmPassword: z.string(),
    accountType: z.enum(['SAVINGS', 'CHECKING', 'PREMIUM_SAVINGS']).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Username or email is required').max(160),
  password: z.string().min(1, 'Password is required').max(128),
});

function sessionExpiryIso(): string {
  return new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

export async function registerCustomer(req: Request, res: Response): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Invalid registration details.',
    });
    return;
  }

  const { fullName, email, mobileNumber, username, password, accountType } = parsed.data;
  const db = await getDb();

  const existing = await db.query<{ id: number }>(
    'SELECT id FROM customers WHERE email = ? OR username = ?',
    [email.toLowerCase(), username]
  );
  if (existing.length > 0) {
    res.status(409).json({
      success: false,
      message: 'An account with this email or username already exists.',
    });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const customerUid = uuidv4();
  const demoOpeningBalance = 50000.0;

  let accountNumber = generateAccountNumber();
  for (let i = 0; i < 5; i++) {
    const dup = await db.query<{ id: number }>(
      'SELECT id FROM bank_accounts WHERE account_number = ?',
      [accountNumber]
    );
    if (dup.length === 0) break;
    accountNumber = generateAccountNumber();
  }

  const created = await db.transaction(async (tx) => {
    const custRes = await tx.execute(
      `INSERT INTO customers (customer_uid, full_name, email, mobile_number, username, password_hash, status)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
      [customerUid, fullName, email.toLowerCase(), mobileNumber, username, passwordHash]
    );
    const customerId = custRes.insertId;

    const acctRes = await tx.execute(
      `INSERT INTO bank_accounts (customer_id, account_number, account_type, balance, currency, daily_transfer_limit, status, is_demo_account)
       VALUES (?, ?, ?, ?, 'INR', 250000.00, 'ACTIVE', ?)`,
      [customerId, accountNumber, accountType ?? 'SAVINGS', demoOpeningBalance, true]
    );

    const txRef = `TXN-${uuidv4().slice(0, 8).toUpperCase()}`;
    await tx.execute(
      `INSERT INTO transactions
       (transaction_ref, account_id, counterparty_account_number, counterparty_name, direction, transaction_type, amount, balance_after, description, status)
       VALUES (?, ?, '0000000000', 'SecureBank Treasury (Demo)', 'CREDIT', 'OPENING_DEPOSIT', ?, ?, 'Demo opening account balance', 'COMPLETED')`,
      [txRef, acctRes.insertId, demoOpeningBalance, demoOpeningBalance]
    );

    const last4 = accountNumber.slice(-4);
    await tx.execute(
      `INSERT INTO debit_cards
       (customer_id, account_id, card_number_masked, card_last4, card_holder_name, expiry_month, expiry_year,
        card_network, status, daily_limit, online_enabled, international_enabled, contactless_enabled)
       VALUES (?, ?, ?, ?, ?, '09', '2030', 'VISA_PLATINUM', 'ACTIVE', 100000.00, ?, ?, ?)`,
      [customerId, acctRes.insertId, `4532 •••• •••• ${last4}`, last4, fullName.toUpperCase(), true, false, true]
    );

    return { customerId, accountId: acctRes.insertId };
  });

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Customer Registration',
      requestMethod: req.method,
      endpoint: '/api/auth/register',
      requestType: 'REGISTRATION REQUEST COMPLETED',
      actorType: 'CUSTOMER',
      actorId: String(created.customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Registration input validated, parameterized INSERT executed, demo bank account initialized.',
    });
  }

  res.status(201).json({
    success: true,
    message: 'Bank account created successfully with demo opening balance. You can now sign in.',
    customer: {
      id: created.customerId,
      customerUid,
      fullName,
      email: email.toLowerCase(),
      username,
      accountNumber,
      openingBalance: demoOpeningBalance,
      isDemoAccount: true,
    },
  });
}

export async function loginCustomer(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Invalid login input.',
    });
    return;
  }

  const { identifier, password } = parsed.data;
  const db = await getDb();
  const sourceIp = getClientIp(req);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 200);

  const customers = await db.query<{
    id: number;
    customer_uid: string;
    full_name: string;
    email: string;
    username: string;
    password_hash: string;
    status: string;
    failed_login_attempts: number;
    locked_until: string | null;
  }>(
    `SELECT id, customer_uid, full_name, email, username, password_hash, status, failed_login_attempts, locked_until
     FROM customers
     WHERE username = ? OR email = ?`,
    [identifier, identifier.toLowerCase()]
  );

  if (customers.length === 0) {
    await db.execute(
      `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
       VALUES (NULL, ?, 'CUSTOMER', ?, ?, 'FAILED_CREDENTIALS', ?)`,
      [identifier.slice(0, 120), sourceIp, userAgent, req.securityInspection?.assessment.riskScore ?? 10]
    );

    if (req.securityInspection && !req.securityInspection.recorded) {
      await recordSecurityEvent({
        bankingModule: 'Authentication',
        requestMethod: req.method,
        endpoint: '/api/auth/login',
        requestType: 'LOGIN REQUEST RECEIVED',
        actorType: 'ANONYMOUS',
        actorId: null,
        sourceIp,
        assessment: req.securityInspection.assessment,
        overridePreventionAction: 'REJECTED',
        overrideExplanation: 'Login authentication rejected: unknown customer credentials.',
      });
    }

    res.status(401).json({ success: false, message: 'Invalid username/email or password.' });
    return;
  }

  const customer = customers[0];
  const lockedUntilMs = customer.locked_until
    ? new Date(
        /Z$|[+-]\d{2}:?\d{2}$/.test(String(customer.locked_until))
          ? String(customer.locked_until)
          : `${String(customer.locked_until).replace(' ', 'T')}Z`
      ).getTime()
    : 0;
  if (lockedUntilMs > Date.now()) {
    await db.execute(
      `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
       VALUES (?, ?, 'CUSTOMER', ?, ?, 'LOCKED', 45)`,
      [customer.id, identifier.slice(0, 120), sourceIp, userAgent]
    );
    res.status(423).json({
      success: false,
      message: 'Account temporarily locked due to repeated failed login attempts. Please try again later.',
    });
    return;
  }

  const passwordMatch = await bcrypt.compare(password, customer.password_hash);
  if (!passwordMatch) {
    const newAttempts = Number(customer.failed_login_attempts || 0) + 1;
    const shouldLock = newAttempts >= env.maxLoginAttempts;
    const lockUntil = shouldLock
      ? new Date(Date.now() + env.loginLockMinutes * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ')
      : null;

    await db.execute(
      'UPDATE customers SET failed_login_attempts = ?, locked_until = ? WHERE id = ?',
      [newAttempts, lockUntil, customer.id]
    );

    await db.execute(
      `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
       VALUES (?, ?, 'CUSTOMER', ?, ?, ?, ?)`,
      [customer.id, identifier.slice(0, 120), sourceIp, userAgent, shouldLock ? 'LOCKED' : 'FAILED_CREDENTIALS', shouldLock ? 65 : 25]
    );

    const eventRecord = req.securityInspection
      ? await recordSecurityEvent({
          bankingModule: 'Authentication',
          requestMethod: req.method,
          endpoint: '/api/auth/login',
          requestType: 'LOGIN REQUEST RECEIVED',
          actorType: 'CUSTOMER',
          actorId: String(customer.id),
          sourceIp,
          assessment: {
            ...req.securityInspection.assessment,
            riskScore: Math.max(req.securityInspection.assessment.riskScore, shouldLock ? 68 : 22),
            severity: shouldLock ? 'HIGH' : 'LOW',
          },
          overridePreventionAction: 'REJECTED',
          overrideExplanation: shouldLock
            ? `Account locked after ${newAttempts} consecutive failed login attempts.`
            : `Invalid password attempt (${newAttempts}/${env.maxLoginAttempts}).`,
        })
      : null;

    if (newAttempts >= 3 && eventRecord) {
      const alert = await createSecurityAlert({
        eventId: eventRecord.event_id,
        severity: shouldLock ? 'HIGH' : 'MEDIUM',
        bankingModule: 'Authentication',
        attackCategory: 'CREDENTIAL_BRUTE_FORCE',
        title: `Repeated failed login attempts for ${customer.username}`,
        description: `${newAttempts} failed login attempts detected from ${sourceIp}.`,
        actionTaken: shouldLock ? 'ACCOUNT_LOCKED' : 'MONITORED',
      });
      emitSecurityAlert(alert);
    }

    res.status(401).json({ success: false, message: 'Invalid username/email or password.' });
    return;
  }

  // Successful login: reset failed attempts, create session, record history & security event
  await db.execute(
    'UPDATE customers SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?',
    [customer.id]
  );

  const sessionId = uuidv4();
  const expirySql =
    db.getDriver() === 'mysql' ? 'DATE_ADD(NOW(), INTERVAL 4 HOUR)' : "datetime('now', '+4 hours')";
  await db.execute(
    `INSERT INTO session_records (session_id, subject_type, subject_id, ip_address, user_agent, is_revoked, expires_at)
     VALUES (?, 'CUSTOMER', ?, ?, ?, ?, ${expirySql})`,
    [sessionId, customer.id, sourceIp, userAgent, false]
  );

  await db.execute(
    `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
     VALUES (?, ?, 'CUSTOMER', ?, ?, 'SUCCESS', ?)`,
    [customer.id, customer.username, sourceIp, userAgent, req.securityInspection?.assessment.riskScore ?? 2]
  );

  const authUser = {
    id: customer.id,
    uid: customer.customer_uid,
    username: customer.username,
    fullName: customer.full_name,
    role: 'CUSTOMER' as const,
    sessionId,
  };

  const token = signAuthToken(authUser);
  setAuthCookie(res, CUSTOMER_COOKIE, token);
  const csrfToken = issueCsrfToken(res);

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Authentication',
      requestMethod: req.method,
      endpoint: '/api/auth/login',
      requestType: 'LOGIN REQUEST RECEIVED',
      actorType: 'CUSTOMER',
      actorId: String(customer.id),
      sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Input validation passed, SQL injection analysis passed, authentication verified via bcrypt, session issued.',
    });
  }

  res.json({
    success: true,
    token,
    csrfToken,
    user: {
      id: customer.id,
      uid: customer.customer_uid,
      username: customer.username,
      fullName: customer.full_name,
      email: customer.email,
      role: 'CUSTOMER',
    },
  });
}

export async function loginAdmin(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Invalid admin login input.',
    });
    return;
  }

  const { identifier, password } = parsed.data;
  const db = await getDb();
  const sourceIp = getClientIp(req);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 200);

  const admins = await db.query<{
    id: number;
    admin_uid: string;
    username: string;
    email: string;
    full_name: string;
    password_hash: string;
    role: 'SOC_ADMIN' | 'SECURITY_ANALYST';
    status: string;
  }>(
    `SELECT id, admin_uid, username, email, full_name, password_hash, role, status
     FROM admin_users
     WHERE (username = ? OR email = ?) AND status = 'ACTIVE'`,
    [identifier, identifier.toLowerCase()]
  );

  if (admins.length === 0) {
    await db.execute(
      `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
       VALUES (NULL, ?, 'ADMIN', ?, ?, 'FAILED_CREDENTIALS', 30)`,
      [identifier.slice(0, 120), sourceIp, userAgent]
    );
    res.status(401).json({ success: false, message: 'Invalid administrator credentials.' });
    return;
  }

  const admin = admins[0];
  const valid = await bcrypt.compare(password, admin.password_hash);
  if (!valid) {
    await db.execute(
      `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
       VALUES (NULL, ?, 'ADMIN', ?, ?, 'FAILED_CREDENTIALS', 35)`,
      [identifier.slice(0, 120), sourceIp, userAgent]
    );
    res.status(401).json({ success: false, message: 'Invalid administrator credentials.' });
    return;
  }

  const sessionId = uuidv4();
  const adminExpirySql =
    db.getDriver() === 'mysql' ? 'DATE_ADD(NOW(), INTERVAL 4 HOUR)' : "datetime('now', '+4 hours')";
  await db.execute(
    `INSERT INTO session_records (session_id, subject_type, subject_id, ip_address, user_agent, is_revoked, expires_at)
     VALUES (?, 'ADMIN', ?, ?, ?, ?, ${adminExpirySql})`,
    [sessionId, admin.id, sourceIp, userAgent, false]
  );

  await db.execute(
    `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
     VALUES (NULL, ?, 'ADMIN', ?, ?, 'SUCCESS', 2)`,
    [admin.username, sourceIp, userAgent]
  );

  const authUser = {
    id: admin.id,
    uid: admin.admin_uid,
    username: admin.username,
    fullName: admin.full_name,
    role: 'ADMIN' as const,
    adminRole: admin.role,
    sessionId,
  };

  const token = signAuthToken(authUser);
  setAuthCookie(res, ADMIN_COOKIE, token);
  issueCsrfToken(res);

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'SOC Administration',
      requestMethod: req.method,
      endpoint: '/api/auth/admin/login',
      requestType: 'ADMIN AUTHENTICATION',
      actorType: 'ADMIN',
      actorId: String(admin.id),
      sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'SOC Administrator authenticated via RBAC and bcrypt.',
    });
  }

  res.json({
    success: true,
    token,
    admin: {
      id: admin.id,
      uid: admin.admin_uid,
      username: admin.username,
      fullName: admin.full_name,
      email: admin.email,
      adminRole: admin.role,
      role: 'ADMIN',
    },
  });
}

export async function logoutCustomer(req: Request, res: Response): Promise<void> {
  if (req.authUser?.sessionId) {
    const db = await getDb();
    await db.execute('UPDATE session_records SET is_revoked = ? WHERE session_id = ?', [
      true,
      req.authUser.sessionId,
    ]);
  }
  clearAuthCookie(res, CUSTOMER_COOKIE);
  res.json({ success: true, message: 'Logged out successfully.' });
}

export async function logoutAdmin(req: Request, res: Response): Promise<void> {
  if (req.authUser?.sessionId) {
    const db = await getDb();
    await db.execute('UPDATE session_records SET is_revoked = ? WHERE session_id = ?', [
      true,
      req.authUser.sessionId,
    ]);
  }
  clearAuthCookie(res, ADMIN_COOKIE);
  res.json({ success: true, message: 'Admin logged out successfully.' });
}

export async function getCurrentCustomer(req: Request, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ success: false, message: 'Not authenticated.' });
    return;
  }
  const db = await getDb();
  const rows = await db.query<{
    id: number;
    customer_uid: string;
    full_name: string;
    email: string;
    username: string;
  }>('SELECT id, customer_uid, full_name, email, username FROM customers WHERE id = ?', [
    req.authUser.id,
  ]);
  if (rows.length === 0) {
    res.status(404).json({ success: false, message: 'Customer not found.' });
    return;
  }
  const c = rows[0];
  res.json({
    success: true,
    user: {
      id: c.id,
      uid: c.customer_uid,
      username: c.username,
      fullName: c.full_name,
      email: c.email,
      role: 'CUSTOMER',
    },
  });
}

export async function getCurrentAdmin(req: Request, res: Response): Promise<void> {
  if (!req.authUser) {
    res.status(401).json({ success: false, message: 'Admin not authenticated.' });
    return;
  }
  res.json({
    success: true,
    admin: req.authUser,
  });
}
