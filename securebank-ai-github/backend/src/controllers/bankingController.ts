import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../database/client.js';
import {
  createSecurityAlert,
  recordSecurityEvent,
} from '../security/preventionEngine.js';
import { emitBankingUpdate, emitSecurityAlert } from '../sockets/socketHub.js';
import { escapeCsvCell, maskAccountNumber, roundMoney } from '../utils/masking.js';

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  mobileNumber: z.string().trim().regex(/^[+0-9\-\s]{8,20}$/, 'Valid mobile number is required'),
  address: z.string().trim().max(255).optional().default(''),
});

const verifyAccountSchema = z.object({
  accountNumber: z.string().trim().regex(/^\d{8,20}$/, 'Account number must be 8-20 digits'),
});

const transferSchema = z.object({
  receiverAccountNumber: z.string().trim().regex(/^\d{8,20}$/, 'Valid receiver account number is required'),
  amount: z.number().positive('Transfer amount must be positive').max(250000, 'Exceeds maximum single transfer limit'),
  description: z.string().trim().min(2, 'Description is required').max(200),
  idempotencyKey: z.string().trim().min(6).max(80).optional(),
});

const beneficiarySchema = z.object({
  beneficiaryName: z.string().trim().min(2).max(120),
  accountNumber: z.string().trim().regex(/^\d{8,20}$/, 'Account number must be 8-20 digits'),
  nickname: z.string().trim().max(80).optional().default(''),
  bankName: z.string().trim().min(2).max(120).optional().default('SecureBank AI'),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'New passwords do not match',
    path: ['confirmPassword'],
  });

const depositSchema = z.object({
  amount: z.number().positive('Deposit amount must be positive').max(100000, 'Max single demo deposit is ₹1,00,000'),
  sourceLabel: z.string().trim().min(2).max(100).optional().default('Instant Demo Top-Up'),
});

const billPaySchema = z.object({
  billerCategory: z.enum(['ELECTRICITY', 'MOBILE_RECHARGE', 'BROADBAND', 'WATER', 'CREDIT_CARD']),
  billerName: z.string().trim().min(2, 'Biller name is required').max(120),
  consumerNumber: z.string().trim().min(4, 'Consumer/Account reference is required').max(40),
  amount: z.number().positive('Bill amount must be positive').max(100000, 'Max single bill payment is ₹1,00,000'),
});

export async function getDashboard(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();

  const accounts = await db.query<{
    id: number;
    account_number: string;
    account_type: string;
    balance: number;
    currency: string;
    daily_transfer_limit: number;
    status: string;
    is_demo_account: number | boolean;
    created_at: string;
  }>(
    `SELECT id, account_number, account_type, balance, currency, daily_transfer_limit, status, is_demo_account, created_at
     FROM bank_accounts WHERE customer_id = ? LIMIT 1`,
    [customerId]
  );

  if (accounts.length === 0) {
    res.status(404).json({ success: false, message: 'Bank account not found.' });
    return;
  }

  const acct = accounts[0];

  const totals = await db.query<{ direction: string; total: number; cnt: number }>(
    `SELECT direction, COALESCE(SUM(amount), 0) as total, COUNT(*) as cnt
     FROM transactions
     WHERE account_id = ? AND status = 'COMPLETED'
     GROUP BY direction`,
    [acct.id]
  );

  let totalCredit = 0;
  let totalDebit = 0;
  let totalTransactions = 0;
  for (const row of totals) {
    totalTransactions += Number(row.cnt || 0);
    if (row.direction === 'CREDIT') totalCredit = roundMoney(Number(row.total));
    if (row.direction === 'DEBIT') totalDebit = roundMoney(Number(row.total));
  }

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const dailyRows = await db.query<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) as total
     FROM transactions
     WHERE account_id = ? AND direction = 'DEBIT' AND status = 'COMPLETED' AND created_at >= ?`,
    [acct.id, `${todayPrefix} 00:00:00`]
  );
  const dailyDebited = roundMoney(Number(dailyRows[0]?.total || 0));

  const benCountRows = await db.query<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM beneficiaries WHERE customer_id = ?',
    [customerId]
  );
  const beneficiaryCount = Number(benCountRows[0]?.cnt || 0);

  const dateExpr = db.getDriver() === 'mysql' ? 'DATE(created_at)' : 'substr(created_at, 1, 10)';
  const cashflowRows = await db.query<{ day: string; credited: number; debited: number }>(
    `SELECT ${dateExpr} as day,
            COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END), 0) as credited,
            COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END), 0) as debited
     FROM transactions
     WHERE account_id = ? AND status = 'COMPLETED'
     GROUP BY ${dateExpr}
     ORDER BY day ASC
     LIMIT 7`,
    [acct.id]
  );

  const recentTransactions = await db.query<{
    id: number;
    transaction_ref: string;
    counterparty_account_number: string;
    counterparty_name: string;
    direction: string;
    transaction_type: string;
    amount: number;
    balance_after: number;
    description: string;
    status: string;
    created_at: string;
  }>(
    `SELECT id, transaction_ref, counterparty_account_number, counterparty_name, direction, transaction_type,
            amount, balance_after, description, status, created_at
     FROM transactions
     WHERE account_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 6`,
    [acct.id]
  );

  const customerRows = await db.query<{ full_name: string; email: string; mobile_number: string; username: string }>(
    'SELECT full_name, email, mobile_number, username FROM customers WHERE id = ?',
    [customerId]
  );

  res.json({
    success: true,
    dashboard: {
      customer: customerRows[0],
      account: {
        id: acct.id,
        accountNumber: acct.account_number,
        maskedAccountNumber: maskAccountNumber(acct.account_number),
        accountType: acct.account_type,
        balance: roundMoney(Number(acct.balance)),
        currency: acct.currency,
        dailyTransferLimit: roundMoney(Number(acct.daily_transfer_limit)),
        status: acct.status,
        isDemoAccount: Boolean(acct.is_demo_account),
        createdAt: acct.created_at,
      },
      totals: {
        totalCredit,
        totalDebit,
        totalTransactions,
        dailyDebited,
        beneficiaryCount,
      },
      cashflow: cashflowRows.map((c) => ({
        day: c.day,
        credited: roundMoney(Number(c.credited)),
        debited: roundMoney(Number(c.debited)),
      })),
      recentTransactions: recentTransactions.map((t) => ({
        ...t,
        amount: roundMoney(Number(t.amount)),
        balance_after: roundMoney(Number(t.balance_after)),
        masked_counterparty: maskAccountNumber(t.counterparty_account_number),
      })),
    },
  });
}

export async function getAccountDetails(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();

  const rows = await db.query<{
    customer_uid: string;
    full_name: string;
    email: string;
    mobile_number: string;
    username: string;
    address: string;
    customer_status: string;
    customer_created_at: string;
    account_number: string;
    account_type: string;
    balance: number;
    currency: string;
    daily_transfer_limit: number;
    account_status: string;
    is_demo_account: number | boolean;
    account_created_at: string;
  }>(
    `SELECT c.customer_uid, c.full_name, c.email, c.mobile_number, c.username, c.address,
            c.status as customer_status, c.created_at as customer_created_at,
            b.account_number, b.account_type, b.balance, b.currency, b.daily_transfer_limit,
            b.status as account_status, b.is_demo_account, b.created_at as account_created_at
     FROM customers c
     JOIN bank_accounts b ON b.customer_id = c.id
     WHERE c.id = ?
     LIMIT 1`,
    [customerId]
  );

  if (rows.length === 0) {
    res.status(404).json({ success: false, message: 'Account not found.' });
    return;
  }

  const r = rows[0];
  res.json({
    success: true,
    profile: {
      customerUid: r.customer_uid,
      fullName: r.full_name,
      email: r.email,
      mobileNumber: r.mobile_number,
      username: r.username,
      address: r.address || '',
      status: r.customer_status,
      createdAt: r.customer_created_at,
    },
    account: {
      accountNumber: r.account_number,
      maskedAccountNumber: maskAccountNumber(r.account_number),
      accountType: r.account_type,
      balance: roundMoney(Number(r.balance)),
      currency: r.currency,
      dailyTransferLimit: roundMoney(Number(r.daily_transfer_limit)),
      status: r.account_status,
      isDemoAccount: Boolean(r.is_demo_account),
      createdAt: r.account_created_at,
    },
  });
}

export async function updateAccountProfile(req: Request, res: Response): Promise<void> {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    return;
  }

  const customerId = req.authUser!.id;
  const { fullName, mobileNumber, address } = parsed.data;
  const db = await getDb();

  await db.execute(
    'UPDATE customers SET full_name = ?, mobile_number = ?, address = ? WHERE id = ?',
    [fullName, mobileNumber, address, customerId]
  );

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Account Management',
      requestMethod: req.method,
      endpoint: '/api/banking/account',
      requestType: 'PROFILE UPDATE REQUEST',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Customer ownership verified; parameterized profile update completed.',
    });
  }

  res.json({ success: true, message: 'Personal details updated securely.' });
}

/**
 * Ownership guard test / enforcement: rejects attempts to query another customer's account by ID.
 */
export async function getCustomerByIdGuarded(req: Request, res: Response): Promise<void> {
  const requestedId = Number(req.params.customerId);
  const authenticatedId = req.authUser!.id;

  if (!Number.isInteger(requestedId) || requestedId !== authenticatedId) {
    const eventRecord = req.securityInspection
      ? await recordSecurityEvent({
          bankingModule: 'Account Authorization',
          requestMethod: req.method,
          endpoint: req.originalUrl.split('?')[0],
          requestType: 'UNAUTHORIZED ACCOUNT ACCESS ATTEMPT',
          actorType: 'CUSTOMER',
          actorId: String(authenticatedId),
          sourceIp: req.securityInspection.sourceIp,
          assessment: {
            ...req.securityInspection.assessment,
            riskScore: 78,
            severity: 'HIGH',
            detectionResult: 'MALICIOUS',
            primaryCategory: 'AUTHORIZATION_BYPASS_ATTEMPT' as never,
            shouldBlock: true,
            shouldGenerateAlert: true,
          },
          overridePreventionAction: 'BLOCKED_PRE_EXECUTION',
          overrideExplanation: `Customer #${authenticatedId} attempted unauthorized access to customer #${req.params.customerId}.`,
        })
      : null;

    if (eventRecord) {
      const alert = await createSecurityAlert({
        eventId: eventRecord.event_id,
        severity: 'HIGH',
        bankingModule: 'Account Authorization',
        attackCategory: 'UNAUTHORIZED_ACCESS',
        title: 'Unauthorized cross-customer account access blocked',
        description: `Customer #${authenticatedId} attempted to read customer #${req.params.customerId}.`,
        actionTaken: 'BLOCKED_PRE_EXECUTION',
      });
      emitSecurityAlert(alert);
    }

    res.status(403).json({
      success: false,
      message: 'Access denied. You can only access your own bank account.',
    });
    return;
  }

  return getAccountDetails(req, res);
}

export async function verifyReceiverAccount(req: Request, res: Response): Promise<void> {
  const parsed = verifyAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid account number.' });
    return;
  }

  const db = await getDb();
  const rows = await db.query<{
    account_number: string;
    account_type: string;
    status: string;
    full_name: string;
    customer_id: number;
  }>(
    `SELECT b.account_number, b.account_type, b.status, c.full_name, b.customer_id
     FROM bank_accounts b
     JOIN customers c ON c.id = b.customer_id
     WHERE b.account_number = ?`,
    [parsed.data.accountNumber]
  );

  if (rows.length === 0) {
    res.status(404).json({ success: false, message: 'Receiver account number not found.' });
    return;
  }

  const target = rows[0];
  if (target.status !== 'ACTIVE') {
    res.status(400).json({ success: false, message: 'Receiver account is not active.' });
    return;
  }

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Account Verification',
      requestMethod: req.method,
      endpoint: '/api/banking/accounts/verify',
      requestType: 'BENEFICIARY ACCOUNT LOOKUP',
      actorType: 'CUSTOMER',
      actorId: String(req.authUser!.id),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Receiver account lookup completed via parameterized query.',
    });
  }

  res.json({
    success: true,
    verifiedAccount: {
      accountNumber: target.account_number,
      maskedAccountNumber: maskAccountNumber(target.account_number),
      accountHolderName: target.full_name,
      accountType: target.account_type,
      isSelf: target.customer_id === req.authUser!.id,
    },
  });
}

export async function transferMoney(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const headerIdemKey = req.headers['x-idempotency-key'];
  const parsed = transferSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid transfer request.' });
    return;
  }

  const { receiverAccountNumber, amount: rawAmount, description } = parsed.data;
  const amount = roundMoney(rawAmount);
  const idempotencyKey =
    (typeof headerIdemKey === 'string' && headerIdemKey.trim()) ||
    parsed.data.idempotencyKey ||
    '';

  const db = await getDb();

  // Idempotency protection: prevent duplicate submissions
  if (idempotencyKey) {
    const existingIdem = await db.query<{ response_status: number; response_body: string }>(
      `SELECT response_status, response_body FROM idempotency_records
       WHERE customer_id = ? AND idempotency_key = ? AND endpoint = '/api/banking/transfer'`,
      [customerId, idempotencyKey]
    );
    if (existingIdem.length > 0) {
      const cached = JSON.parse(existingIdem[0].response_body);
      res.status(existingIdem[0].response_status).json({
        ...cached,
        idempotentReplay: true,
      });
      return;
    }
  }

  if (amount <= 0) {
    res.status(400).json({ success: false, message: 'Transfer amount must be greater than zero.' });
    return;
  }

  const transferOutcome = await db.transaction(async (tx) => {
    const senderAccounts = await tx.query<{
      id: number;
      account_number: string;
      balance: number;
      daily_transfer_limit: number;
      status: string;
      full_name: string;
    }>(
      `SELECT b.id, b.account_number, b.balance, b.daily_transfer_limit, b.status, c.full_name
       FROM bank_accounts b
       JOIN customers c ON c.id = b.customer_id
       WHERE b.customer_id = ? FOR UPDATE`,
      [customerId]
    );

    if (senderAccounts.length === 0) {
      return { status: 404, body: { success: false, message: 'Sender account not found.' } };
    }
    const sender = senderAccounts[0];

    if (sender.status !== 'ACTIVE') {
      return { status: 403, body: { success: false, message: 'Sender account is not active.' } };
    }

    if (sender.account_number === receiverAccountNumber) {
      return { status: 400, body: { success: false, message: 'Self-transfers to the same account are not permitted.' } };
    }

    const receiverAccounts = await tx.query<{
      id: number;
      customer_id: number;
      account_number: string;
      balance: number;
      status: string;
      full_name: string;
    }>(
      `SELECT b.id, b.customer_id, b.account_number, b.balance, b.status, c.full_name
       FROM bank_accounts b
       JOIN customers c ON c.id = b.customer_id
       WHERE b.account_number = ? FOR UPDATE`,
      [receiverAccountNumber]
    );

    if (receiverAccounts.length === 0) {
      return { status: 404, body: { success: false, message: 'Receiver account number does not exist.' } };
    }
    const receiver = receiverAccounts[0];

    if (receiver.status !== 'ACTIVE') {
      return { status: 400, body: { success: false, message: 'Receiver account is not active.' } };
    }

    const senderBal = roundMoney(Number(sender.balance));
    const dailyLimit = roundMoney(Number(sender.daily_transfer_limit));

    if (amount > dailyLimit) {
      return {
        status: 400,
        body: { success: false, message: `Amount exceeds single transfer limit of ₹${dailyLimit.toLocaleString('en-IN')}.` },
      };
    }

    if (senderBal < amount) {
      return { status: 400, body: { success: false, message: 'Insufficient available balance for this transfer.' } };
    }

    const newSenderBal = roundMoney(senderBal - amount);
    const newReceiverBal = roundMoney(Number(receiver.balance) + amount);

    await tx.execute('UPDATE bank_accounts SET balance = ? WHERE id = ?', [newSenderBal, sender.id]);
    await tx.execute('UPDATE bank_accounts SET balance = ? WHERE id = ?', [newReceiverBal, receiver.id]);

    const baseRef = uuidv4().slice(0, 8).toUpperCase();
    const debitRef = `TXN-${baseRef}-DR`;
    const creditRef = `TXN-${baseRef}-CR`;

    await tx.execute(
      `INSERT INTO transactions
       (transaction_ref, account_id, counterparty_account_number, counterparty_name, direction, transaction_type, amount, balance_after, description, status)
       VALUES (?, ?, ?, ?, 'DEBIT', 'TRANSFER', ?, ?, ?, 'COMPLETED')`,
      [debitRef, sender.id, receiver.account_number, receiver.full_name, amount, newSenderBal, description]
    );

    await tx.execute(
      `INSERT INTO transactions
       (transaction_ref, account_id, counterparty_account_number, counterparty_name, direction, transaction_type, amount, balance_after, description, status)
       VALUES (?, ?, ?, ?, 'CREDIT', 'TRANSFER', ?, ?, ?, 'COMPLETED')`,
      [creditRef, receiver.id, sender.account_number, sender.full_name, amount, newReceiverBal, description]
    );

    const successBody = {
      success: true,
      message: `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} transferred securely to ${receiver.full_name}.`,
      transfer: {
        transactionRef: debitRef,
        amount,
        newBalance: newSenderBal,
        receiverName: receiver.full_name,
        receiverAccountNumber: receiver.account_number,
        maskedReceiverAccount: maskAccountNumber(receiver.account_number),
        description,
        timestamp: new Date().toISOString(),
      },
      receiverCustomerId: receiver.customer_id,
    };

    if (idempotencyKey) {
      await tx.execute(
        `INSERT INTO idempotency_records (idempotency_key, customer_id, endpoint, response_status, response_body)
         VALUES (?, ?, '/api/banking/transfer', 200, ?)`,
        [idempotencyKey, customerId, JSON.stringify(successBody)]
      );
    }

    return { status: 200, body: successBody };
  });

  if (req.securityInspection && !req.securityInspection.recorded) {
    const succeeded = transferOutcome.status === 200;
    await recordSecurityEvent({
      bankingModule: 'Money Transfer',
      requestMethod: req.method,
      endpoint: '/api/banking/transfer',
      requestType: 'TRANSACTION REQUEST RECEIVED',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overridePreventionAction: succeeded ? req.securityInspection.assessment.preventionAction : 'REJECTED',
      overrideExplanation: succeeded
        ? 'Input validation completed, SQL injection analysis passed, authorization verified, atomic parameterized DB transaction committed.'
        : `Transfer rejected safely: ${(transferOutcome.body as { message?: string }).message || 'validation failure'}`,
    });
  }

  if (transferOutcome.status === 200) {
    const body = transferOutcome.body as { receiverCustomerId?: number };
    emitBankingUpdate(customerId, { reason: 'TRANSFER_SENT' });
    if (body.receiverCustomerId) {
      emitBankingUpdate(body.receiverCustomerId, { reason: 'TRANSFER_RECEIVED' });
    }
  }

  res.status(transferOutcome.status).json(transferOutcome.body);
}

export async function listBeneficiaries(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();
  const rows = await db.query<{
    id: number;
    beneficiary_name: string;
    account_number: string;
    nickname: string;
    bank_name: string;
    is_verified: number | boolean;
    created_at: string;
  }>(
    `SELECT id, beneficiary_name, account_number, nickname, bank_name, is_verified, created_at
     FROM beneficiaries WHERE customer_id = ? ORDER BY created_at DESC`,
    [customerId]
  );

  res.json({
    success: true,
    beneficiaries: rows.map((b) => ({
      ...b,
      is_verified: Boolean(b.is_verified),
      masked_account_number: maskAccountNumber(b.account_number),
    })),
  });
}

export async function addBeneficiary(req: Request, res: Response): Promise<void> {
  const parsed = beneficiarySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid beneficiary details.' });
    return;
  }

  const customerId = req.authUser!.id;
  const { beneficiaryName, accountNumber, nickname, bankName } = parsed.data;
  const db = await getDb();

  // Check not adding own account
  const ownAcct = await db.query<{ account_number: string }>(
    'SELECT account_number FROM bank_accounts WHERE customer_id = ?',
    [customerId]
  );
  if (ownAcct[0]?.account_number === accountNumber) {
    res.status(400).json({ success: false, message: 'Cannot add your own account as a beneficiary.' });
    return;
  }

  const dup = await db.query<{ id: number }>(
    'SELECT id FROM beneficiaries WHERE customer_id = ? AND account_number = ?',
    [customerId, accountNumber]
  );
  if (dup.length > 0) {
    res.status(409).json({ success: false, message: 'This account is already in your beneficiary list.' });
    return;
  }

  // Verify if account exists inside SecureBank AI
  const matchedAcct = await db.query<{ id: number; status: string }>(
    `SELECT id, status FROM bank_accounts WHERE account_number = ? AND status = 'ACTIVE'`,
    [accountNumber]
  );
  const isVerified = matchedAcct.length > 0;

  const insertRes = await db.execute(
    `INSERT INTO beneficiaries (customer_id, beneficiary_name, account_number, nickname, bank_name, is_verified)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [customerId, beneficiaryName, accountNumber, nickname, bankName, isVerified]
  );

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Beneficiary Management',
      requestMethod: req.method,
      endpoint: '/api/banking/beneficiaries',
      requestType: 'BENEFICIARY REQUEST',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Beneficiary input validated, ownership scoped, parameterized INSERT completed.',
    });
  }

  res.status(201).json({
    success: true,
    message: isVerified
      ? 'Beneficiary added and account verified.'
      : 'Beneficiary added (external/unverified account).',
    beneficiaryId: insertRes.insertId,
    isVerified,
  });
}

export async function updateBeneficiary(req: Request, res: Response): Promise<void> {
  const beneficiaryId = Number(req.params.id);
  if (!Number.isInteger(beneficiaryId)) {
    res.status(400).json({ success: false, message: 'Invalid beneficiary ID.' });
    return;
  }

  const parsed = beneficiarySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid beneficiary details.' });
    return;
  }

  const customerId = req.authUser!.id;
  const { beneficiaryName, accountNumber, nickname, bankName } = parsed.data;
  const db = await getDb();

  const matchedAcct = await db.query<{ id: number }>(
    `SELECT id FROM bank_accounts WHERE account_number = ? AND status = 'ACTIVE'`,
    [accountNumber]
  );
  const isVerified = matchedAcct.length > 0;

  const upd = await db.execute(
    `UPDATE beneficiaries
     SET beneficiary_name = ?, account_number = ?, nickname = ?, bank_name = ?, is_verified = ?
     WHERE id = ? AND customer_id = ?`,
    [beneficiaryName, accountNumber, nickname, bankName, isVerified, beneficiaryId, customerId]
  );

  if (upd.affectedRows === 0) {
    res.status(404).json({ success: false, message: 'Beneficiary not found.' });
    return;
  }

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Beneficiary Management',
      requestMethod: req.method,
      endpoint: req.originalUrl.split('?')[0],
      requestType: 'BENEFICIARY UPDATE REQUEST',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Beneficiary ownership checked; parameterized update applied.',
    });
  }

  res.json({ success: true, message: 'Beneficiary updated.' });
}

export async function deleteBeneficiary(req: Request, res: Response): Promise<void> {
  const beneficiaryId = Number(req.params.id);
  if (!Number.isInteger(beneficiaryId)) {
    res.status(400).json({ success: false, message: 'Invalid beneficiary ID.' });
    return;
  }

  const customerId = req.authUser!.id;
  const db = await getDb();
  const del = await db.execute('DELETE FROM beneficiaries WHERE id = ? AND customer_id = ?', [
    beneficiaryId,
    customerId,
  ]);

  if (del.affectedRows === 0) {
    res.status(404).json({ success: false, message: 'Beneficiary not found.' });
    return;
  }

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Beneficiary Management',
      requestMethod: req.method,
      endpoint: req.originalUrl.split('?')[0],
      requestType: 'BENEFICIARY DELETE REQUEST',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Beneficiary deleted after customer ownership verification.',
    });
  }

  res.json({ success: true, message: 'Beneficiary removed.' });
}

export async function getTransactionHistory(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();

  const acctRows = await db.query<{ id: number }>('SELECT id FROM bank_accounts WHERE customer_id = ? LIMIT 1', [
    customerId,
  ]);
  if (acctRows.length === 0) {
    res.status(404).json({ success: false, message: 'Bank account not found.' });
    return;
  }
  const accountId = acctRows[0].id;

  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const direction = typeof req.query.direction === 'string' ? req.query.direction.trim().toUpperCase() : '';
  const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate.trim() : '';
  const toDate = typeof req.query.toDate === 'string' ? req.query.toDate.trim() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10)));
  const offset = (page - 1) * limit;

  const like = `%${search}%`;
  const dirFilter = direction === 'DEBIT' || direction === 'CREDIT' ? direction : '';
  const fromFilter = fromDate ? `${fromDate} 00:00:00` : '';
  const toFilter = toDate ? `${toDate} 23:59:59` : '';

  const filterParams: Array<string | number> = [
    accountId,
    search,
    like,
    like,
    like,
    dirFilter,
    dirFilter,
    fromFilter,
    fromFilter,
    toFilter,
    toFilter,
  ];

  const countRows = await db.query<{ total: number }>(
    `SELECT COUNT(*) as total
     FROM transactions
     WHERE account_id = ?
       AND (? = '' OR transaction_ref LIKE ? OR counterparty_name LIKE ? OR description LIKE ?)
       AND (? = '' OR direction = ?)
       AND (? = '' OR created_at >= ?)
       AND (? = '' OR created_at <= ?)`,
    filterParams
  );
  const total = Number(countRows[0]?.total || 0);

  const items = await db.query<{
    id: number;
    transaction_ref: string;
    counterparty_account_number: string;
    counterparty_name: string;
    direction: string;
    transaction_type: string;
    amount: number;
    balance_after: number;
    description: string;
    status: string;
    created_at: string;
  }>(
    `SELECT id, transaction_ref, counterparty_account_number, counterparty_name, direction, transaction_type,
            amount, balance_after, description, status, created_at
     FROM transactions
     WHERE account_id = ?
       AND (? = '' OR transaction_ref LIKE ? OR counterparty_name LIKE ? OR description LIKE ?)
       AND (? = '' OR direction = ?)
       AND (? = '' OR created_at >= ?)
       AND (? = '' OR created_at <= ?)
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...filterParams, limit, offset]
  );

  res.json({
    success: true,
    transactions: items.map((t) => ({
      ...t,
      amount: roundMoney(Number(t.amount)),
      balance_after: roundMoney(Number(t.balance_after)),
      masked_counterparty: maskAccountNumber(t.counterparty_account_number),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
}

export async function exportTransactionStatementCsv(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();

  const acctRows = await db.query<{ id: number; account_number: string }>(
    'SELECT id, account_number FROM bank_accounts WHERE customer_id = ? LIMIT 1',
    [customerId]
  );
  if (acctRows.length === 0) {
    res.status(404).json({ success: false, message: 'Account not found.' });
    return;
  }

  const rows = await db.query<{
    transaction_ref: string;
    created_at: string;
    transaction_type: string;
    counterparty_name: string;
    counterparty_account_number: string;
    direction: string;
    amount: number;
    balance_after: number;
    description: string;
    status: string;
  }>(
    `SELECT transaction_ref, created_at, transaction_type, counterparty_name, counterparty_account_number,
            direction, amount, balance_after, description, status
     FROM transactions WHERE account_id = ? ORDER BY created_at DESC, id DESC`,
    [acctRows[0].id]
  );

  const header = [
    'Transaction Ref',
    'Date & Time',
    'Type',
    'Counterparty',
    'Counterparty Account',
    'Direction',
    'Amount (INR)',
    'Balance After (INR)',
    'Description',
    'Status',
  ].join(',');

  const lines = rows.map((r) =>
    [
      escapeCsvCell(r.transaction_ref),
      escapeCsvCell(r.created_at),
      escapeCsvCell(r.transaction_type),
      escapeCsvCell(r.counterparty_name),
      escapeCsvCell(maskAccountNumber(r.counterparty_account_number)),
      escapeCsvCell(r.direction),
      escapeCsvCell(roundMoney(Number(r.amount)).toFixed(2)),
      escapeCsvCell(roundMoney(Number(r.balance_after)).toFixed(2)),
      escapeCsvCell(r.description),
      escapeCsvCell(r.status),
    ].join(',')
  );

  const csv = [header, ...lines].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="securebank-statement-${acctRows[0].account_number.slice(-4)}.csv"`);
  res.send(csv);
}

export async function changeCustomerPassword(req: Request, res: Response): Promise<void> {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid password input.' });
    return;
  }

  const customerId = req.authUser!.id;
  const db = await getDb();
  const rows = await db.query<{ password_hash: string }>('SELECT password_hash FROM customers WHERE id = ?', [
    customerId,
  ]);

  if (rows.length === 0) {
    res.status(404).json({ success: false, message: 'Customer not found.' });
    return;
  }

  const valid = await bcrypt.compare(parsed.data.currentPassword, rows[0].password_hash);
  if (!valid) {
    res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    return;
  }

  const newHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await db.execute('UPDATE customers SET password_hash = ? WHERE id = ?', [newHash, customerId]);

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Customer Security Settings',
      requestMethod: req.method,
      endpoint: '/api/banking/security/change-password',
      requestType: 'PASSWORD CHANGE REQUEST',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Current password verified and new bcrypt hash persisted securely.',
    });
  }

  res.json({ success: true, message: 'Password updated successfully.' });
}

export async function getCustomerSecurityActivity(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();

  const loginHistory = await db.query<{
    id: number;
    attempted_identifier: string;
    ip_address: string;
    outcome: string;
    risk_score: number;
    created_at: string;
  }>(
    `SELECT id, attempted_identifier, ip_address, outcome, risk_score, created_at
     FROM login_history
     WHERE customer_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 15`,
    [customerId]
  );

  const recentSecurityEvents = await db.query<{
    event_id: string;
    banking_module: string;
    request_type: string;
    risk_score: number;
    severity: string;
    prevention_action: string;
    created_at: string;
  }>(
    `SELECT event_id, banking_module, request_type, risk_score, severity, prevention_action, created_at
     FROM security_events
     WHERE actor_type = 'CUSTOMER' AND actor_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 15`,
    [String(customerId)]
  );

  res.json({
    success: true,
    loginHistory,
    recentSecurityEvents,
  });
}

export async function depositDemoFunds(req: Request, res: Response): Promise<void> {
  const parsed = depositSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid deposit input.' });
    return;
  }

  const customerId = req.authUser!.id;
  const amount = roundMoney(parsed.data.amount);
  const { sourceLabel } = parsed.data;
  const db = await getDb();

  const outcome = await db.transaction(async (tx) => {
    const accounts = await tx.query<{ id: number; balance: number; status: string }>(
      'SELECT id, balance, status FROM bank_accounts WHERE customer_id = ? FOR UPDATE',
      [customerId]
    );
    if (accounts.length === 0) {
      return { status: 404, body: { success: false, message: 'Account not found.' } };
    }
    const acct = accounts[0];
    if (acct.status !== 'ACTIVE') {
      return { status: 403, body: { success: false, message: 'Account is not active.' } };
    }

    const newBalance = roundMoney(Number(acct.balance) + amount);
    await tx.execute('UPDATE bank_accounts SET balance = ? WHERE id = ?', [newBalance, acct.id]);

    const txRef = `DEP-${uuidv4().slice(0, 8).toUpperCase()}`;
    await tx.execute(
      `INSERT INTO transactions
       (transaction_ref, account_id, counterparty_account_number, counterparty_name, direction, transaction_type, amount, balance_after, description, status)
       VALUES (?, ?, '0000000000', ?, 'CREDIT', 'SELF_DEPOSIT', ?, ?, ?, 'COMPLETED')`,
      [txRef, acct.id, sourceLabel, amount, newBalance, `Simulated deposit (${sourceLabel})`]
    );

    return {
      status: 200,
      body: {
        success: true,
        message: `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} added to your demo balance.`,
        transactionRef: txRef,
        newBalance,
      },
    };
  });

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Demo Deposit',
      requestMethod: req.method,
      endpoint: '/api/banking/deposit',
      requestType: 'DEPOSIT REQUEST RECEIVED',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Deposit amount validated, SQLi inspection passed, atomic balance credit committed.',
    });
  }

  if (outcome.status === 200) {
    emitBankingUpdate(customerId, { reason: 'DEPOSIT_COMPLETED' });
  }

  res.status(outcome.status).json(outcome.body);
}

export async function payUtilityBill(req: Request, res: Response): Promise<void> {
  const parsed = billPaySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid bill payment request.' });
    return;
  }

  const customerId = req.authUser!.id;
  const amount = roundMoney(parsed.data.amount);
  const { billerCategory, billerName, consumerNumber } = parsed.data;
  const db = await getDb();

  const outcome = await db.transaction(async (tx) => {
    const accounts = await tx.query<{ id: number; balance: number; status: string }>(
      'SELECT id, balance, status FROM bank_accounts WHERE customer_id = ? FOR UPDATE',
      [customerId]
    );
    if (accounts.length === 0) {
      return { status: 404, body: { success: false, message: 'Account not found.' } };
    }
    const acct = accounts[0];
    if (acct.status !== 'ACTIVE') {
      return { status: 403, body: { success: false, message: 'Account is not active.' } };
    }
    const currentBal = roundMoney(Number(acct.balance));
    if (currentBal < amount) {
      return { status: 400, body: { success: false, message: 'Insufficient balance to pay this bill.' } };
    }

    const newBalance = roundMoney(currentBal - amount);
    await tx.execute('UPDATE bank_accounts SET balance = ? WHERE id = ?', [newBalance, acct.id]);

    const txRef = `BIL-${uuidv4().slice(0, 8).toUpperCase()}`;
    await tx.execute(
      `INSERT INTO transactions
       (transaction_ref, account_id, counterparty_account_number, counterparty_name, direction, transaction_type, amount, balance_after, description, status)
       VALUES (?, ?, ?, ?, 'DEBIT', 'BILL_PAYMENT', ?, ?, ?, 'COMPLETED')`,
      [
        txRef,
        acct.id,
        consumerNumber.slice(0, 20),
        billerName,
        amount,
        newBalance,
        `${billerCategory.replace('_', ' ')} Bill (${consumerNumber})`,
      ]
    );

    return {
      status: 200,
      body: {
        success: true,
        message: `Paid ₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} to ${billerName}.`,
        transactionRef: txRef,
        newBalance,
      },
    };
  });

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Bill Payments',
      requestMethod: req.method,
      endpoint: '/api/banking/bills/pay',
      requestType: 'BILL PAYMENT REQUEST',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overridePreventionAction: outcome.status === 200 ? req.securityInspection.assessment.preventionAction : 'REJECTED',
      overrideExplanation:
        outcome.status === 200
          ? 'Bill payment validated, SQLi inspection passed, atomic debit committed.'
          : `Bill payment rejected: ${(outcome.body as { message?: string }).message}`,
    });
  }

  if (outcome.status === 200) {
    emitBankingUpdate(customerId, { reason: 'BILL_PAID' });
  }

  res.status(outcome.status).json(outcome.body);
}

const cardControlsSchema = z.object({
  status: z.enum(['ACTIVE', 'FROZEN']).optional(),
  dailyLimit: z.number().min(5000).max(250000).optional(),
  onlineEnabled: z.boolean().optional(),
  internationalEnabled: z.boolean().optional(),
  contactlessEnabled: z.boolean().optional(),
});

const cardPinSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, 'Card PIN must be exactly 4 digits'),
});

const createFdSchema = z.object({
  principalAmount: z.number().min(5000, 'Minimum FD amount is ₹5,000').max(1000000),
  tenureMonths: z.number().int().min(3).max(60),
});

function fdRateForTenure(months: number): number {
  if (months >= 24) return 7.5;
  if (months >= 12) return 7.25;
  if (months >= 6) return 6.75;
  return 6.25;
}

export async function getCards(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();
  const rows = await db.query<{
    id: number;
    card_number_masked: string;
    card_last4: string;
    card_holder_name: string;
    expiry_month: string;
    expiry_year: string;
    card_network: string;
    status: string;
    daily_limit: number;
    online_enabled: number | boolean;
    international_enabled: number | boolean;
    contactless_enabled: number | boolean;
    pin_hash: string | null;
    created_at: string;
  }>(
    `SELECT id, card_number_masked, card_last4, card_holder_name, expiry_month, expiry_year,
            card_network, status, daily_limit, online_enabled, international_enabled,
            contactless_enabled, pin_hash, created_at
     FROM debit_cards WHERE customer_id = ? ORDER BY id ASC`,
    [customerId]
  );

  res.json({
    success: true,
    cards: rows.map((c) => ({
      id: c.id,
      cardNumberMasked: c.card_number_masked,
      cardLast4: c.card_last4,
      cardHolderName: c.card_holder_name,
      expiry: `${c.expiry_month}/${c.expiry_year.slice(-2)}`,
      cardNetwork: c.card_network,
      status: c.status,
      dailyLimit: roundMoney(Number(c.daily_limit)),
      onlineEnabled: Boolean(c.online_enabled),
      internationalEnabled: Boolean(c.international_enabled),
      contactlessEnabled: Boolean(c.contactless_enabled),
      pinSet: Boolean(c.pin_hash),
      createdAt: c.created_at,
    })),
  });
}

export async function updateCardControls(req: Request, res: Response): Promise<void> {
  const cardId = Number(req.params.cardId);
  if (!Number.isInteger(cardId)) {
    res.status(400).json({ success: false, message: 'Invalid card ID.' });
    return;
  }

  const parsed = cardControlsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid card settings.' });
    return;
  }

  const customerId = req.authUser!.id;
  const db = await getDb();
  const existing = await db.query<{
    id: number;
    status: string;
    daily_limit: number;
    online_enabled: number | boolean;
    international_enabled: number | boolean;
    contactless_enabled: number | boolean;
  }>('SELECT * FROM debit_cards WHERE id = ? AND customer_id = ?', [cardId, customerId]);

  if (existing.length === 0) {
    res.status(404).json({ success: false, message: 'Debit card not found.' });
    return;
  }

  const cur = existing[0];
  const nextStatus = parsed.data.status ?? cur.status;
  const nextLimit = parsed.data.dailyLimit ?? Number(cur.daily_limit);
  const nextOnline = parsed.data.onlineEnabled ?? Boolean(cur.online_enabled);
  const nextIntl = parsed.data.internationalEnabled ?? Boolean(cur.international_enabled);
  const nextNfc = parsed.data.contactlessEnabled ?? Boolean(cur.contactless_enabled);

  await db.execute(
    `UPDATE debit_cards
     SET status = ?, daily_limit = ?, online_enabled = ?, international_enabled = ?, contactless_enabled = ?
     WHERE id = ? AND customer_id = ?`,
    [nextStatus, nextLimit, nextOnline, nextIntl, nextNfc, cardId, customerId]
  );

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Debit Card Controls',
      requestMethod: req.method,
      endpoint: req.originalUrl.split('?')[0],
      requestType: 'CARD CONTROL UPDATE',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: `Card #${cardId} controls updated (${nextStatus}, limit ₹${nextLimit}).`,
    });
  }

  res.json({ success: true, message: 'Debit card controls updated.' });
}

export async function setCardPin(req: Request, res: Response): Promise<void> {
  const cardId = Number(req.params.cardId);
  if (!Number.isInteger(cardId)) {
    res.status(400).json({ success: false, message: 'Invalid card ID.' });
    return;
  }

  const parsed = cardPinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid PIN format.' });
    return;
  }

  const customerId = req.authUser!.id;
  const db = await getDb();
  const pinHash = await bcrypt.hash(parsed.data.pin, 10);

  const upd = await db.execute(
    'UPDATE debit_cards SET pin_hash = ? WHERE id = ? AND customer_id = ?',
    [pinHash, cardId, customerId]
  );

  if (upd.affectedRows === 0) {
    res.status(404).json({ success: false, message: 'Debit card not found.' });
    return;
  }

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Debit Card Security',
      requestMethod: req.method,
      endpoint: req.originalUrl.split('?')[0],
      requestType: 'CARD PIN CHANGE',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: '4-digit card PIN hashed with bcrypt and stored after SQLi inspection.',
    });
  }

  res.json({ success: true, message: 'Debit card PIN updated securely.' });
}

export async function getFixedDeposits(req: Request, res: Response): Promise<void> {
  const customerId = req.authUser!.id;
  const db = await getDb();
  const rows = await db.query<{
    id: number;
    fd_ref: string;
    principal_amount: number;
    interest_rate: number;
    tenure_months: number;
    maturity_amount: number;
    status: string;
    maturity_date: string;
    created_at: string;
  }>(
    `SELECT id, fd_ref, principal_amount, interest_rate, tenure_months, maturity_amount, status, maturity_date, created_at
     FROM fixed_deposits WHERE customer_id = ? ORDER BY id DESC`,
    [customerId]
  );

  res.json({
    success: true,
    deposits: rows.map((d) => ({
      ...d,
      principal_amount: roundMoney(Number(d.principal_amount)),
      interest_rate: Number(d.interest_rate),
      maturity_amount: roundMoney(Number(d.maturity_amount)),
    })),
  });
}

export async function createFixedDeposit(req: Request, res: Response): Promise<void> {
  const parsed = createFdSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid FD request.' });
    return;
  }

  const customerId = req.authUser!.id;
  const principal = roundMoney(parsed.data.principalAmount);
  const tenureMonths = parsed.data.tenureMonths;
  const rate = fdRateForTenure(tenureMonths);
  const maturityAmount = roundMoney(principal + principal * (rate / 100) * (tenureMonths / 12));
  const maturityDate = new Date(Date.now() + tenureMonths * 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  const db = await getDb();
  const outcome = await db.transaction(async (tx) => {
    const accounts = await tx.query<{ id: number; balance: number; status: string }>(
      'SELECT id, balance, status FROM bank_accounts WHERE customer_id = ? FOR UPDATE',
      [customerId]
    );
    if (accounts.length === 0) {
      return { status: 404, body: { success: false, message: 'Bank account not found.' } };
    }
    const acct = accounts[0];
    const currentBal = roundMoney(Number(acct.balance));
    if (currentBal < principal) {
      return { status: 400, body: { success: false, message: 'Insufficient savings balance to open Fixed Deposit.' } };
    }

    const newBalance = roundMoney(currentBal - principal);
    await tx.execute('UPDATE bank_accounts SET balance = ? WHERE id = ?', [newBalance, acct.id]);

    const fdRef = `FD-${uuidv4().slice(0, 8).toUpperCase()}`;
    await tx.execute(
      `INSERT INTO fixed_deposits
       (fd_ref, customer_id, account_id, principal_amount, interest_rate, tenure_months, maturity_amount, status, maturity_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      [fdRef, customerId, acct.id, principal, rate, tenureMonths, maturityAmount, maturityDate]
    );

    const txRef = `FDB-${uuidv4().slice(0, 8).toUpperCase()}`;
    await tx.execute(
      `INSERT INTO transactions
       (transaction_ref, account_id, counterparty_account_number, counterparty_name, direction, transaction_type, amount, balance_after, description, status)
       VALUES (?, ?, ?, 'SecureBank Fixed Deposit', 'DEBIT', 'FD_BOOKING', ?, ?, ?, 'COMPLETED')`,
      [txRef, acct.id, fdRef, principal, newBalance, `Booked ${tenureMonths}M FD @ ${rate}% p.a.`]
    );

    return {
      status: 201,
      body: {
        success: true,
        message: `Fixed Deposit ${fdRef} opened for ₹${principal.toLocaleString('en-IN')} @ ${rate}% p.a.`,
        fdRef,
        newBalance,
      },
    };
  });

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Fixed Deposits',
      requestMethod: req.method,
      endpoint: '/api/banking/deposits',
      requestType: 'FIXED DEPOSIT BOOKING',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overridePreventionAction: outcome.status === 201 ? req.securityInspection.assessment.preventionAction : 'REJECTED',
      overrideExplanation:
        outcome.status === 201
          ? 'FD booking validated and committed atomically.'
          : `FD booking rejected: ${(outcome.body as { message?: string }).message}`,
    });
  }

  if (outcome.status === 201) {
    emitBankingUpdate(customerId, { reason: 'FD_CREATED' });
  }

  res.status(outcome.status).json(outcome.body);
}

export async function closeFixedDeposit(req: Request, res: Response): Promise<void> {
  const fdId = Number(req.params.fdId);
  if (!Number.isInteger(fdId)) {
    res.status(400).json({ success: false, message: 'Invalid FD ID.' });
    return;
  }

  const customerId = req.authUser!.id;
  const db = await getDb();

  const outcome = await db.transaction(async (tx) => {
    const fds = await tx.query<{
      id: number;
      fd_ref: string;
      account_id: number;
      principal_amount: number;
      status: string;
    }>('SELECT id, fd_ref, account_id, principal_amount, status FROM fixed_deposits WHERE id = ? AND customer_id = ?', [
      fdId,
      customerId,
    ]);

    if (fds.length === 0) {
      return { status: 404, body: { success: false, message: 'Fixed Deposit not found.' } };
    }
    const fd = fds[0];
    if (fd.status !== 'ACTIVE') {
      return { status: 400, body: { success: false, message: 'Fixed Deposit is already closed.' } };
    }

    const accts = await tx.query<{ balance: number }>('SELECT balance FROM bank_accounts WHERE id = ? FOR UPDATE', [
      fd.account_id,
    ]);
    const creditAmount = roundMoney(Number(fd.principal_amount));
    const newBalance = roundMoney(Number(accts[0].balance) + creditAmount);

    await tx.execute("UPDATE fixed_deposits SET status = 'CLOSED' WHERE id = ?", [fd.id]);
    await tx.execute('UPDATE bank_accounts SET balance = ? WHERE id = ?', [newBalance, fd.account_id]);

    const txRef = `FDR-${uuidv4().slice(0, 8).toUpperCase()}`;
    await tx.execute(
      `INSERT INTO transactions
       (transaction_ref, account_id, counterparty_account_number, counterparty_name, direction, transaction_type, amount, balance_after, description, status)
       VALUES (?, ?, ?, 'SecureBank Fixed Deposit', 'CREDIT', 'FD_REDEMPTION', ?, ?, ?, 'COMPLETED')`,
      [txRef, fd.account_id, fd.fd_ref, creditAmount, newBalance, `Redeemed Fixed Deposit ${fd.fd_ref}`]
    );

    return {
      status: 200,
      body: {
        success: true,
        message: `Fixed Deposit ${fd.fd_ref} closed. ₹${creditAmount.toLocaleString('en-IN')} credited to savings.`,
        newBalance,
      },
    };
  });

  if (req.securityInspection && !req.securityInspection.recorded) {
    await recordSecurityEvent({
      bankingModule: 'Fixed Deposits',
      requestMethod: req.method,
      endpoint: req.originalUrl.split('?')[0],
      requestType: 'FIXED DEPOSIT REDEMPTION',
      actorType: 'CUSTOMER',
      actorId: String(customerId),
      sourceIp: req.securityInspection.sourceIp,
      assessment: req.securityInspection.assessment,
      overrideExplanation: 'Fixed Deposit redeemed atomically to savings account.',
    });
  }

  if (outcome.status === 200) {
    emitBankingUpdate(customerId, { reason: 'FD_CLOSED' });
  }

  res.status(outcome.status).json(outcome.body);
}
