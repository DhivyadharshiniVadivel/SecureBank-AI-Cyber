import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  Search,
} from 'lucide-react';
import { apiRequest, getAuthHeaders } from '../../services/api';
import { AdminUser, SecurityAlert, SecurityEvent } from '../../types';

interface AlertsLogsTabProps {
  admin: AdminUser | null;
  alerts: SecurityAlert[];
  onRefreshOverview: () => void;
  onGoToAdminLogin: () => void;
}

export function AlertsLogsTab({
  admin,
  alerts,
  onRefreshOverview,
  onGoToAdminLogin,
}: AlertsLogsTabProps) {
  const [logs, setLogs] = useState<SecurityEvent[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [severity, setSeverity] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  const loadLogs = useCallback(
    async (targetPage = page) => {
      if (!admin) return;
      setLoading(true);
      try {
        const qs = new URLSearchParams({ page: String(targetPage), limit: '10' });
        if (search.trim()) qs.set('search', search.trim());
        if (category !== 'ALL') qs.set('category', category);
        if (severity !== 'ALL') qs.set('severity', severity);
        if (fromDate) qs.set('fromDate', fromDate);
        if (toDate) qs.set('toDate', toDate);

        const res = await apiRequest<{
          success: boolean;
          logs: SecurityEvent[];
          pagination: { page: number; totalPages: number };
        }>(`/security/logs?${qs.toString()}`, { authScope: 'admin' });

        setLogs(res.logs);
        setPage(res.pagination.page);
        setTotalPages(res.pagination.totalPages);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    },
    [admin, category, fromDate, page, search, severity, toDate]
  );

  useEffect(() => {
    if (admin) loadLogs(1);
  }, [admin, category, severity]);

  async function handleUpdateAlert(alertId: string, status: 'ACKNOWLEDGED' | 'RESOLVED') {
    await apiRequest(`/security/alerts/${alertId}`, {
      method: 'PATCH',
      authScope: 'admin',
      body: JSON.stringify({ status }),
    });
    onRefreshOverview();
  }

  async function handleExportCsv() {
    const res = await fetch('/api/security/logs/export', {
      headers: getAuthHeaders('admin'),
      credentials: 'include',
    });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'securebank-security-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      {/* Security Alerts */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-rose-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Security Alerts ({alerts.length})
            </h3>
          </div>
          {!admin && (
            <button
              onClick={onGoToAdminLogin}
              className="text-[11px] text-indigo-300 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Lock className="w-3 h-3" /> Sign in as SOC Admin to manage
            </button>
          )}
        </div>

        {alerts.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">No security alerts generated yet.</div>
        ) : (
          <div className="divide-y divide-slate-800 max-h-60 overflow-y-auto">
            {alerts.map((a) => (
              <div key={a.alert_id} className="p-3 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        a.severity === 'CRITICAL' || a.severity === 'HIGH'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {a.severity}
                    </span>
                    <span className="font-semibold text-slate-100 truncate">{a.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{a.description}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {a.alert_id} • {a.attack_category} • Status: {a.status}
                  </p>
                </div>

                {admin && a.status !== 'RESOLVED' && (
                  <div className="flex gap-1 shrink-0">
                    {a.status === 'OPEN' && (
                      <button
                        onClick={() => handleUpdateAlert(a.alert_id, 'ACKNOWLEDGED')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-200 cursor-pointer"
                      >
                        Ack
                      </button>
                    )}
                    <button
                      onClick={() => handleUpdateAlert(a.alert_id, 'RESOLVED')}
                      className="px-2 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-[10px] text-emerald-300 flex items-center gap-0.5 cursor-pointer"
                    >
                      <Check className="w-3 h-3" /> Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Persistent Security Event Logs (Admin RBAC) */}
      {!admin ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 text-center space-y-2">
          <Lock className="w-6 h-6 text-indigo-400 mx-auto" />
          <p className="text-xs font-semibold text-slate-200">
            Full Historical Security Logs &amp; CSV Export require SOC Administrator sign-in
          </p>
          <button
            onClick={onGoToAdminLogin}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
          >
            Authenticate as SOC Admin
          </button>
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-3.5 border-b border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                Security Event Logs
              </h4>
              <button
                onClick={handleExportCsv}
                className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadLogs(1);
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <div className="sm:col-span-2 relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Event ID or module..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                />
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-2 py-1.5 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
              >
                <option value="ALL">All Categories</option>
                <option value="TAUTOLOGY">Tautology</option>
                <option value="UNION_BASED">Union-Based</option>
                <option value="ERROR_BASED">Error-Based</option>
                <option value="BOOLEAN_BLIND">Boolean Blind</option>
                <option value="TIME_BLIND">Time Blind</option>
                <option value="COMMENT_BASED">Comment-Based</option>
                <option value="STACKED_QUERIES">Stacked Queries</option>
              </select>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="px-2 py-1.5 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
              >
                <option value="ALL">All Severities</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </form>

            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2 py-1 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2 py-1 text-xs rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
              />
              <button
                type="button"
                onClick={() => loadLogs(1)}
                className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                Apply Filters
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="bg-slate-950 text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="py-2 px-3">Event ID</th>
                  <th className="py-2 px-3">Module</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Risk</th>
                  <th className="py-2 px-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      Loading security logs...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No matching security events.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.event_id} className="hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-mono text-slate-200">{l.event_id}</td>
                      <td className="py-2 px-3">{l.banking_module}</td>
                      <td className="py-2 px-3">{l.attack_category}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`font-bold ${
                            l.risk_score >= 60 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {l.risk_score} ({l.severity})
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-[10px]">{l.prevention_action}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-3.5 py-2 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-1">
              <button
                disabled={page <= 1}
                onClick={() => loadLogs(page - 1)}
                className="p-1 rounded bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => loadLogs(page + 1)}
                className="p-1 rounded bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
