export interface CustomerUser {
  id: number;
  uid: string;
  username: string;
  fullName: string;
  email: string;
  role: 'CUSTOMER';
}

export interface AdminUser {
  id: number;
  uid: string;
  username: string;
  fullName: string;
  email?: string;
  adminRole?: 'SOC_ADMIN' | 'SECURITY_ANALYST';
  role: 'ADMIN';
}

export interface BankAccountInfo {
  id?: number;
  accountNumber: string;
  maskedAccountNumber: string;
  accountType: string;
  balance: number;
  currency: string;
  dailyTransferLimit: number;
  status: string;
  isDemoAccount: boolean;
  createdAt: string;
}

export interface TransactionRecord {
  id: number;
  transaction_ref: string;
  counterparty_account_number: string;
  masked_counterparty: string;
  counterparty_name: string;
  direction: 'DEBIT' | 'CREDIT';
  transaction_type: string;
  amount: number;
  balance_after: number;
  description: string;
  status: string;
  created_at: string;
}

export interface BeneficiaryRecord {
  id: number;
  beneficiary_name: string;
  account_number: string;
  masked_account_number: string;
  nickname: string;
  bank_name: string;
  is_verified: boolean;
  created_at: string;
}

export interface SecurityEvent {
  event_id: string;
  banking_module: string;
  request_method: string;
  endpoint: string;
  request_type: string;
  actor_type: string;
  risk_score: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  attack_category: string;
  detection_result: 'SAFE' | 'SUSPICIOUS' | 'MALICIOUS';
  prevention_action: 'ALLOWED' | 'FLAGGED_AND_ALLOWED' | 'REJECTED' | 'BLOCKED_PRE_EXECUTION';
  detected_patterns: string[];
  explanation: string;
  parameterized_enforced: boolean;
  is_simulation: boolean;
  created_at: string;
}

export interface SecurityAlert {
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

export interface SecurityOverview {
  totalRequests: number;
  safeRequests: number;
  suspiciousRequests: number;
  sqliAttempts: number;
  attacksBlocked: number;
  highRiskEvents: number;
  databaseSecurityStatus: string;
  dbDriver: string;
}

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

export interface VulnerabilityCheck {
  check_code: string;
  check_name: string;
  category: string;
  affected_module: string;
  verification_type: 'AUTOMATED_RUNTIME' | 'STATIC_CODE_SCAN' | 'MANUAL_VERIFICATION';
  status: 'PASS' | 'WARN' | 'FAIL' | 'NEEDS_MANUAL_REVIEW';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  recommended_fix: string;
  last_checked_at: string;
}
