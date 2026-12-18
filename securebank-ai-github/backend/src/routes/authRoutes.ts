import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  getCurrentAdmin,
  getCurrentCustomer,
  loginAdmin,
  loginCustomer,
  logoutAdmin,
  logoutCustomer,
  registerCustomer,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { sqliPreventionMiddleware } from '../security/preventionEngine.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many authentication requests. Please slow down.' },
});

router.post(
  '/register',
  authLimiter,
  sqliPreventionMiddleware({
    bankingModule: 'Customer Registration',
    requestType: 'REGISTRATION REQUEST',
    isAuthOrTransferEndpoint: true,
  }),
  registerCustomer
);

router.post(
  '/login',
  authLimiter,
  sqliPreventionMiddleware({
    bankingModule: 'Authentication',
    requestType: 'LOGIN REQUEST RECEIVED',
    isAuthOrTransferEndpoint: true,
  }),
  loginCustomer
);

router.post('/logout', requireAuth('CUSTOMER'), logoutCustomer);
router.get('/me', requireAuth('CUSTOMER'), getCurrentCustomer);

router.post(
  '/admin/login',
  authLimiter,
  sqliPreventionMiddleware({
    bankingModule: 'SOC Administration',
    requestType: 'ADMIN AUTHENTICATION',
    isAuthOrTransferEndpoint: true,
  }),
  loginAdmin
);
router.post('/admin/logout', requireAuth('ADMIN'), logoutAdmin);
router.get('/admin/me', requireAuth('ADMIN'), getCurrentAdmin);

export default router;
