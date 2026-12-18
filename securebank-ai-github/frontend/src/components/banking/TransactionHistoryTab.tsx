import React, { useEffect, useState } from 'react';
import { Download, Search, ChevronLeft, ChevronRight, X, ShieldAlert } from 'lucide-react';
import { apiRequest, getAuthHeaders } from '../../services/api';
import { TransactionRecord } from '../../types';

export function TransactionHistoryTab() {
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState<'ALL' | 'CREDIT' | 'DEBIT'>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);

  async function fetchHistory(targetPage = page) {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(targetPage),
        limit: '8',
      });
      if (search.trim()) qs.set('search', search.trim());
      if (direction !== 'ALL') qs.set('direction', direction);
      if (fromDate) qs.set('fromDate', fromDate);
      if (toDate) qs.set('toDate', toDate);

      const res = await apiRequest<{
        success: boolean;
        transactions: TransactionRecord[];
        pagination: { totalPages: number; page: number };
      }>(`/banking/transactions?${qs.toString()}`);

      setTransactions(res.transactions);
      setTotalPages(res.pagination.totalPages);
      setPage(res.pagination.page);
    } catch (err) {
      setError((err as Error).message || 'Failed to fetch transactions.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchHistory(1);
  }, [direction]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    fetchHistory(1);
  }

  async function handleExportCsv() {
    const res = await fetch('/api/banking/transactions/export', {
      headers: getAuthHeaders('customer'),
      credentials: 'include',
    });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'securebank-statement.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Transaction History</h3>
            <p className="text-[11px] text-slate-500">
              Search inputs are inspected for SQL injection before database query execution
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="sm:col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, party, or description..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as 'ALL' | 'CREDIT' | 'DEBIT')}
            className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 bg-white"
          >
            <option value="ALL">All Types</option>
            <option value="CREDIT">Credits Only</option>
            <option value="DEBIT">Debits Only</option>
          </select>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-xl bg-[#0F2942] text-white text-xs font-semibold cursor-pointer"
          >
            Filter
          </button>
        </form>

        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-300"
            aria-label="From date"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-300"
            aria-label="To date"
          />
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2.5 px-3">Ref / Date</th>
                <th className="py-2.5 px-3">Counterparty &amp; Desc</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    Loading statement...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    No matching transactions found.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr
                    key={tx.transaction_ref}
                    onClick={() => setSelectedTx(tx)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3">
                      <p className="font-mono font-semibold text-slate-800 text-[11px]">
                        {tx.transaction_ref}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(tx.created_at).toLocaleString()}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-800">{tx.counterparty_name}</p>
                      <p className="text-[11px] text-slate-500 truncate max-w-[180px]">
                        {tx.description}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          tx.direction === 'CREDIT' ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {tx.direction === 'CREDIT' ? '+' : '-'}₹
                        {tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                      <p className="text-[10px] text-slate-400">{tx.direction}</p>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {tx.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-1">
            <button
              disabled={page <= 1}
              onClick={() => fetchHistory(page - 1)}
              className="p-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => fetchHistory(page + 1)}
              className="p-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-bold text-slate-900">Transaction Details</h4>
              <button
                onClick={() => setSelectedTx(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Transaction ID</span>
                <span className="font-mono font-semibold">{selectedTx.transaction_ref}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Type / Direction</span>
                <span className="font-semibold">
                  {selectedTx.transaction_type} ({selectedTx.direction})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Counterparty</span>
                <span className="font-semibold">{selectedTx.counterparty_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Account</span>
                <span className="font-mono">{selectedTx.masked_counterparty}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount</span>
                <span className="font-bold">
                  ₹{selectedTx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Balance After</span>
                <span className="font-semibold">
                  ₹{selectedTx.balance_after.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Description</span>
                <span>{selectedTx.description}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
