import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { VulnerabilityCheck } from '../../types';

interface AnalyticsPayload {
  classificationDist: Array<{ name: string; value: number }>;
  categoryDist: Array<{ category: string; count: number }>;
  severityDist: Array<{ severity: string; count: number }>;
  targetedModules: Array<{ module: string; total: number; blocked: number }>;
  preventionDist: Array<{ action: string; count: number }>;
  dailyTrends: Array<{ day: string; total: number; blocked: number; safe: number }>;
}

const PIE_COLORS: Record<string, string> = {
  SAFE: '#10b981',
  SUSPICIOUS: '#f59e0b',
  MALICIOUS: '#ef4444',
};

interface AnalyticsAuditTabProps {
  refreshTick: number;
}

export function AnalyticsAuditTab({ refreshTick }: AnalyticsAuditTabProps) {
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [checks, setChecks] = useState<VulnerabilityCheck[]>([]);

  useEffect(() => {
    Promise.all([
      apiRequest<{ success: boolean; analytics: AnalyticsPayload }>('/security/analytics', {
        authScope: 'none',
      }),
      apiRequest<{ success: boolean; checks: VulnerabilityCheck[] }>('/security/vulnerabilities', {
        authScope: 'none',
      }),
    ])
      .then(([aRes, vRes]) => {
        setAnalytics(aRes.analytics);
        setChecks(vRes.checks);
      })
      .catch(() => {});
  }, [refreshTick]);

  return (
    <div className="space-y-4">
      {analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Safe vs Malicious Pie */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <h4 className="text-xs font-bold text-slate-200 mb-2 flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
              Request Classification (Actual DB Data)
            </h4>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={
                      analytics.classificationDist.length > 0
                        ? analytics.classificationDist
                        : [{ name: 'SAFE', value: 1 }]
                    }
                    dataKey="value"
                    nameKey="name"
                    innerRadius={38}
                    outerRadius={62}
                    paddingAngle={3}
                  >
                    {(analytics.classificationDist.length > 0
                      ? analytics.classificationDist
                      : [{ name: 'SAFE', value: 1 }]
                    ).map((entry, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[entry.name] || '#6366f1'} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Attack Categories */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <h4 className="text-xs font-bold text-slate-200 mb-2">
              SQLi Attack Categories Detected
            </h4>
            <div className="h-44">
              {analytics.categoryDist.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  No SQLi attacks recorded yet. Run a probe to populate.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.categoryDist}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="category" tick={{ fill: '#94a3b8', fontSize: 9 }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                    <Bar dataKey="count" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Targeted Modules */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 sm:col-span-2">
            <h4 className="text-xs font-bold text-slate-200 mb-2">
              Most Targeted Banking Modules (Total vs Blocked)
            </h4>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.targetedModules}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="module" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Bar dataKey="total" name="Total Requests" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="blocked" name="Blocked Attacks" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Daily Trend */}
          {analytics.dailyTrends.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 sm:col-span-2">
              <h4 className="text-xs font-bold text-slate-200 mb-2">Daily Request &amp; Attack Trend</h4>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.dailyTrends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="day" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        fontSize: '12px',
                        color: '#f8fafc',
                      }}
                    />
                    <Area type="monotone" dataKey="safe" stroke="#10b981" fill="#10b98133" />
                    <Area type="monotone" dataKey="blocked" stroke="#ef4444" fill="#ef444433" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Vulnerability Assessment */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Vulnerability Assessment (Automated vs Manual)
            </h3>
          </div>
        </div>

        <div className="divide-y divide-slate-800">
          {checks.map((chk) => (
            <div key={chk.check_code} className="p-3.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {chk.status === 'PASS' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                  )}
                  <span className="font-bold text-slate-100">{chk.check_name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                    {chk.verification_type.replace(/_/g, ' ')}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      chk.status === 'PASS'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {chk.status}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">{chk.description}</p>
              <p className="text-[10px] text-slate-500">
                Module: {chk.affected_module} • Fix/Control: {chk.recommended_fix}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
