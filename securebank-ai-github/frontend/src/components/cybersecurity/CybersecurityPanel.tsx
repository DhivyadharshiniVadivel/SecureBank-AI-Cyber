import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BellRing,
  Code2,
  FlaskConical,
  LogOut,
  Shield,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import {
  AdminUser,
  SecurityAlert,
  SecurityEvent,
  SecurityOverview,
} from '../../types';
import { AlertsLogsTab } from './AlertsLogsTab';
import { AnalyticsAuditTab } from './AnalyticsAuditTab';
import { AttackLabTab } from './AttackLabTab';
import { LiveMonitorTab } from './LiveMonitorTab';
import { SqlAnalyzerTab } from './SqlAnalyzerTab';

type SocTab = 'live' | 'lab' | 'analyzer' | 'logs' | 'analytics';

interface CybersecurityPanelProps {
  admin: AdminUser | null;
  lastSocketEvent: SecurityEvent | null;
  lastSocketAlert: SecurityAlert | null;
  onAdminLogin: (admin: AdminUser) => void;
  onAdminLogout: () => void;
  onDbDriverDetected: (driver: string) => void;
}

export function CybersecurityPanel({
  admin,
  lastSocketEvent,
  lastSocketAlert,
  onAdminLogin,
  onAdminLogout,
  onDbDriverDetected,
}: CybersecurityPanelProps) {
  const [activeTab, setActiveTab] = useState<SocTab>('live');
  const [overview, setOverview] = useState<SecurityOverview>({
    totalRequests: 0,
    safeRequests: 0,
    suspiciousRequests: 0,
    sqliAttempts: 0,
    attacksBlocked: 0,
    highRiskEvents: 0,
    databaseSecurityStatus: 'PROTECTED',
    dbDriver: 'sqlite',
  });
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiRequest<{
        success: boolean;
        overview: SecurityOverview;
        recentEvents: SecurityEvent[];
        recentAlerts: SecurityAlert[];
      }>('/security/overview', { authScope: 'none' });
      setOverview(res.overview);
      setEvents(res.recentEvents);
      setAlerts(res.recentAlerts);
      onDbDriverDetected(res.overview.dbDriver);
      setRefreshTick((t) => t + 1);
    } catch {
      // ignore transient errors
    }
  }, [onDbDriverDetected]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!lastSocketEvent) return;
    setEvents((prev) => {
      if (prev.some((e) => e.event_id === lastSocketEvent.event_id)) return prev;
      return [lastSocketEvent, ...prev].slice(0, 35);
    });
    setOverview((prev) => ({
      ...prev,
      totalRequests: prev.totalRequests + 1,
      safeRequests:
        lastSocketEvent.detection_result === 'SAFE' ? prev.safeRequests + 1 : prev.safeRequests,
      suspiciousRequests:
        lastSocketEvent.detection_result === 'SUSPICIOUS'
          ? prev.suspiciousRequests + 1
          : prev.suspiciousRequests,
      sqliAttempts:
        lastSocketEvent.attack_category !== 'NONE' ? prev.sqliAttempts + 1 : prev.sqliAttempts,
      attacksBlocked:
        lastSocketEvent.prevention_action === 'BLOCKED_PRE_EXECUTION' ||
        lastSocketEvent.prevention_action === 'REJECTED'
          ? prev.attacksBlocked + 1
          : prev.attacksBlocked,
      highRiskEvents:
        lastSocketEvent.severity === 'HIGH' || lastSocketEvent.severity === 'CRITICAL'
          ? prev.highRiskEvents + 1
          : prev.highRiskEvents,
    }));
    setRefreshTick((t) => t + 1);
  }, [lastSocketEvent]);

  useEffect(() => {
    if (!lastSocketAlert) return;
    setAlerts((prev) => {
      if (prev.some((a) => a.alert_id === lastSocketAlert.alert_id)) return prev;
      return [lastSocketAlert, ...prev].slice(0, 25);
    });
  }, [lastSocketAlert]);

  return (
    <section className="flex flex-col h-full bg-[#0B1120] text-slate-100 min-h-0">
      {/* Right Panel Heading */}
      <div className="px-4 sm:px-5 py-3 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white leading-tight truncate">
              Cybersecurity Monitoring
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              Real-Time SOC &amp; SQL Injection Prevention Engine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
            <ShieldCheck className="w-3.5 h-3.5" />
            DB Protected
          </span>
          {admin && (
            <button
              onClick={onAdminLogout}
              className="text-xs px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 font-semibold flex items-center gap-1 cursor-pointer"
              title="Sign out SOC Admin"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Admin Logout</span>
            </button>
          )}
        </div>
      </div>

      {/* Real-Time Security KPI Strip */}
      <div className="px-4 py-2.5 bg-slate-950/70 border-b border-slate-800/80 grid grid-cols-3 sm:grid-cols-6 gap-2 shrink-0">
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-2.5 py-2">
          <span className="text-[10px] text-slate-400 block">Monitored</span>
          <span className="text-sm font-bold text-white">{overview.totalRequests}</span>
        </div>
        <div className="bg-slate-900/80 border border-emerald-900/50 rounded-xl px-2.5 py-2">
          <span className="text-[10px] text-emerald-400 block">Safe</span>
          <span className="text-sm font-bold text-emerald-300">{overview.safeRequests}</span>
        </div>
        <div className="bg-slate-900/80 border border-amber-900/50 rounded-xl px-2.5 py-2">
          <span className="text-[10px] text-amber-400 block">Suspicious</span>
          <span className="text-sm font-bold text-amber-300">{overview.suspiciousRequests}</span>
        </div>
        <div className="bg-slate-900/80 border border-rose-900/50 rounded-xl px-2.5 py-2">
          <span className="text-[10px] text-rose-400 block">SQLi Attempts</span>
          <span className="text-sm font-bold text-rose-300">{overview.sqliAttempts}</span>
        </div>
        <div className="bg-slate-900/80 border border-rose-800/60 rounded-xl px-2.5 py-2">
          <span className="text-[10px] text-rose-300 block">Blocked</span>
          <span className="text-sm font-bold text-rose-200">{overview.attacksBlocked}</span>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-2.5 py-2">
          <span className="text-[10px] text-slate-400 block">High Risk</span>
          <span className="text-sm font-bold text-orange-300">{overview.highRiskEvents}</span>
        </div>
      </div>

      {/* SOC Sub-Navigation */}
      <div className="px-4 py-2 bg-slate-900/70 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {[
          { id: 'live', label: 'Live Monitor', icon: Activity },
          { id: 'lab', label: 'Attack Lab', icon: FlaskConical },
          { id: 'analyzer', label: 'SQL Analyzer', icon: Code2 },
          { id: 'logs', label: 'Alerts & Logs', icon: BellRing },
          { id: 'analytics', label: 'Analytics & Audit', icon: BarChart3 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as SocTab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
              {tab.id === 'logs' && alerts.filter((a) => a.status === 'OPEN').length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white">
                  {alerts.filter((a) => a.status === 'OPEN').length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Independent Scrollable SOC Workspace */}
      <div className="flex-1 overflow-y-auto scroll-dark p-4 sm:p-5">
        {activeTab === 'live' ? (
          <LiveMonitorTab events={events} alerts={alerts} />
        ) : activeTab === 'lab' ? (
          <AttackLabTab
            admin={admin}
            onAdminLogin={onAdminLogin}
            onSimulationCompleted={loadOverview}
          />
        ) : activeTab === 'analyzer' ? (
          <SqlAnalyzerTab />
        ) : activeTab === 'logs' ? (
          <AlertsLogsTab
            admin={admin}
            alerts={alerts}
            onRefreshOverview={loadOverview}
            onGoToAdminLogin={() => setActiveTab('lab')}
          />
        ) : (
          <AnalyticsAuditTab refreshTick={refreshTick} />
        )}
      </div>

      {/* Subtle footer status */}
      <div className="px-4 py-1.5 bg-slate-950 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-500 shrink-0">
        <span className="flex items-center gap-1">
          <ShieldAlert className="w-3 h-3 text-emerald-500" />
          Pre-execution SQLi Prevention Active
        </span>
        <span>{overview.databaseSecurityStatus}</span>
      </div>
    </section>
  );
}
