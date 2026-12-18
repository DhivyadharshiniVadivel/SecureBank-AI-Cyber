import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../database/client.js';
import {
  analyzeBackendQueries,
  analyzeCustomSqlSnippet,
} from '../security/queryAnalyzer.js';
import {
  getClientIp,
  getRecentSuspiciousCount,
  recordSecurityEvent,
} from '../security/preventionEngine.js';
import { assessRisk } from '../security/riskScoring.js';
import { detectSqlInjection } from '../security/sqlInjectionDetector.js';
import { escapeCsvCell } from '../utils/masking.js';

export interface SimulationPreset {
  id: string;
  label: string;
  attackCategory: string;
  targetModule: string;
  isMaliciousExpected: boolean;
  sampleField: string;
  samplePayload: string;
  description: string;
}

const SIMULATION_PRESETS: SimulationPreset[] = [
  {
    id: 'normal-login',
    label: 'Normal Customer Login',
    attackCategory: 'NONE',
    targetModule: 'Authentication',
    isMaliciousExpected: false,
    sampleField: 'identifier',
    samplePayload: 'aarav_demo',
    description: 'Standard alphanumeric username with zero SQL syntax.',
  },
  {
    id: 'normal-search-sql-word',
    label: 'Normal Search Containing SQL Word ("select")',
    attackCategory: 'NONE',
    targetModule: 'Transaction History',
    isMaliciousExpected: false,
    sampleField: 'description',
    samplePayload: 'Please select monthly rent invoice',
    description: 'Tests context-aware false-positive avoidance when ordinary text contains "select".',
  },
  {
    id: 'tautology-login',
    label: 'Tautology Auth Bypass',
    attackCategory: 'TAUTOLOGY',
    targetModule: 'Authentication',
    isMaliciousExpected: true,
    sampleField: 'identifier',
    samplePayload: "admin' OR '1'='1' --",
    description: 'Attempts to force WHERE clause to always evaluate TRUE.',
  },
  {
    id: 'union-extract',
    label: 'UNION SELECT Data Exfiltration',
    attackCategory: 'UNION_BASED',
    targetModule: 'Transaction History',
    isMaliciousExpected: true,
    sampleField: 'search',
    samplePayload: "' UNION SELECT username, password_hash, 1 FROM customers --",
    description: 'Attempts to append an unauthorized SELECT query across tables.',
  },
  {
    id: 'error-based-probe',
    label: 'Error-Based XPATH Extraction',
    attackCategory: 'ERROR_BASED',
    targetModule: 'Account Verification',
    isMaliciousExpected: true,
    sampleField: 'accountNumber',
    samplePayload: "1002456701' AND EXTRACTVALUE(1, CONCAT(0x7e, @@version)) --",
    description: 'Attempts to trigger a database error disclosing server version/data.',
  },
  {
    id: 'boolean-blind-probe',
    label: 'Boolean-Based Blind Inference',
    attackCategory: 'BOOLEAN_BLIND',
    targetModule: 'Beneficiary Management',
    isMaliciousExpected: true,
    sampleField: 'search',
    samplePayload: "1002456789' AND ASCII(SUBSTRING((SELECT username FROM customers LIMIT 1),1,1))>64 --",
    description: 'Infers data character-by-character via conditional boolean evaluation.',
  },
  {
    id: 'time-blind-sleep',
    label: 'Time-Based Blind SLEEP() Probe',
    attackCategory: 'TIME_BLIND',
    targetModule: 'Money Transfer',
    isMaliciousExpected: true,
    sampleField: 'description',
    samplePayload: "transfer' OR SLEEP(5) --",
    description: 'Injects database sleep function to infer truth via response latency.',
  },
  {
    id: 'comment-truncation',
    label: 'Comment-Based Query Truncation',
    attackCategory: 'COMMENT_BASED',
    targetModule: 'Authentication',
    isMaliciousExpected: true,
    sampleField: 'identifier',
    samplePayload: "aarav_demo'-- ",
    description: 'Closes string literal and comments out remaining password check.',
  },
  {
    id: 'stacked-drop',
    label: 'Stacked Query Destructive Attempt',
    attackCategory: 'STACKED_QUERIES',
    targetModule: 'Money Transfer',
    isMaliciousExpected: true,
    sampleField: 'receiverAccountNumber',
    samplePayload: "1002456789'; DROP TABLE transactions; --",
    description: 'Attempts to terminate query and execute a stacked DDL statement.',
  },
];

const runSimulationSchema = z.object({
  presetId: z.string().optional(),
  attackCategory: z.string().min(1).max(80).optional(),
  targetModule: z.string().min(1).max(80).optional(),
  customPayload: z.string().max(400).optional(),
  fieldName: z.string().min(1).max(60).optional(),
});

const snippetSchema = z.object({
  code: z.string().min(5).max(4000),
});

const alertStatusSchema = z.object({
  status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']),
});

export async function getSecurityOverview(_req: Request, res: Response): Promise<void> {
  const db = await getDb();

  const statsRows = await db.query<{
    total_requests: number;
    safe_requests: number;
    suspicious_requests: number;
    sqli_attempts: number;
    attacks_blocked: number;
    high_risk_events: number;
  }>(
    `SELECT
       COUNT(*) as total_requests,
       SUM(CASE WHEN detection_result = 'SAFE' THEN 1 ELSE 0 END) as safe_requests,
       SUM(CASE WHEN detection_result = 'SUSPICIOUS' THEN 1 ELSE 0 END) as suspicious_requests,
       SUM(CASE WHEN attack_category <> 'NONE' THEN 1 ELSE 0 END) as sqli_attempts,
       SUM(CASE WHEN prevention_action IN ('BLOCKED_PRE_EXECUTION', 'REJECTED') THEN 1 ELSE 0 END) as attacks_blocked,
       SUM(CASE WHEN severity IN ('HIGH', 'CRITICAL') THEN 1 ELSE 0 END) as high_risk_events
     FROM security_events`
  );

  const recentEvents = await db.query<{
    event_id: string;
    banking_module: string;
    request_method: string;
    endpoint: string;
    request_type: string;
    actor_type: string;
    risk_score: number;
    severity: string;
    attack_category: string;
    detection_result: string;
    prevention_action: string;
    detected_patterns_json: string;
    explanation: string;
    parameterized_enforced: number | boolean;
    is_simulation: number | boolean;
    created_at: string;
  }>(
    `SELECT event_id, banking_module, request_method, endpoint, request_type, actor_type,
            risk_score, severity, attack_category, detection_result, prevention_action,
            detected_patterns_json, explanation, parameterized_enforced, is_simulation, created_at
     FROM security_events
     ORDER BY id DESC
     LIMIT 30`
  );

  const recentAlerts = await db.query<{
    alert_id: string;
    event_id: string;
    severity: string;
    banking_module: string;
    attack_category: string;
    title: string;
    description: string;
    action_taken: string;
    status: string;
    created_at: string;
  }>(
    `SELECT alert_id, event_id, severity, banking_module, attack_category, title, description,
            action_taken, status, created_at
     FROM security_alerts
     ORDER BY id DESC
     LIMIT 20`
  );

  const s = statsRows[0] || {
    total_requests: 0,
    safe_requests: 0,
    suspicious_requests: 0,
    sqli_attempts: 0,
    attacks_blocked: 0,
    high_risk_events: 0,
  };

  res.json({
    success: true,
    overview: {
      totalRequests: Number(s.total_requests || 0),
      safeRequests: Number(s.safe_requests || 0),
      suspiciousRequests: Number(s.suspicious_requests || 0),
      sqliAttempts: Number(s.sqli_attempts || 0),
      attacksBlocked: Number(s.attacks_blocked || 0),
      highRiskEvents: Number(s.high_risk_events || 0),
      databaseSecurityStatus: 'PROTECTED (Parameterized Queries Active)',
      dbDriver: db.getDriver(),
    },
    recentEvents: recentEvents.map((e) => ({
      ...e,
      detected_patterns: JSON.parse(e.detected_patterns_json || '[]'),
      parameterized_enforced: Boolean(e.parameterized_enforced),
      is_simulation: Boolean(e.is_simulation),
    })),
    recentAlerts,
  });
}

export async function getSecurityAnalytics(_req: Request, res: Response): Promise<void> {
  const db = await getDb();

  const classificationDist = await db.query<{ name: string; value: number }>(
    `SELECT detection_result as name, COUNT(*) as value FROM security_events GROUP BY detection_result`
  );

  const categoryDist = await db.query<{ category: string; count: number }>(
    `SELECT attack_category as category, COUNT(*) as count
     FROM security_events
     WHERE attack_category <> 'NONE'
     GROUP BY attack_category
     ORDER BY count DESC`
  );

  const severityDist = await db.query<{ severity: string; count: number }>(
    `SELECT severity, COUNT(*) as count FROM security_events GROUP BY severity`
  );

  const targetedModules = await db.query<{ module: string; total: number; blocked: number }>(
    `SELECT banking_module as module,
            COUNT(*) as total,
            SUM(CASE WHEN prevention_action IN ('BLOCKED_PRE_EXECUTION', 'REJECTED') THEN 1 ELSE 0 END) as blocked
     FROM security_events
     GROUP BY banking_module
     ORDER BY total DESC
     LIMIT 8`
  );

  const preventionDist = await db.query<{ action: string; count: number }>(
    `SELECT prevention_action as action, COUNT(*) as count FROM security_events GROUP BY prevention_action`
  );

  const dateExpr = db.getDriver() === 'mysql' ? 'DATE(created_at)' : 'substr(created_at, 1, 10)';
  const dailyTrends = await db.query<{
    day: string;
    total: number;
    blocked: number;
    safe: number;
  }>(
    `SELECT ${dateExpr} as day,
            COUNT(*) as total,
            SUM(CASE WHEN prevention_action IN ('BLOCKED_PRE_EXECUTION', 'REJECTED') THEN 1 ELSE 0 END) as blocked,
            SUM(CASE WHEN detection_result = 'SAFE' THEN 1 ELSE 0 END) as safe
     FROM security_events
     GROUP BY ${dateExpr}
     ORDER BY day ASC
     LIMIT 14`
  );

  res.json({
    success: true,
    analytics: {
      classificationDist: classificationDist.map((r) => ({ name: r.name, value: Number(r.value) })),
      categoryDist: categoryDist.map((r) => ({ category: r.category, count: Number(r.count) })),
      severityDist: severityDist.map((r) => ({ severity: r.severity, count: Number(r.count) })),
      targetedModules: targetedModules.map((r) => ({
        module: r.module,
        total: Number(r.total),
        blocked: Number(r.blocked),
      })),
      preventionDist: preventionDist.map((r) => ({ action: r.action, count: Number(r.count) })),
      dailyTrends: dailyTrends.map((r) => ({
        day: r.day,
        total: Number(r.total),
        blocked: Number(r.blocked),
        safe: Number(r.safe),
      })),
    },
  });
}

export async function getQueryAnalyzerReport(_req: Request, res: Response): Promise<void> {
  const report = analyzeBackendQueries();
  res.json({ success: true, report });
}

export async function analyzeSqlSnippetEndpoint(req: Request, res: Response): Promise<void> {
  const parsed = snippetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: 'Provide a valid code snippet (5-4000 chars).' });
    return;
  }
  const result = analyzeCustomSqlSnippet(parsed.data.code);
  res.json({ success: true, result });
}

export async function getVulnerabilityAssessments(_req: Request, res: Response): Promise<void> {
  const db = await getDb();
  const queryReport = analyzeBackendQueries();

  // Keep CHK-SQLI-PARAM dynamically synchronized with actual codebase scan
  await db.execute(
    `UPDATE vulnerability_assessments
     SET status = ?, description = ?, last_checked_at = CURRENT_TIMESTAMP
     WHERE check_code = 'CHK-SQLI-PARAM'`,
    [
      queryReport.unsafePatternsCount === 0 ? 'PASS' : 'FAIL',
      `Scanned ${queryReport.scannedFiles} backend TypeScript files: ${queryReport.parameterizedQueriesCount} parameterized queries verified, ${queryReport.unsafePatternsCount} unsafe concatenation patterns found.`,
    ]
  );

  const checks = await db.query<{
    check_code: string;
    check_name: string;
    category: string;
    affected_module: string;
    verification_type: string;
    status: string;
    severity: string;
    description: string;
    recommended_fix: string;
    last_checked_at: string;
  }>('SELECT * FROM vulnerability_assessments ORDER BY id ASC');

  res.json({ success: true, checks });
}

export async function getSecurityLogs(req: Request, res: Response): Promise<void> {
  const db = await getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const severity = typeof req.query.severity === 'string' ? req.query.severity.trim() : '';
  const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate.trim() : '';
  const toDate = typeof req.query.toDate === 'string' ? req.query.toDate.trim() : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
  const offset = (page - 1) * limit;

  const like = `%${search}%`;
  const catFilter = category && category !== 'ALL' ? category : '';
  const sevFilter = severity && severity !== 'ALL' ? severity : '';
  const fromFilter = fromDate ? `${fromDate} 00:00:00` : '';
  const toFilter = toDate ? `${toDate} 23:59:59` : '';

  const filterParams: Array<string | number> = [
    search,
    like,
    like,
    like,
    catFilter,
    catFilter,
    sevFilter,
    sevFilter,
    fromFilter,
    fromFilter,
    toFilter,
    toFilter,
  ];

  const countRows = await db.query<{ total: number }>(
    `SELECT COUNT(*) as total
     FROM security_events
     WHERE (? = '' OR event_id LIKE ? OR banking_module LIKE ? OR explanation LIKE ?)
       AND (? = '' OR attack_category = ?)
       AND (? = '' OR severity = ?)
       AND (? = '' OR created_at >= ?)
       AND (? = '' OR created_at <= ?)`,
    filterParams
  );
  const total = Number(countRows[0]?.total || 0);

  const logs = await db.query<{
    event_id: string;
    banking_module: string;
    request_method: string;
    endpoint: string;
    request_type: string;
    actor_type: string;
    risk_score: number;
    severity: string;
    attack_category: string;
    detection_result: string;
    prevention_action: string;
    detected_patterns_json: string;
    explanation: string;
    is_simulation: number | boolean;
    created_at: string;
  }>(
    `SELECT event_id, banking_module, request_method, endpoint, request_type, actor_type,
            risk_score, severity, attack_category, detection_result, prevention_action,
            detected_patterns_json, explanation, is_simulation, created_at
     FROM security_events
     WHERE (? = '' OR event_id LIKE ? OR banking_module LIKE ? OR explanation LIKE ?)
       AND (? = '' OR attack_category = ?)
       AND (? = '' OR severity = ?)
       AND (? = '' OR created_at >= ?)
       AND (? = '' OR created_at <= ?)
     ORDER BY id DESC
     LIMIT ? OFFSET ?`,
    [...filterParams, limit, offset]
  );

  res.json({
    success: true,
    logs: logs.map((l) => ({
      ...l,
      detected_patterns: JSON.parse(l.detected_patterns_json || '[]'),
      is_simulation: Boolean(l.is_simulation),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
}

export async function exportSecurityLogsCsv(_req: Request, res: Response): Promise<void> {
  const db = await getDb();
  const rows = await db.query<{
    event_id: string;
    created_at: string;
    banking_module: string;
    request_method: string;
    endpoint: string;
    attack_category: string;
    severity: string;
    risk_score: number;
    detection_result: string;
    prevention_action: string;
    is_simulation: number | boolean;
    explanation: string;
  }>(
    `SELECT event_id, created_at, banking_module, request_method, endpoint, attack_category,
            severity, risk_score, detection_result, prevention_action, is_simulation, explanation
     FROM security_events
     ORDER BY id DESC
     LIMIT 1000`
  );

  const header = [
    'Event ID',
    'Timestamp',
    'Module',
    'Method',
    'Endpoint',
    'Attack Category',
    'Severity',
    'Risk Score',
    'Detection Result',
    'Prevention Action',
    'Simulation',
    'Explanation',
  ].join(',');

  const lines = rows.map((r) =>
    [
      escapeCsvCell(r.event_id),
      escapeCsvCell(r.created_at),
      escapeCsvCell(r.banking_module),
      escapeCsvCell(r.request_method),
      escapeCsvCell(r.endpoint),
      escapeCsvCell(r.attack_category),
      escapeCsvCell(r.severity),
      escapeCsvCell(r.risk_score),
      escapeCsvCell(r.detection_result),
      escapeCsvCell(r.prevention_action),
      escapeCsvCell(Boolean(r.is_simulation) ? 'YES' : 'NO'),
      escapeCsvCell(r.explanation),
    ].join(',')
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="securebank-security-report.csv"');
  res.send([header, ...lines].join('\n'));
}

export async function updateAlertStatus(req: Request, res: Response): Promise<void> {
  const parsed = alertStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: 'Invalid alert status.' });
    return;
  }

  const db = await getDb();
  const upd = await db.execute(
    'UPDATE security_alerts SET status = ?, acknowledged_by = ? WHERE alert_id = ?',
    [parsed.data.status, req.authUser!.username, String(req.params.alertId)]
  );

  if (upd.affectedRows === 0) {
    res.status(404).json({ success: false, message: 'Alert not found.' });
    return;
  }

  res.json({ success: true, message: `Alert marked as ${parsed.data.status}.` });
}

export async function getSimulationPresetsAndHistory(_req: Request, res: Response): Promise<void> {
  const db = await getDb();
  const history = await db.query<{
    simulation_id: string;
    attack_category: string;
    target_module: string;
    payload_label: string;
    sanitized_payload_preview: string;
    is_malicious_expected: number | boolean;
    detection_result: string;
    risk_score: number;
    severity: string;
    prevention_result: string;
    explanation: string;
    executed_by: string;
    created_at: string;
  }>('SELECT * FROM attack_simulations ORDER BY id DESC LIMIT 20');

  res.json({
    success: true,
    presets: SIMULATION_PRESETS,
    history: history.map((h) => ({
      ...h,
      is_malicious_expected: Boolean(h.is_malicious_expected),
    })),
  });
}

/**
 * Isolated Attack Simulation Lab Runner (Admin-only).
 * Never touches customer banking tables or executes user strings as SQL.
 */
export async function runAttackSimulation(req: Request, res: Response): Promise<void> {
  const parsed = runSimulationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: 'Invalid simulation parameters.' });
    return;
  }

  const preset = parsed.data.presetId
    ? SIMULATION_PRESETS.find((p) => p.id === parsed.data.presetId)
    : undefined;

  const targetModule = parsed.data.targetModule || preset?.targetModule || 'Authentication';
  const fieldName = parsed.data.fieldName || preset?.sampleField || 'identifier';
  const payload = parsed.data.customPayload ?? preset?.samplePayload ?? "admin' OR '1'='1' --";
  const label = preset?.label || `Custom Probe (${parsed.data.attackCategory || 'CUSTOM'})`;
  const expectedMalicious = preset ? preset.isMaliciousExpected : true;

  // Run the actual backend SQLi detector & risk scoring engine in isolation
  const sourceIp = getClientIp(req);
  const recentCount = await getRecentSuspiciousCount(sourceIp);
  const detection = detectSqlInjection({ [fieldName]: payload });
  const assessment = assessRisk(detection, {
    bankingModule: targetModule,
    recentSuspiciousCount: recentCount,
    isAuthOrTransferEndpoint: targetModule === 'Authentication' || targetModule === 'Money Transfer',
  });

  const simulationId = `SIM-${uuidv4().slice(0, 8).toUpperCase()}`;
  const preview = payload.length > 100 ? `${payload.slice(0, 97)}...` : payload;

  const db = await getDb();
  await db.execute(
    `INSERT INTO attack_simulations
     (simulation_id, attack_category, target_module, payload_label, sanitized_payload_preview,
      is_malicious_expected, detection_result, risk_score, severity, prevention_result, explanation, executed_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      simulationId,
      assessment.primaryCategory,
      targetModule,
      label,
      preview,
      expectedMalicious,
      assessment.detectionResult,
      assessment.riskScore,
      assessment.severity,
      assessment.preventionAction,
      assessment.explanation,
      req.authUser!.username,
    ]
  );

  const eventRecord = await recordSecurityEvent({
    bankingModule: targetModule,
    requestMethod: 'POST',
    endpoint: '/api/security/simulations/run',
    requestType: `SIMULATED ${label.toUpperCase()}`,
    actorType: 'SIMULATOR',
    actorId: req.authUser!.username,
    sourceIp,
    assessment,
    isSimulation: true,
  });

  res.json({
    success: true,
    simulation: {
      simulationId,
      eventId: eventRecord.event_id,
      label,
      targetModule,
      fieldName,
      payloadPreview: preview,
      attackCategory: assessment.primaryCategory,
      detectedCategories: detection.detectedCategories,
      detectionResult: assessment.detectionResult,
      riskScore: assessment.riskScore,
      severity: assessment.severity,
      preventionResult: assessment.preventionAction,
      blocked: assessment.shouldBlock,
      detectedPatterns: assessment.detectedPatterns,
      explanation: assessment.explanation,
      isolatedEnvironment: true,
    },
  });
}
