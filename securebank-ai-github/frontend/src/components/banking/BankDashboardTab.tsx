import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  History,
  PlusCircle,
  Receipt,
  Send,
  ShieldCheck,
  Users,
  Wallet,
  Check,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BankAccountInfo, BeneficiaryRecord, TransactionRecord } from '../../types';

export interface DashboardData {
  customer: { full_name: string; email: string; mobile_number: string; username: string };
  account: BankAccountInfo;
  totals: {
    totalCredit: number;
    totalDebit: number;
    totalTransactions?: number;
    dailyDebited?: number;
    beneficiaryCount?: number;
  };
  cashflow?: Array<{ day: string; credited: number; debited: number }>;
  recentTransactions: TransactionRecord[];
}

interface BankDashboardTabProps {
  data: DashboardData | null;
  beneficiaries: BeneficiaryRecord[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: 'transfer' | 'cards' | 'bills' | 'beneficiaries' | 'history' | 'account') => void;
  onQuickSendToBeneficiary: (accountNumber: string, name: string) => void;
}

export function BankDashboardTab({
  data,
  beneficiaries,
  loading,
  error,
  onRetry,
  onNavigateTab,
  onQuickSendToBeneficiary,
}: BankDashboardTabProps) {
  const [showFullAccount, setShowFullAccount] = useState(false);
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [selectedTx, setSelectedTx] = useState<TransactionRecord | null>(null);

  if (loading && !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-44 bg-slate-200 rounded-2xl" />
        <div className="grid grid-cols-3 gap-3">
          <div className="h-20 bg-slate-200 rounded-xl" />
          <div className="h-20 bg-slate-200 rounded-xl" />
          <div className="h-20 bg-slate-200 rounded-xl" />
        </div>
        <div className="h-44 bg-slate-200 rounded-2xl" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-bold text-rose-700">Unable to load your banking dashboard</p>
        <p className="text-xs text-slate-500">{error}</p>
        <button
          onClick={onRetry}
          className="px-4 py-2 rounded-xl bg-[#0F2942] text-white text-xs font-semibold cursor-pointer"
        >
          Retry Sync
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-700">Loading account summary...</p>
        <button
          onClick={onRetry}
          className="px-4 py-2 rounded-xl bg-[#0F2942] text-white text-xs font-semibold cursor-pointer"
        >
          Refresh Dashboard
        </button>
      </div>
    );
  }

  const { customer, account, totals, cashflow = [], recentTransactions } = data;
  const dailyUsed = totals.dailyDebited ?? 0;
  const limitPct = Math.min(100, Math.round((dailyUsed / Math.max(1, account.dailyTransferLimit)) * 100));

  function copyAccountNumber() {
    navigator.clipboard?.writeText(account.accountNumber);
    setCopiedAcct(true);
    setTimeout(() => setCopiedAcct(false), 1800);
  }

  return (
    <div className="space-y-4">
      {/* Virtual Bank Card & Primary Balance */}
      <div className="bg-gradient-to-br from-[#0B2038] via-[#123456] to-[#1D4ED8] text-white rounded-2xl p-5 shadow-md relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/5 pointer-events-none" />
        <div className="absolute -left-8 -bottom-12 w-32 h-32 rounded-full bg-blue-400/10 pointer-events-none" />

        <div className="flex items-start justify-between gap-2 relative">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-blue-200/90 font-semibold">
              Available Balance ({account.currency})
            </p>
            <h3 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
              ₹{account.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </h3>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-200 border border-emerald-300/30">
              {account.status}
            </span>
            {account.isDemoAccount && (
              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-white/15 text-blue-100">
                Simulated Demo Account
              </span>
            )}
          </div>
        </div>

        {/* Account Number + Toggle + Copy */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 bg-white/10 backdrop-blur-xs rounded-xl px-3.5 py-2.5 border border-white/15">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-4 h-4 text-blue-200" />
            <div>
              <p className="text-[10px] text-blue-200/80">Account Number</p>
              <p className="font-mono text-xs sm:text-sm font-bold tracking-wider">
                {showFullAccount ? account.accountNumber : account.maskedAccountNumber}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowFullAccount((v) => !v)}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
              title={showFullAccount ? 'Mask account number' : 'Reveal account number'}
            >
              {showFullAccount ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={copyAccountNumber}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
            >
              {copiedAcct ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
              {copiedAcct ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        {/* Account Holder & Daily Limit Utilization */}
        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <p className="text-blue-200/75 text-[11px]">Account Holder</p>
            <p className="font-semibold text-white truncate">{customer.full_name}</p>
            <p className="text-[10px] text-blue-200/80">{account.accountType.replace('_', ' ')}</p>
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-blue-200/75">Daily Limit Used</span>
              <span className="font-semibold">{limitPct}%</span>
            </div>
            <div className="h-1.5 bg-white/20 rounded-full mt-1.5 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all"
                style={{ width: `${limitPct}%` }}
              />
            </div>
            <p className="text-[10px] text-blue-200/80 mt-1">
              ₹{dailyUsed.toLocaleString('en-IN')} / ₹{account.dailyTransferLimit.toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Total Credited</span>
            <div className="h-6 w-6 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ArrowDownLeft className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-sm sm:text-base font-bold text-slate-900 mt-1">
            ₹{totals.totalCredit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Total Debited</span>
            <div className="h-6 w-6 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-sm sm:text-base font-bold text-slate-900 mt-1">
            ₹{totals.totalDebit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Activity</span>
            <div className="h-6 w-6 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </div>
          <p className="text-sm sm:text-base font-bold text-slate-900 mt-1">
            {totals.totalTransactions ?? recentTransactions.length} Txns
          </p>
          <p className="text-[10px] text-slate-400">{totals.beneficiaryCount ?? beneficiaries.length} Beneficiaries</p>
        </div>
      </div>

      {/* Quick Banking Services Grid */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Banking Services
          </h4>
          {beneficiaries.length > 0 && (
            <span className="text-[11px] text-slate-400">Quick Pay or choose a service</span>
          )}
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          <button
            onClick={() => onNavigateTab('transfer')}
            className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 transition cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="text-[11px] font-semibold">Transfer</span>
          </button>
          <button
            onClick={() => onNavigateTab('cards')}
            className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 transition cursor-pointer"
          >
            <CreditCard className="w-4 h-4" />
            <span className="text-[11px] font-semibold">Cards</span>
          </button>
          <button
            onClick={() => onNavigateTab('bills')}
            className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 transition cursor-pointer"
          >
            <Receipt className="w-4 h-4" />
            <span className="text-[11px] font-semibold">FD &amp; Bills</span>
          </button>
          <button
            onClick={() => onNavigateTab('bills')}
            className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span className="text-[11px] font-semibold">Add Funds</span>
          </button>
          <button
            onClick={() => onNavigateTab('beneficiaries')}
            className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 transition cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span className="text-[11px] font-semibold">Payees</span>
          </button>
          <button
            onClick={() => onNavigateTab('history')}
            className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 transition cursor-pointer"
          >
            <History className="w-4 h-4" />
            <span className="text-[11px] font-semibold">Passbook</span>
          </button>
        </div>

        {/* Quick Send Beneficiaries Strip */}
        {beneficiaries.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-[11px] font-semibold text-slate-500 mb-2">Quick Send to Saved Payees</p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {beneficiaries.map((b) => {
                const initials = b.beneficiary_name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onQuickSendToBeneficiary(b.account_number, b.beneficiary_name)}
                    className="shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-xs transition cursor-pointer"
                  >
                    <span className="h-6 w-6 rounded-full bg-[#0F2942] text-white text-[10px] font-bold flex items-center justify-center">
                      {initials}
                    </span>
                    <span className="font-semibold text-slate-800">{b.beneficiary_name.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Cashflow Chart from Database */}
      {cashflow.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Account Cashflow (Credits vs Debits)
            </h4>
            <span className="text-[10px] text-slate-400">Live DB Ledger</span>
          </div>
          <div className="h-36">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cashflow}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fill: '#64748b', fontSize: 10 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
                <Tooltip
                  formatter={(value: number) => `₹${Number(value).toLocaleString('en-IN')}`}
                  contentStyle={{ borderRadius: '10px', fontSize: '12px' }}
                />
                <Bar dataKey="credited" name="Credited" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="debited" name="Debited" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Recent Transactions */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#0F2942]" />
            <h4 className="text-sm font-bold text-slate-800">Recent Transactions</h4>
          </div>
          <button
            onClick={() => onNavigateTab('history')}
            className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            Full Statement →
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No transactions recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentTransactions.map((tx) => (
              <div
                key={tx.transaction_ref}
                onClick={() => setSelectedTx(tx)}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
                      tx.direction === 'CREDIT'
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-rose-50 text-rose-600'
                    }`}
                  >
                    {tx.direction === 'CREDIT' ? (
                      <ArrowDownLeft className="w-4 h-4" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {tx.counterparty_name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {tx.description} • {tx.transaction_ref}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`text-xs font-bold ${
                      tx.direction === 'CREDIT' ? 'text-emerald-600' : 'text-slate-900'
                    }`}
                  >
                    {tx.direction === 'CREDIT' ? '+' : '-'}₹
                    {tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Bal: ₹{tx.balance_after.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Receipt Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Transaction Receipt</h4>
              <button
                onClick={() => setSelectedTx(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Reference ID</span>
                <span className="font-mono font-bold">{selectedTx.transaction_ref}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Party</span>
                <span className="font-semibold">{selectedTx.counterparty_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Amount</span>
                <span className="font-bold">
                  {selectedTx.direction === 'CREDIT' ? '+' : '-'}₹
                  {selectedTx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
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
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-semibold text-emerald-700">{selectedTx.status}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
