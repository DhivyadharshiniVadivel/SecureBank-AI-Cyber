import React, { useEffect, useState } from 'react';
import {
  FlaskConical,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { apiRequest, setAdminToken } from '../../services/api';
import { AdminUser, SimulationPreset } from '../../types';

interface AttackLabTabProps {
  admin: AdminUser | null;
  onAdminLogin: (admin: AdminUser) => void;
  onSimulationCompleted: () => void;
}

interface SimulationRunResult {
  simulationId: string;
  eventId: string;
  label: string;
  targetModule: string;
  fieldName: string;
  payloadPreview: string;
  attackCategory: string;
  detectedCategories: string[];
  detectionResult: string;
  riskScore: number;
  severity: string;
  preventionResult: string;
  blocked: boolean;
  detectedPatterns: string[];
  explanation: string;
  isolatedEnvironment: boolean;
}

interface SimulationHistoryItem {
  simulation_id: string;
  attack_category: string;
  target_module: string;
  payload_label: string;
  risk_score: number;
  severity: string;
  prevention_result: string;
  created_at: string;
}

export function AttackLabTab({
  admin,
  onAdminLogin,
  onSimulationCompleted,
}: AttackLabTabProps) {
  const [presets, setPresets] = useState<SimulationPreset[]>([]);
  const [history, setHistory] = useState<SimulationHistoryItem[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('tautology-login');
  const [targetModule, setTargetModule] = useState('Authentication');
  const [customPayload, setCustomPayload] = useState("admin' OR '1'='1' --");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SimulationRunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Admin Login state
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  async function loadPresets() {
    try {
      const res = await apiRequest<{
        success: boolean;
        presets: SimulationPreset[];
        history: SimulationHistoryItem[];
      }>('/security/simulations/presets', { authScope: 'none' });
      setPresets(res.presets);
      setHistory(res.history);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadPresets();
  }, []);

  function handleSelectPreset(id: string) {
    setSelectedPresetId(id);
    const found = presets.find((p) => p.id === id);
    if (found) {
      setTargetModule(found.targetModule);
      setCustomPayload(found.samplePayload);
    }
  }

  async function handleAdminSignIn(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await apiRequest<{ success: boolean; token: string; admin: AdminUser }>(
        '/auth/admin/login',
        {
          method: 'POST',
          authScope: 'none',
          body: JSON.stringify({ identifier: adminIdentifier, password: adminPassword }),
        }
      );
      setAdminToken(res.token);
      onAdminLogin(res.admin);
    } catch (err) {
      setAuthError((err as Error).message || 'Admin authentication failed.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleRunSimulation(e: React.FormEvent) {
    e.preventDefault();
    setRunning(true);
    setError(null);
    try {
      const preset = presets.find((p) => p.id === selectedPresetId);
      const res = await apiRequest<{ success: boolean; simulation: SimulationRunResult }>(
        '/security/simulations/run',
        {
          method: 'POST',
          authScope: 'admin',
          body: JSON.stringify({
            presetId: selectedPresetId,
            targetModule,
            fieldName: preset?.sampleField || 'identifier',
            customPayload,
          }),
        }
      );
      setResult(res.simulation);
      loadPresets();
      onSimulationCompleted();
    } catch (err) {
      setError((err as Error).message || 'Simulation failed.');
    } finally {
      setRunning(false);
    }
  }

  if (!admin) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">SOC Administrator Authentication Required</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Role-Based Access Control isolates the Attack Simulation Lab, Security Logs, and Alert Management from customer accounts.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setAdminIdentifier('soc_admin');
            setAdminPassword('Admin@Secure2026!');
          }}
          className="text-xs px-3 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-500/30 cursor-pointer"
        >
          Fill Seeded Dev SOC Admin Credentials
        </button>

        {authError && (
          <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-700/60 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{authError}</span>
          </div>
        )}

        <form onSubmit={handleAdminSignIn} className="space-y-3">
          <input
            type="text"
            required
            value={adminIdentifier}
            onChange={(e) => setAdminIdentifier(e.target.value)}
            placeholder="Admin username (e.g. soc_admin)"
            className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-950 border border-slate-700 text-slate-100 focus:outline-none focus:border-indigo-500"
          />
          <input
            type="password"
            required
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            placeholder="Admin password"
            className="w-full px-3.5 py-2 text-xs rounded-xl bg-slate-950 border border-slate-700 text-slate-100 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={authLoading}
            className="w-full py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {authLoading ? 'Verifying RBAC...' : 'Sign In as SOC Administrator'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-bold text-white">Isolated Attack Simulation Lab</h3>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Zero Impact on Customer DB
          </span>
        </div>

        <form onSubmit={handleRunSimulation} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Test Scenario / Attack Category
              </label>
              <select
                value={selectedPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-950 border border-slate-700 text-slate-100"
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.attackCategory}] {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Target Banking Module
              </label>
              <select
                value={targetModule}
                onChange={(e) => setTargetModule(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-slate-950 border border-slate-700 text-slate-100"
              >
                <option value="Authentication">Authentication</option>
                <option value="Money Transfer">Money Transfer</option>
                <option value="Transaction History">Transaction History</option>
                <option value="Beneficiary Management">Beneficiary Management</option>
                <option value="Account Verification">Account Verification</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              Test Input Payload (Analyzed without executing SQL)
            </label>
            <input
              type="text"
              required
              value={customPayload}
              onChange={(e) => setCustomPayload(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-slate-950 border border-slate-700 text-amber-200 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <button
            type="submit"
            disabled={running}
            className="w-full py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Analyzing Request...' : 'Run Isolated Simulation'}
          </button>
        </form>
      </div>

      {result && (
        <div
          className={`rounded-2xl border p-4 space-y-2.5 ${
            result.blocked
              ? 'bg-rose-950/35 border-rose-700/60'
              : 'bg-emerald-950/30 border-emerald-700/60'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {result.blocked ? (
                <ShieldAlert className="w-5 h-5 text-rose-400" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              )}
              <div>
                <h4 className="text-xs font-bold text-white">
                  Decision: {result.preventionResult} ({result.detectionResult})
                </h4>
                <p className="text-[11px] text-slate-300">
                  {result.simulationId} • Event {result.eventId} • Category: {result.attackCategory}
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-lg font-bold text-white">{result.riskScore}</span>
              <span className="text-xs text-slate-400">/100</span>
              <p className="text-[10px] font-bold text-slate-300">{result.severity}</p>
            </div>
          </div>

          <p className="text-xs text-slate-200 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            {result.explanation}
          </p>

          {result.detectedPatterns.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {result.detectedPatterns.map((p, i) => (
                <span
                  key={i}
                  className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/30"
                >
                  {p}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Recent Simulation Runs */}
      {history.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 text-xs font-bold text-slate-300">
            Simulation History
          </div>
          <div className="divide-y divide-slate-800/80 text-xs max-h-56 overflow-y-auto">
            {history.map((h) => (
              <div key={h.simulation_id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-200 truncate">{h.payload_label}</p>
                  <p className="text-[11px] text-slate-400">
                    {h.target_module} • {h.attack_category}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      h.risk_score >= 60
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {h.risk_score}/100 • {h.prevention_result}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
