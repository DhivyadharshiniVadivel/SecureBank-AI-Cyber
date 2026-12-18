import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { SecurityAlert, SecurityEvent } from '../../types';

interface LiveMonitorTabProps {
  events: SecurityEvent[];
  alerts: SecurityAlert[];
}

function severityBadge(severity: SecurityEvent['severity']) {
  switch (severity) {
    case 'CRITICAL':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    case 'HIGH':
      return 'bg-red-500/20 text-red-300 border-red-500/40';
    case 'MEDIUM':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    default:
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  }
}

function actionBadge(action: SecurityEvent['prevention_action']) {
  if (action === 'BLOCKED_PRE_EXECUTION' || action === 'REJECTED') {
    return 'bg-rose-600/25 text-rose-200 border-rose-500/50';
  }
  if (action === 'FLAGGED_AND_ALLOWED') {
    return 'bg-amber-500/20 text-amber-200 border-amber-500/40';
  }
  return 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40';
}

export function LiveMonitorTab({ events, alerts }: LiveMonitorTabProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const openAlerts = alerts.filter((a) => a.status === 'OPEN').slice(0, 3);
  const latestEvent = events[0] || null;
  const latestBlocked =
    latestEvent &&
    (latestEvent.prevention_action === 'BLOCKED_PRE_EXECUTION' ||
      latestEvent.prevention_action === 'REJECTED');

  return (
    <div className="space-y-4">
      {/* Live Request Inspection Pipeline Card */}
      <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-200">
            Latest Request Inspection Pipeline
          </span>
          {latestEvent ? (
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              {latestEvent.event_id} • {latestEvent.banking_module}
            </span>
          ) : (
            <span className="text-[11px] text-slate-500">Awaiting banking activity</span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-[10px]">
          {[
            {
              label: '1. Input Normalized',
              ok: Boolean(latestEvent),
              bad: false,
            },
            {
              label: '2. SQLi Scan',
              ok: Boolean(latestEvent && !latestBlocked),
              bad: Boolean(latestEvent && latestBlocked),
            },
            {
              label: latestBlocked ? '3. DB Stopped' : '3. Param Query',
              ok: Boolean(latestEvent && !latestBlocked),
              bad: Boolean(latestEvent && latestBlocked),
            },
            {
              label: latestEvent ? latestEvent.prevention_action : '4. Decision',
              ok: Boolean(latestEvent && !latestBlocked),
              bad: Boolean(latestEvent && latestBlocked),
            },
          ].map((step, i) => (
            <div
              key={i}
              className={`rounded-lg px-2 py-1.5 border flex items-center gap-1 font-semibold truncate ${
                step.bad
                  ? 'bg-rose-950/50 border-rose-700/60 text-rose-200'
                  : step.ok
                  ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-200'
                  : 'bg-slate-950 border-slate-800 text-slate-500'
              }`}
            >
              {step.bad ? (
                <XCircle className="w-3 h-3 text-rose-400 shrink-0" />
              ) : step.ok ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
              ) : (
                <ArrowRight className="w-3 h-3 shrink-0" />
              )}
              <span className="truncate">{step.label}</span>
            </div>
          ))}
        </div>

        {latestEvent && (
          <p className="text-[11px] text-slate-300 bg-slate-950/70 px-3 py-2 rounded-xl border border-slate-800/80">
            <span className="font-semibold text-white">{latestEvent.request_type}:</span>{' '}
            {latestEvent.explanation}
          </p>
        )}
      </div>

      {/* Active Critical/High Alert Banner */}
      {openAlerts.length > 0 && (
        <div className="bg-rose-950/50 border border-rose-700/60 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-rose-300 text-xs font-bold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 text-rose-400 animate-pulse" />
            Active Security Alerts ({openAlerts.length})
          </div>
          <div className="space-y-1.5">
            {openAlerts.map((a) => (
              <div
                key={a.alert_id}
                className="bg-slate-950/60 border border-rose-800/50 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-rose-200 truncate">{a.title}</p>
                  <p className="text-[11px] text-rose-300/75 truncate">{a.description}</p>
                </div>
                <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/25 text-rose-200 border border-rose-500/40">
                  {a.severity}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Socket.IO Request Stream */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
              Live Request &amp; SQLi Telemetry Feed
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Showing latest {events.length} backend events
          </span>
        </div>

        {events.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Perform any banking action on the left panel (login, balance check, transfer, bill pay, search) to watch real-time backend security telemetry here.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {events.map((evt) => {
              const isExpanded = expandedId === evt.event_id;
              const isBlocked =
                evt.prevention_action === 'BLOCKED_PRE_EXECUTION' ||
                evt.prevention_action === 'REJECTED';

              return (
                <div
                  key={evt.event_id}
                  className={`p-3.5 transition-colors ${
                    isBlocked
                      ? 'bg-rose-950/20 hover:bg-rose-950/35'
                      : evt.detection_result === 'SUSPICIOUS'
                      ? 'bg-amber-950/15 hover:bg-amber-950/25'
                      : 'hover:bg-slate-800/40'
                  }`}
                >
                  <div
                    onClick={() => setExpandedId(isExpanded ? null : evt.event_id)}
                    className="flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`mt-0.5 h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isBlocked
                            ? 'bg-rose-500/20 text-rose-400'
                            : evt.detection_result === 'SUSPICIOUS'
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'bg-emerald-500/15 text-emerald-400'
                        }`}
                      >
                        {isBlocked ? (
                          <ShieldAlert className="w-4 h-4" />
                        ) : evt.detection_result === 'SUSPICIOUS' ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : (
                          <ShieldCheck className="w-4 h-4" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-100">
                            {evt.request_type}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {evt.event_id}
                          </span>
                          {evt.is_simulation && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-300 border border-indigo-500/40">
                              SIMULATION
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                          Module: <span className="text-slate-200">{evt.banking_module}</span> •{' '}
                          <span className="font-mono text-slate-300">
                            {evt.request_method} {evt.endpoint}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${severityBadge(
                              evt.severity
                            )}`}
                          >
                            Risk {evt.risk_score}/100 ({evt.severity})
                          </span>
                        </div>
                        <span
                          className={`inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${actionBadge(
                            evt.prevention_action
                          )}`}
                        >
                          {evt.prevention_action}
                        </span>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-slate-800/80 text-[11px] space-y-2 text-slate-300">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <div>
                          <span className="text-slate-500 block">Attack Category</span>
                          <span className="font-semibold text-slate-100">{evt.attack_category}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Classification</span>
                          <span className="font-semibold text-slate-100">{evt.detection_result}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Timestamp</span>
                          <span className="text-slate-200">
                            {new Date(evt.created_at).toLocaleTimeString()}
                          </span>
                        </div>
                      </div>
                      <p className="bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 text-slate-300">
                        {evt.explanation}
                      </p>
                      {evt.detected_patterns && evt.detected_patterns.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {evt.detected_patterns.map((pat, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 font-mono text-[10px]"
                            >
                              {pat}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 text-emerald-400 text-[10px]">
                        <Lock className="w-3 h-3" />
                        Parameterized Prepared Statements Enforced
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
