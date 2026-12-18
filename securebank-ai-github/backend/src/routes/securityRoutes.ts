import { Router } from 'express';
import {
  analyzeSqlSnippetEndpoint,
  exportSecurityLogsCsv,
  getQueryAnalyzerReport,
  getSecurityAnalytics,
  getSecurityLogs,
  getSecurityOverview,
  getSimulationPresetsAndHistory,
  getVulnerabilityAssessments,
  runAttackSimulation,
  updateAlertStatus,
} from '../controllers/securityController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// Live sanitized telemetry & analytics endpoints (no PII/secrets exposed)
router.get('/overview', getSecurityOverview);
router.get('/analytics', getSecurityAnalytics);
router.get('/query-analyzer', getQueryAnalyzerReport);
router.post('/query-analyzer/snippet', analyzeSqlSnippetEndpoint);
router.get('/vulnerabilities', getVulnerabilityAssessments);
router.get('/simulations/presets', getSimulationPresetsAndHistory);

// SOC Administrator RBAC-protected endpoints
router.get('/logs', requireAuth('ADMIN'), getSecurityLogs);
router.get('/logs/export', requireAuth('ADMIN'), exportSecurityLogsCsv);
router.patch('/alerts/:alertId', requireAuth('ADMIN'), updateAlertStatus);
router.post('/simulations/run', requireAuth('ADMIN'), runAttackSimulation);

export default router;
