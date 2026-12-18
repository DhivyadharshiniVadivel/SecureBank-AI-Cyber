import React, { useEffect, useState } from 'react';
import { Code2, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../services/api';

interface QueryFinding {
  file: string;
  line: number;
  status: 'SECURE' | 'UNSAFE';
  patternType: string;
  snippet: string;
  recommendation: string;
}

interface QueryReport {
  scannedFiles: number;
  parameterizedQueriesCount: number;
  unsafePatternsCount: number;
  overallStatus: 'SECURE' | 'ACTION_REQUIRED';
  findings: QueryFinding[];
  comparisonExamples: {
    vulnerable: { title: string; code: string; whyUnsafe: string };
    secure: { title: string; code: string; whySecure: string };
  };
}

export function SqlAnalyzerTab() {
  const [report, setReport] = useState<QueryReport | null>(null);
  const [customCode, setCustomCode] = useState(
    `const query = "SELECT * FROM customers WHERE username='" + username + "'";`
  );
  const [snippetRes, setSnippetRes] = useState<{
    status: 'SECURE' | 'UNSAFE';
    issues: string[];
    recommendation: string;
  } | null>(null);

  async function loadReport() {
    const res = await apiRequest<{ success: boolean; report: QueryReport }>(
      '/security/query-analyzer',
      { authScope: 'none' }
    );
    setReport(res.report);
  }

  useEffect(() => {
    loadReport();
  }, []);

  async function handleAnalyzeSnippet(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiRequest<{
      success: boolean;
      result: { status: 'SECURE' | 'UNSAFE'; issues: string[]; recommendation: string };
    }>('/security/query-analyzer/snippet', {
      method: 'POST',
      authScope: 'none',
      body: JSON.stringify({ code: customCode }),
    });
    setSnippetRes(res.result);
  }

  return (
    <div className="space-y-4">
      {report && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Live Codebase SQL Query Analyzer</h3>
            </div>
            <button
              onClick={loadReport}
              className="text-xs text-slate-300 hover:text-white flex items-center gap-1 px-2 py-1 rounded bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Rescan
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
              <p className="text-lg font-bold text-white">{report.scannedFiles}</p>
              <p className="text-[10px] text-slate-400">Backend TS Files</p>
            </div>
            <div className="bg-slate-950 border border-emerald-800/40 rounded-xl p-2.5">
              <p className="text-lg font-bold text-emerald-400">{report.parameterizedQueriesCount}</p>
              <p className="text-[10px] text-slate-400">Parameterized Queries</p>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
              <p
                className={`text-lg font-bold ${
                  report.unsafePatternsCount === 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {report.unsafePatternsCount}
              </p>
              <p className="text-[10px] text-slate-400">Unsafe Concatenations</p>
            </div>
          </div>

          {/* Comparison */}
          <div className="grid grid-cols-1 gap-2.5 text-xs">
            <div className="bg-rose-950/30 border border-rose-700/50 rounded-xl p-3">
              <p className="font-bold text-rose-300 flex items-center gap-1.5">
                <XCircle className="w-3.5 h-3.5" /> {report.comparisonExamples.vulnerable.title}
              </p>
              <pre className="mt-1.5 text-[11px] font-mono text-rose-200 bg-slate-950/80 p-2 rounded-lg overflow-x-auto">
                {report.comparisonExamples.vulnerable.code}
              </pre>
              <p className="text-[11px] text-rose-200/80 mt-1">
                {report.comparisonExamples.vulnerable.whyUnsafe}
              </p>
            </div>

            <div className="bg-emerald-950/25 border border-emerald-700/50 rounded-xl p-3">
              <p className="font-bold text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> {report.comparisonExamples.secure.title}
              </p>
              <pre className="mt-1.5 text-[11px] font-mono text-emerald-200 bg-slate-950/80 p-2 rounded-lg overflow-x-auto">
                {report.comparisonExamples.secure.code}
              </pre>
              <p className="text-[11px] text-emerald-200/80 mt-1">
                {report.comparisonExamples.secure.whySecure}
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-800 bg-slate-950/60 border border-slate-800 rounded-xl max-h-48 overflow-y-auto">
            {report.findings.map((f, idx) => (
              <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-slate-300 truncate">{f.file}</span>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded font-semibold ${
                    f.status === 'SECURE'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {f.patternType}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Custom Snippet Analyzer */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <h4 className="text-xs font-bold text-white">Test Custom SQL Code Snippet</h4>
        <form onSubmit={handleAnalyzeSnippet} className="space-y-2.5">
          <textarea
            rows={3}
            value={customCode}
            onChange={(e) => setCustomCode(e.target.value)}
            className="w-full p-2.5 text-xs font-mono rounded-xl bg-slate-950 border border-slate-700 text-slate-100"
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            Analyze Query Safety
          </button>
        </form>

        {snippetRes && (
          <div
            className={`p-3 rounded-xl border text-xs ${
              snippetRes.status === 'SECURE'
                ? 'bg-emerald-950/30 border-emerald-700/60 text-emerald-200'
                : 'bg-rose-950/30 border-rose-700/60 text-rose-200'
            }`}
          >
            <p className="font-bold">Result: {snippetRes.status}</p>
            {snippetRes.issues.map((iss, i) => (
              <p key={i} className="text-[11px] mt-1">
                • {iss}
              </p>
            ))}
            <p className="text-[11px] mt-1 opacity-90">{snippetRes.recommendation}</p>
          </div>
        )}
      </div>
    </div>
  );
}
