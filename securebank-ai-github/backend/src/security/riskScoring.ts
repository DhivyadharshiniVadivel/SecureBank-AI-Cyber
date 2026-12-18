import { env } from '../config/env.js';
import { AttackCategory, DetectionResult } from './sqlInjectionDetector.js';

export type RiskSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type DetectionClassification = 'SAFE' | 'SUSPICIOUS' | 'MALICIOUS';
export type PreventionAction =
  | 'ALLOWED'
  | 'FLAGGED_AND_ALLOWED'
  | 'REJECTED'
  | 'BLOCKED_PRE_EXECUTION';

export interface RiskAssessment {
  riskScore: number;
  severity: RiskSeverity;
  detectionResult: DetectionClassification;
  preventionAction: PreventionAction;
  primaryCategory: AttackCategory;
  detectedPatterns: string[];
  explanation: string;
  shouldBlock: boolean;
  shouldGenerateAlert: boolean;
}

export interface RiskContext {
  bankingModule: string;
  recentSuspiciousCount: number;
  isAuthOrTransferEndpoint: boolean;
}

export function assessRisk(detection: DetectionResult, ctx: RiskContext): RiskAssessment {
  if (detection.signals.length === 0 && detection.structuralAnomalyScore === 0) {
    // Clean or benign SQL word in normal text
    const baseScore = detection.isLikelyBenignSqlWord ? 8 : 2;
    return {
      riskScore: baseScore,
      severity: 'LOW',
      detectionResult: 'SAFE',
      preventionAction: 'ALLOWED',
      primaryCategory: 'NONE',
      detectedPatterns: [],
      explanation: detection.summary,
      shouldBlock: false,
      shouldGenerateAlert: false,
    };
  }

  // Deterministic evidence-based scoring:
  // Highest matched rule weight + 35% of additional distinct signal weights + structural anomaly + repeat history
  const sortedWeights = [...detection.signals]
    .map((s) => s.weight)
    .sort((a, b) => b - a);

  const primaryWeight = sortedWeights[0] ?? 0;
  const secondaryWeight = sortedWeights
    .slice(1, 4)
    .reduce((acc, w) => acc + Math.round(w * 0.3), 0);

  const multiCategoryBonus = detection.detectedCategories.length > 1 ? 10 : 0;
  const endpointSensitivityBonus =
    ctx.isAuthOrTransferEndpoint && primaryWeight > 0 ? 8 : 0;
  const repeatOffenderPenalty = Math.min(20, ctx.recentSuspiciousCount * 6);

  const rawScore =
    primaryWeight +
    secondaryWeight +
    Math.round(detection.structuralAnomalyScore * 0.65) +
    multiCategoryBonus +
    endpointSensitivityBonus +
    repeatOffenderPenalty;

  const riskScore = Math.max(0, Math.min(100, rawScore));

  let severity: RiskSeverity = 'LOW';
  if (riskScore >= env.sqliCriticalThreshold) {
    severity = 'CRITICAL';
  } else if (riskScore >= env.sqliBlockThreshold) {
    severity = 'HIGH';
  } else if (riskScore >= 30) {
    severity = 'MEDIUM';
  }

  let detectionResult: DetectionClassification = 'SAFE';
  if (riskScore >= env.sqliBlockThreshold) {
    detectionResult = 'MALICIOUS';
  } else if (riskScore >= 30) {
    detectionResult = 'SUSPICIOUS';
  }

  const shouldBlock = riskScore >= env.sqliBlockThreshold;
  let preventionAction: PreventionAction = 'ALLOWED';
  if (riskScore >= env.sqliBlockThreshold) {
    preventionAction = 'BLOCKED_PRE_EXECUTION';
  } else if (riskScore >= 30) {
    preventionAction = 'FLAGGED_AND_ALLOWED';
  }

  const shouldGenerateAlert =
    riskScore >= env.sqliBlockThreshold ||
    (riskScore >= 30 && ctx.recentSuspiciousCount >= 2);

  const detectedPatterns = Array.from(
    new Set(detection.signals.map((s) => `${s.category}: ${s.patternName}`))
  );

  const repeatNote =
    ctx.recentSuspiciousCount > 0
      ? ` Repeat suspicious activity from source (+${repeatOffenderPenalty} risk).`
      : '';

  return {
    riskScore,
    severity,
    detectionResult,
    preventionAction,
    primaryCategory: detection.primaryCategory,
    detectedPatterns,
    explanation: `${detection.summary}${repeatNote}`,
    shouldBlock,
    shouldGenerateAlert,
  };
}
