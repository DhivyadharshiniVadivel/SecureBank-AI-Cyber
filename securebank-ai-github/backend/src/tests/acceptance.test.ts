import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { io as ioClient } from 'socket.io-client';
import { createApp } from '../app.js';
import { resetDbForTest } from '../database/client.js';
import { runMigrations } from '../database/migrate.js';
import { seedDatabase } from '../database/seed.js';
import { analyzeBackendQueries } from '../security/queryAnalyzer.js';
import { initSocketHub } from '../sockets/socketHub.js';

const TEST_DB_PATH = path.resolve(process.cwd(), 'data/test_acceptance.db');

async function jsonFetch(baseUrl: string, urlPath: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    },
  });
  const body = await res.json();
  return { status: res.status, body };
}

async function runAcceptanceSuite() {
  if (fs.existsSync(TEST_DB_PATH)) {
    fs.unlinkSync(TEST_DB_PATH);
  }

  const db = await resetDbForTest(TEST_DB_PATH);
  await runMigrations(db);
  await seedDatabase(db);

  const app = createApp();
  const server = http.createServer(app);
  initSocketHub(server);

  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}/api`;
  const socketUrl = `http://127.0.0.1:${address.port}`;

  const receivedSocketEvents: Array<{ event_id: string; attack_category: string; prevention_action: string }> = [];
  const socket = ioClient(socketUrl, { transports: ['websocket', 'polling'] });
  await new Promise<void>((resolve) => {
    socket.on('connect', () => resolve());
  });
  socket.on('security:event', (evt) => {
    receivedSocketEvents.push(evt);
  });

  try {
    // 1. New customer registration
    const regA = await jsonFetch(baseUrl, '/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Alice Test',
        email: 'alice.test@example.com',
        mobileNumber: '+91-9000011111',
        username: 'alice_test',
        password: 'Password@123',
        confirmPassword: 'Password@123',
      }),
    });
    assert.equal(regA.status, 201, 'Customer A should register');
    const acctA = regA.body.customer.accountNumber;

    const regB = await jsonFetch(baseUrl, '/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Bob Test',
        email: 'bob.test@example.com',
        mobileNumber: '+91-9000022222',
        username: 'bob_test',
        password: 'Password@123',
        confirmPassword: 'Password@123',
      }),
    });
    assert.equal(regB.status, 201, 'Customer B should register');
    const acctB = regB.body.customer.accountNumber;
    const customerBId = regB.body.customer.id;
    assert.notEqual(acctA, acctB, 'Separate customers must receive distinct account numbers');

    // 2. Customer login
    const loginA = await jsonFetch(baseUrl, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'alice_test', password: 'Password@123' }),
    });
    assert.equal(loginA.status, 200, 'Customer A should login');
    const tokenA = loginA.body.token;
    assert.ok(tokenA, 'JWT token issued');

    // 3-5. Separate account info & DB balance
    const dashA = await jsonFetch(baseUrl, '/banking/dashboard', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dashA.status, 200);
    assert.equal(dashA.body.dashboard.account.balance, 50000);

    const acctInfoA = await jsonFetch(baseUrl, '/banking/account', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(acctInfoA.status, 200);
    assert.equal(acctInfoA.body.profile.username, 'alice_test');

    // 22. Customer A cannot access Customer B's private account data
    const idorAttempt = await jsonFetch(baseUrl, `/banking/customers/${customerBId}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(idorAttempt.status, 403, 'Cross-customer access must be denied');

    // 6. Add beneficiary
    const addBen = await jsonFetch(baseUrl, '/banking/beneficiaries', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        beneficiaryName: 'Bob Test',
        accountNumber: acctB,
        nickname: 'Bobby',
        bankName: 'SecureBank AI',
      }),
    });
    assert.equal(addBen.status, 201);
    assert.equal(addBen.body.isVerified, true);

    // 7-9 & 23. Atomic money transfer + idempotency duplicate prevention + benign SQL word allowed
    const idemKey = 'IDEM-ACCEPTANCE-001';
    const transfer1 = await jsonFetch(baseUrl, '/banking/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'X-Idempotency-Key': idemKey },
      body: JSON.stringify({
        receiverAccountNumber: acctB,
        amount: 5000,
        description: 'Please select rent payment for May',
      }),
    });
    assert.equal(transfer1.status, 200, 'Transfer with benign word "select" should succeed');
    assert.equal(transfer1.body.transfer.newBalance, 45000);

    // Repeat submission with same idempotency key must NOT duplicate debit
    const transferReplay = await jsonFetch(baseUrl, '/banking/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}`, 'X-Idempotency-Key': idemKey },
      body: JSON.stringify({
        receiverAccountNumber: acctB,
        amount: 5000,
        description: 'Please select rent payment for May',
      }),
    });
    assert.equal(transferReplay.status, 200);
    assert.equal(transferReplay.body.idempotentReplay, true);

    const loginB = await jsonFetch(baseUrl, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'bob_test', password: 'Password@123' }),
    });
    const dashB = await jsonFetch(baseUrl, '/banking/dashboard', {
      headers: { Authorization: `Bearer ${loginB.body.token}` },
    });
    assert.equal(dashB.body.dashboard.account.balance, 55000, 'Receiver balance must reflect single ₹5,000 credit');

    const histA = await jsonFetch(baseUrl, '/banking/transactions', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(histA.body.transactions.length, 2, 'Opening deposit + 1 transfer');

    // Demo deposit & bill payment endpoints + SQLi guard on bill pay
    const depA = await jsonFetch(baseUrl, '/banking/deposit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ amount: 2000, sourceLabel: 'Bonus Credit' }),
    });
    assert.equal(depA.status, 200);
    assert.equal(depA.body.newBalance, 47000);

    const billA = await jsonFetch(baseUrl, '/banking/bills/pay', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        billerCategory: 'ELECTRICITY',
        billerName: 'TANGEDCO Power Grid',
        consumerNumber: 'EB-09441238',
        amount: 1000,
      }),
    });
    assert.equal(billA.status, 200);
    assert.equal(billA.body.newBalance, 46000);

    const sqliBill = await jsonFetch(baseUrl, '/banking/bills/pay', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        billerCategory: 'ELECTRICITY',
        billerName: 'TANGEDCO',
        consumerNumber: "1234'; DROP TABLE transactions; --",
        amount: 500,
      }),
    });
    assert.equal(sqliBill.status, 403, 'Stacked SQLi in bill payment must be blocked');

    const dashAAfter = await jsonFetch(baseUrl, '/banking/dashboard', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dashAAfter.body.dashboard.account.balance, 46000);
    assert.ok(Array.isArray(dashAAfter.body.dashboard.cashflow) && dashAAfter.body.dashboard.cashflow.length >= 1);

    // Debit Card controls & PIN
    const cardsA = await jsonFetch(baseUrl, '/banking/cards', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(cardsA.status, 200);
    assert.equal(cardsA.body.cards.length, 1);
    const cardId = cardsA.body.cards[0].id;

    const cardCtrl = await jsonFetch(baseUrl, `/banking/cards/${cardId}/controls`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ status: 'FROZEN', dailyLimit: 50000 }),
    });
    assert.equal(cardCtrl.status, 200);

    const cardPin = await jsonFetch(baseUrl, `/banking/cards/${cardId}/pin`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ pin: '4321' }),
    });
    assert.equal(cardPin.status, 200);

    // Fixed Deposit booking & redemption
    const bookFd = await jsonFetch(baseUrl, '/banking/deposits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ principalAmount: 10000, tenureMonths: 12 }),
    });
    assert.equal(bookFd.status, 201);
    assert.equal(bookFd.body.newBalance, 36000);

    const fdsA = await jsonFetch(baseUrl, '/banking/deposits', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(fdsA.body.deposits.length, 1);
    const fdId = fdsA.body.deposits[0].id;

    const closeFd = await jsonFetch(baseUrl, `/banking/deposits/${fdId}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(closeFd.status, 200);
    assert.equal(closeFd.body.newBalance, 46000);

    // 11-16. SQL Injection detection, pre-execution blocking, risk score, category, alert
    const sqliLogin = await jsonFetch(baseUrl, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: "admin' OR '1'='1' --", password: 'x' }),
    });
    assert.equal(sqliLogin.status, 403, 'Tautology SQLi login must be blocked pre-execution');
    assert.equal(sqliLogin.body.blocked, true);
    assert.ok(sqliLogin.body.riskScore >= 60);
    assert.equal(sqliLogin.body.attackCategory, 'TAUTOLOGY');

    const unionSearch = await jsonFetch(
      baseUrl,
      `/banking/transactions?search=${encodeURIComponent("' UNION SELECT username, password_hash FROM customers --")}`,
      { headers: { Authorization: `Bearer ${tokenA}` } }
    );
    assert.equal(unionSearch.status, 403, 'UNION SELECT search probe must be blocked');
    assert.equal(unionSearch.body.attackCategory, 'UNION_BASED');

    // 17-19. Admin login, historical logs, simulation lab, real analytics
    const adminLogin = await jsonFetch(baseUrl, '/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'soc_admin', password: 'Admin@Secure2026!' }),
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.body.token;

    // Customer token must NOT access Admin endpoints
    const customerAsAdmin = await jsonFetch(baseUrl, '/security/logs', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(customerAsAdmin.status, 403, 'Customer role must be rejected on admin endpoint');

    const logsRes = await jsonFetch(baseUrl, '/security/logs', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.body.logs.length >= 4, 'Security events persisted in DB');

    const simRes = await jsonFetch(baseUrl, '/security/simulations/run', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ presetId: 'stacked-drop' }),
    });
    assert.equal(simRes.status, 200);
    assert.equal(simRes.body.simulation.blocked, true);
    assert.equal(simRes.body.simulation.attackCategory, 'STACKED_QUERIES');

    const analyticsRes = await jsonFetch(baseUrl, '/security/analytics');
    assert.equal(analyticsRes.status, 200);
    assert.ok(analyticsRes.body.analytics.categoryDist.length >= 2);

    // 20-21. Socket.IO live events & banking resilience when socket disconnects
    await new Promise((r) => setTimeout(r, 150));
    assert.ok(receivedSocketEvents.length >= 5, 'Live Socket.IO telemetry events delivered');

    socket.disconnect();
    const dashAfterDisconnect = await jsonFetch(baseUrl, '/banking/dashboard', {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dashAfterDisconnect.status, 200, 'Banking API remains functional if monitoring socket disconnects');

    // 24. Query analyzer verifies zero unsafe concatenation in production codebase
    const qa = analyzeBackendQueries();
    assert.equal(qa.unsafePatternsCount, 0, 'Production backend must have zero unsafe SQL concatenations');
    assert.ok(qa.parameterizedQueriesCount >= 20, 'Parameterized queries verified across backend');

    console.log('✅ ALL 24 ACCEPTANCE CHECKS PASSED SUCCESSFULLY!');
  } finally {
    socket.disconnect();
    server.close();
    await db.close();
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.unlinkSync(TEST_DB_PATH);
    }
  }
}

runAcceptanceSuite().catch((err) => {
  console.error('❌ Acceptance suite failed:', err);
  process.exit(1);
});
