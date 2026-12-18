import { NextFunction, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../database/client.js';
import { detectSqlInjection } from './sqlInjectionDetector.js';
import { assessRisk, PreventionAction, RiskAssessment } from './riskScoring.js';
import { emitSecurityAlert, emitSecurityEvent } from '../sockets/socketHub.js';

export interface SecurityEventRecord {
  event_id: string;
  banking_module: string;
  request_method: string;
  endpoint: string;
  request_type: string;
  actor_type: 'CUSTOMER' | 'ADMIN' | 'ANONYMOUS' | 'SIMULATOR';
  actor_id: string | null;
  source_ip: string;
  risk_score: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  attack_category: string;
  detection_result: 'SAFE' | 'SUSPICIOUS' | 'MALICIOUS';
  prevention_action: PreventionAction;
  detected_patterns: string[];
  explanation: string;
  parameterized_enforced: boolean;
  is_simulation: boolean;
  created_at: string;
}

export interface SecurityAlertRecord {
  alert_id: string;
  event_id: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  banking_module: string;
  attack_category: string;
  title: string;
  description: string;
  action_taken: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  created_at: string;
}

export interface InspectionOptions {
  bankingModule: string;
  requestType: string;
  isAuthOrTransferEndpoint?: boolean;
  isSimulation?: boolean;
  actorType?: 'CUSTOMER' | 'ADMIN' | 'ANONYMOUS' | 'SIMULATOR';
  actorId?: string | null;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || '127.0.0.1';
}

export async function getRecentSuspiciousCount(sourceIp: string): Promise<number> {
  try {
    const db = await getDb();
    const sql =
      db.getDriver() === 'mysql'
        ? `SELECT COUNT(*) as cnt FROM security_events
           WHERE source_ip = ? AND risk_score >= 30
             AND created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)`
        : `SELECT COUNT(*) as cnt FROM security_events
           WHERE source_ip = ? AND risk_score >= 30
             AND created_at >= datetime('now', '-10 minutes')`;
    const rows = await db.query<{ cnt: number }>(sql, [sourceIp]);
    return Number(rows[0]?.cnt || 0);
  } catch {
    return 0;
  }
}

export async function recordSecurityEvent(params: {
  bankingModule: string;
  requestMethod: string;
  endpoint: string;
  requestType: string;
  actorType: 'CUSTOMER' | 'ADMIN' | 'ANONYMOUS' | 'SIMULATOR';
  actorId: string | null;
  sourceIp: string;
  assessment: RiskAssessment;
  isSimulation?: boolean;
  overridePreventionAction?: PreventionAction;
  overrideExplanation?: string;
}): Promise<SecurityEventRecord> {
  const db = await getDb();
  const eventId = `EVT-${uuidv4().slice(0, 8).toUpperCase()}`;
  const preventionAction = params.overridePreventionAction ?? params.assessment.preventionAction;
  const explanation = params.overrideExplanation ?? params.assessment.explanation;
  const isSim = Boolean(params.isSimulation);

  await db.execute(
    `INSERT INTO security_events
     (event_id, banking_module, request_method, endpoint, request_type, actor_type, actor_id, source_ip,
      risk_score, severity, attack_category, detection_result, prevention_action, detected_patterns_json,
      explanation, parameterized_enforced, is_simulation)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      eventId,
      params.bankingModule,
      params.requestMethod,
      params.endpoint,
      params.requestType,
      params.actorType,
      params.actorId,
      params.sourceIp,
      params.assessment.riskScore,
      params.assessment.severity,
      params.assessment.primaryCategory,
      params.assessment.detectionResult,
      preventionAction,
      JSON.stringify(params.assessment.detectedPatterns),
      explanation,
      true,
      isSim,
    ]
  );

  const eventRecord: SecurityEventRecord = {
    event_id: eventId,
    banking_module: params.bankingModule,
    request_method: params.requestMethod,
    endpoint: params.endpoint,
    request_type: params.requestType,
    actor_type: params.actorType,
    actor_id: params.actorId,
    source_ip: params.sourceIp,
    risk_score: params.assessment.riskScore,
    severity: params.assessment.severity,
    attack_category: params.assessment.primaryCategory,
    detection_result: params.assessment.detectionResult,
    prevention_action: preventionAction,
    detected_patterns: params.assessment.detectedPatterns,
    explanation,
    parameterized_enforced: true,
    is_simulation: isSim,
    created_at: new Date().toISOString(),
  };

  emitSecurityEvent(eventRecord);

  if (params.assessment.shouldGenerateAlert) {
    const alert = await createSecurityAlert({
      eventId,
      severity: params.assessment.severity,
      bankingModule: params.bankingModule,
      attackCategory: params.assessment.primaryCategory,
      title: `${params.assessment.severity} ${params.assessment.primaryCategory} detected in ${params.bankingModule}`,
      description: explanation,
      actionTaken: preventionAction,
    });
    emitSecurityAlert(alert);
  }

  return eventRecord;
}

export async function createSecurityAlert(params: {
  eventId: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  bankingModule: string;
  attackCategory: string;
  title: string;
  description: string;
  actionTaken: string;
}): Promise<SecurityAlertRecord> {
  const db = await getDb();
  const alertId = `ALT-${uuidv4().slice(0, 8).toUpperCase()}`;

  await db.execute(
    `INSERT INTO security_alerts
     (alert_id, event_id, severity, banking_module, attack_category, title, description, action_taken, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`,
    [
      alertId,
      params.eventId,
      params.severity,
      params.bankingModule,
      params.attackCategory,
      params.title,
      params.description,
      params.actionTaken,
    ]
  );

  return {
    alert_id: alertId,
    event_id: params.eventId,
    severity: params.severity,
    banking_module: params.bankingModule,
    attack_category: params.attackCategory,
    title: params.title,
    description: params.description,
    action_taken: params.actionTaken,
    status: 'OPEN',
    created_at: new Date().toISOString(),
  };
}

/**
 * Middleware factory that inspects incoming request payloads BEFORE hitting database/business logic.
 * Blocks malicious requests pre-execution with a safe generic message and emits real-time SOC telemetry.
 */
export function sqliPreventionMiddleware(options: InspectionOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const sourceIp = getClientIp(req);
      const recentCount = await getRecentSuspiciousCount(sourceIp);

      const combinedInput: Record<string, unknown> = {
        ...(req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}),
        ...(req.query && typeof req.query === 'object' ? (req.query as Record<string, unknown>) : {}),
        ...(req.params && typeof req.params === 'object' ? (req.params as Record<string, unknown>) : {}),
      };

      const detection = detectSqlInjection(combinedInput);
      const assessment = assessRisk(detection, {
        bankingModule: options.bankingModule,
        recentSuspiciousCount: recentCount,
        isAuthOrTransferEndpoint: Boolean(options.isAuthOrTransferEndpoint),
      });

      const actor = req.authUser;
      const actorType: 'CUSTOMER' | 'ADMIN' | 'ANONYMOUS' =
        actor?.role === 'ADMIN'
          ? 'ADMIN'
          : actor?.role === 'CUSTOMER'
          ? 'CUSTOMER'
          : 'ANONYMOUS';

      if (assessment.shouldBlock) {
        const eventRecord = await recordSecurityEvent({
          bankingModule: options.bankingModule,
          requestMethod: req.method,
          endpoint: req.originalUrl.split('?')[0],
          requestType: options.requestType,
          actorType,
          actorId: actor ? String(actor.id) : null,
          sourceIp,
          assessment,
          isSimulation: Boolean(options.isSimulation),
        });

        // If this was a login attempt, also record blocked attempt in login_history
        if (options.bankingModule === 'Authentication' && typeof combinedInput.identifier === 'string') {
          const db = await getDb();
          await db.execute(
            `INSERT INTO login_history (customer_id, attempted_identifier, role, ip_address, user_agent, outcome, risk_score)
             VALUES (NULL, ?, 'CUSTOMER', ?, ?, 'BLOCKED_SQLI', ?)`,
            [
              String(combinedInput.identifier).slice(0, 120),
              sourceIp,
              String(req.headers['user-agent'] || '').slice(0, 200),
              assessment.riskScore,
            ]
          );
        }

        res.status(403).json({
          success: false,
          blocked: true,
          eventId: eventRecord.event_id,
          riskScore: assessment.riskScore,
          severity: assessment.severity,
          attackCategory: assessment.primaryCategory,
          message: 'Request blocked by SecureBank AI security engine due to suspicious input pattern.',
        });
        return;
      }

      // Attach inspection context so controllers can emit final verified/completed event or record immediately for read routes
      req.securityInspection = {
        assessment,
        bankingModule: options.bankingModule,
        requestType: options.requestType,
        sourceIp,
        recorded: false,
      };

      // For GET requests, record monitoring event right away after passing inspection
      if (req.method === 'GET') {
        await recordSecurityEvent({
          bankingModule: options.bankingModule,
          requestMethod: req.method,
          endpoint: req.originalUrl.split('?')[0],
          requestType: options.requestType,
          actorType,
          actorId: actor ? String(actor.id) : null,
          sourceIp,
          assessment,
        });
        req.securityInspection.recorded = true;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
