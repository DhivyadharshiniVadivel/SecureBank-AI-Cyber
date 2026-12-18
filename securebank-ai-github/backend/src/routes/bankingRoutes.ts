import { Router } from 'express';
import {
  addBeneficiary,
  changeCustomerPassword,
  closeFixedDeposit,
  createFixedDeposit,
  deleteBeneficiary,
  depositDemoFunds,
  exportTransactionStatementCsv,
  getAccountDetails,
  getCards,
  getCustomerByIdGuarded,
  getCustomerSecurityActivity,
  getDashboard,
  getFixedDeposits,
  getTransactionHistory,
  listBeneficiaries,
  payUtilityBill,
  setCardPin,
  transferMoney,
  updateAccountProfile,
  updateBeneficiary,
  updateCardControls,
  verifyReceiverAccount,
} from '../controllers/bankingController.js';
import { requireAuth } from '../middleware/auth.js';
import { sqliPreventionMiddleware } from '../security/preventionEngine.js';

const router = Router();

// All banking routes require authenticated customer session
router.use(requireAuth('CUSTOMER'));

router.get(
  '/dashboard',
  sqliPreventionMiddleware({
    bankingModule: 'Banking Dashboard',
    requestType: 'ACCOUNT ACCESS REQUEST',
  }),
  getDashboard
);

router.get(
  '/account',
  sqliPreventionMiddleware({
    bankingModule: 'Account Management',
    requestType: 'ACCOUNT DETAILS ACCESS',
  }),
  getAccountDetails
);

router.put(
  '/account',
  sqliPreventionMiddleware({
    bankingModule: 'Account Management',
    requestType: 'PROFILE UPDATE REQUEST',
  }),
  updateAccountProfile
);

// Explicit guarded endpoint demonstrating customer isolation against IDOR
router.get(
  '/customers/:customerId',
  sqliPreventionMiddleware({
    bankingModule: 'Account Authorization',
    requestType: 'CUSTOMER RECORD ACCESS',
  }),
  getCustomerByIdGuarded
);

router.post(
  '/accounts/verify',
  sqliPreventionMiddleware({
    bankingModule: 'Account Verification',
    requestType: 'BENEFICIARY ACCOUNT LOOKUP',
  }),
  verifyReceiverAccount
);

router.post(
  '/transfer',
  sqliPreventionMiddleware({
    bankingModule: 'Money Transfer',
    requestType: 'TRANSACTION REQUEST RECEIVED',
    isAuthOrTransferEndpoint: true,
  }),
  transferMoney
);

router.get(
  '/beneficiaries',
  sqliPreventionMiddleware({
    bankingModule: 'Beneficiary Management',
    requestType: 'BENEFICIARY LIST ACCESS',
  }),
  listBeneficiaries
);

router.post(
  '/beneficiaries',
  sqliPreventionMiddleware({
    bankingModule: 'Beneficiary Management',
    requestType: 'BENEFICIARY REQUEST',
  }),
  addBeneficiary
);

router.put(
  '/beneficiaries/:id',
  sqliPreventionMiddleware({
    bankingModule: 'Beneficiary Management',
    requestType: 'BENEFICIARY UPDATE REQUEST',
  }),
  updateBeneficiary
);

router.delete(
  '/beneficiaries/:id',
  sqliPreventionMiddleware({
    bankingModule: 'Beneficiary Management',
    requestType: 'BENEFICIARY DELETE REQUEST',
  }),
  deleteBeneficiary
);

router.get(
  '/transactions',
  sqliPreventionMiddleware({
    bankingModule: 'Transaction History',
    requestType: 'SEARCH REQUEST RECEIVED',
  }),
  getTransactionHistory
);

router.get(
  '/transactions/export',
  sqliPreventionMiddleware({
    bankingModule: 'Transaction History',
    requestType: 'STATEMENT EXPORT REQUEST',
  }),
  exportTransactionStatementCsv
);

router.post(
  '/security/change-password',
  sqliPreventionMiddleware({
    bankingModule: 'Customer Security Settings',
    requestType: 'PASSWORD CHANGE REQUEST',
    isAuthOrTransferEndpoint: true,
  }),
  changeCustomerPassword
);

router.get(
  '/security/activity',
  sqliPreventionMiddleware({
    bankingModule: 'Customer Security Settings',
    requestType: 'SECURITY ACTIVITY ACCESS',
  }),
  getCustomerSecurityActivity
);

router.post(
  '/deposit',
  sqliPreventionMiddleware({
    bankingModule: 'Demo Deposit',
    requestType: 'DEPOSIT REQUEST RECEIVED',
    isAuthOrTransferEndpoint: true,
  }),
  depositDemoFunds
);

router.post(
  '/bills/pay',
  sqliPreventionMiddleware({
    bankingModule: 'Bill Payments',
    requestType: 'BILL PAYMENT REQUEST',
    isAuthOrTransferEndpoint: true,
  }),
  payUtilityBill
);

router.get(
  '/cards',
  sqliPreventionMiddleware({
    bankingModule: 'Debit Card Controls',
    requestType: 'CARD LIST ACCESS',
  }),
  getCards
);

router.patch(
  '/cards/:cardId/controls',
  sqliPreventionMiddleware({
    bankingModule: 'Debit Card Controls',
    requestType: 'CARD CONTROL UPDATE',
  }),
  updateCardControls
);

router.post(
  '/cards/:cardId/pin',
  sqliPreventionMiddleware({
    bankingModule: 'Debit Card Security',
    requestType: 'CARD PIN CHANGE',
    isAuthOrTransferEndpoint: true,
  }),
  setCardPin
);

router.get(
  '/deposits',
  sqliPreventionMiddleware({
    bankingModule: 'Fixed Deposits',
    requestType: 'FIXED DEPOSIT LIST ACCESS',
  }),
  getFixedDeposits
);

router.post(
  '/deposits',
  sqliPreventionMiddleware({
    bankingModule: 'Fixed Deposits',
    requestType: 'FIXED DEPOSIT BOOKING',
    isAuthOrTransferEndpoint: true,
  }),
  createFixedDeposit
);

router.post(
  '/deposits/:fdId/close',
  sqliPreventionMiddleware({
    bankingModule: 'Fixed Deposits',
    requestType: 'FIXED DEPOSIT REDEMPTION',
    isAuthOrTransferEndpoint: true,
  }),
  closeFixedDeposit
);

export default router;
