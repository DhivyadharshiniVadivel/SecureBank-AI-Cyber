import { RiskAssessment } from '../security/riskScoring.js';

export interface AuthUser {
  id: number;
  uid: string;
  username: string;
  fullName: string;
  role: 'CUSTOMER' | 'ADMIN';
  adminRole?: 'SOC_ADMIN' | 'SECURITY_ANALYST';
  sessionId: string;
}

export interface RequestSecurityInspection {
  assessment: RiskAssessment;
  bankingModule: string;
  requestType: string;
  sourceIp: string;
  recorded: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      securityInspection?: RequestSecurityInspection;
    }
  }
}

export {};
