import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ShieldAlert,
  Send,
  UserCheck,
  SearchCheck,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { BankAccountInfo, BeneficiaryRecord } from '../../types';

interface MoneyTransferTabProps {
  account: BankAccountInfo | null;
  preselectedReceiver?: { accountNumber: string; name: string } | null;
  onTransferComplete: () => void;
}

function generateIdempotencyKey() {
  return `IDEM-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function MoneyTransferTab({
  account,
  preselectedReceiver,
  onTransferComplete,
}: MoneyTransferTabProps) {
  const [transferRail, setTransferRail] = useState<'IMPS' | 'NEFT' | 'RTGS'>('IMPS');
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryRecord[]>([]);
  const [receiverAccountNumber, setReceiverAccountNumber] = useState('');
  const [verifiedHolderName, setVerifiedHolderName] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedMeta, setBlockedMeta] = useState<{ eventId?: string; riskScore?: number } | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    transactionRef: string;
    newBalance: number;
    receiverName: string;
  } | null>(null);

  useEffect(() => {
    apiRequest<{ success: boolean; beneficiaries: BeneficiaryRecord[] }>('/banking/beneficiaries')
      .then((res) => setBeneficiaries(res.beneficiaries))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (preselectedReceiver) {
      setReceiverAccountNumber(preselectedReceiver.accountNumber);
      setVerifiedHolderName(preselectedReceiver.name);
      setError(null);
    }
  }, [preselectedReceiver]);

  if (!account) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
        Loading sender account details...
      </div>
    );
  }

  async function handleVerifyReceiver() {
    if (!receiverAccountNumber.trim()) return;
    setVerifying(true);
    setError(null);
    setBlockedMeta(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        verifiedAccount: { accountHolderName: string; isSelf: boolean };
      }>('/banking/accounts/verify', {
        method: 'POST',
        body: JSON.stringify({ accountNumber: receiverAccountNumber.trim() }),
      });
      if (res.verifiedAccount.isSelf) {
        setError('Cannot transfer to your own account.');
        setVerifiedHolderName('');
      } else {
        setVerifiedHolderName(res.verifiedAccount.accountHolderName);
      }
    } catch (err) {
      const eObj = err as Error & { data?: { blocked?: boolean; eventId?: string; riskScore?: number } };
      setVerifiedHolderName('');
      setError(eObj.message || 'Account verification failed.');
      if (eObj.data?.blocked) {
        setBlockedMeta({ eventId: eObj.data.eventId, riskScore: eObj.data.riskScore });
      }
    } finally {
      setVerifying(false);
    }
  }

  function handleOpenConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBlockedMeta(null);
    setSuccessInfo(null);
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid positive transfer amount.');
      return;
    }
    if (account && num > account.balance) {
      setError('Insufficient available balance.');
      return;
    }
    setShowConfirmModal(true);
  }

  async function handleConfirmTransfer() {
    setSubmitting(true);
    setError(null);
    setBlockedMeta(null);

    try {
      const res = await apiRequest<{
        success: boolean;
        message: string;
        transfer: { transactionRef: string; newBalance: number; receiverName: string };
      }>('/banking/transfer', {
        method: 'POST',
        headers: { 'X-Idempotency-Key': idempotencyKey },
        body: JSON.stringify({
          receiverAccountNumber: receiverAccountNumber.trim(),
          amount: Number(amount),
          description: `[${transferRail}] ${description.trim()}`,
          idempotencyKey,
        }),
      });
      setSuccessInfo({
        message: res.message,
        transactionRef: res.transfer.transactionRef,
        newBalance: res.transfer.newBalance,
        receiverName: res.transfer.receiverName,
      });
      setShowConfirmModal(false);
      setAmount('');
      setDescription('');
      setIdempotencyKey(generateIdempotencyKey());
      onTransferComplete();
    } catch (err) {
      const eObj = err as Error & { data?: { blocked?: boolean; eventId?: string; riskScore?: number } };
      setShowConfirmModal(false);
      setError(eObj.message || 'Transfer failed.');
      if (eObj.data?.blocked) {
        setBlockedMeta({ eventId: eObj.data.eventId, riskScore: eObj.data.riskScore });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Money Transfer</h3>
            <p className="text-xs text-slate-500">
              Atomic bank transfer protected by real-time SQLi inspection &amp; idempotency
            </p>
          </div>
          <span className="text-xs font-mono font-bold bg-blue-50 text-blue-800 border border-blue-200 px-3 py-1 rounded-lg">
            Bal: ₹{account.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
        </div>

        {/* Transfer Rail Selector */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'IMPS', label: 'IMPS Instant', sub: '24x7 Real-Time' },
            { id: 'NEFT', label: 'NEFT', sub: 'Standard Clearing' },
            { id: 'RTGS', label: 'RTGS', sub: 'High Value' },
          ].map((rail) => (
            <button
              key={rail.id}
              type="button"
              onClick={() => setTransferRail(rail.id as 'IMPS' | 'NEFT' | 'RTGS')}
              className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                transferRail === rail.id
                  ? 'bg-[#0F2942] text-white border-[#0F2942]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-1 text-xs font-bold">
                <Zap className="w-3 h-3" /> {rail.label}
              </div>
              <p className={`text-[10px] ${transferRail === rail.id ? 'text-blue-200' : 'text-slate-400'}`}>
                {rail.sub}
              </p>
            </button>
          ))}
        </div>

        {successInfo && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{successInfo.message}</p>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                Ref: {successInfo.transactionRef} • Receiver: {successInfo.receiverName} • Updated Balance: ₹
                {successInfo.newBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>
        )}

        {error && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              blockedMeta
                ? 'bg-rose-50 border-rose-300 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {blockedMeta ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold">{error}</p>
              {blockedMeta && (
                <p className="text-[11px] text-rose-700 mt-0.5">
                  Event {blockedMeta.eventId} • Risk Score: {blockedMeta.riskScore}/100 • Database execution prevented
                </p>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleOpenConfirm} className="space-y-4">
          {/* Sender Account */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-500 block">From Account (Auto-selected)</span>
              <span className="font-mono font-semibold text-slate-800">
                {account.maskedAccountNumber} ({account.accountType.replace('_', ' ')})
              </span>
            </div>
            <span className="text-[11px] text-emerald-700 font-semibold">ACTIVE</span>
          </div>

          {/* Saved Beneficiary Quick Picker */}
          {beneficiaries.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Quick Select Saved Beneficiary
              </label>
              <div className="flex flex-wrap gap-1.5">
                {beneficiaries.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setReceiverAccountNumber(b.account_number);
                      setVerifiedHolderName(b.beneficiary_name);
                      setError(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      receiverAccountNumber === b.account_number
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {b.beneficiary_name} ({b.masked_account_number})
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Receiver Account + Verify */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Receiver Account Number
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={receiverAccountNumber}
                onChange={(e) => {
                  setReceiverAccountNumber(e.target.value);
                  setVerifiedHolderName('');
                }}
                placeholder="e.g. 1002456789"
                className="flex-1 px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={handleVerifyReceiver}
                disabled={verifying || !receiverAccountNumber.trim()}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <SearchCheck className="w-3.5 h-3.5" />
                {verifying ? 'Checking...' : 'Verify'}
              </button>
            </div>
            {verifiedHolderName && (
              <p className="mt-1.5 text-xs text-emerald-700 flex items-center gap-1 font-medium">
                <UserCheck className="w-3.5 h-3.5" />
                Verified Beneficiary: {verifiedHolderName}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Transfer Amount (₹)
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                max={account.dailyTransferLimit}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="5000"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              />
              <div className="flex gap-1.5 mt-1.5">
                {['500', '1000', '5000', '10000'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(preset)}
                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold text-slate-700 cursor-pointer"
                  >
                    ₹{Number(preset).toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Transaction Description
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Personal transfer"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
            <span>Idempotency Guard Key:</span>
            <code className="font-mono text-slate-700">{idempotencyKey}</code>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-xl bg-[#0F2942] hover:bg-[#173B5E] text-white text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Review &amp; Confirm {transferRail} Transfer
          </button>
        </form>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 space-y-4">
            <h4 className="text-base font-bold text-slate-900">Confirm {transferRail} Transfer</h4>
            <div className="bg-slate-50 rounded-xl p-3.5 space-y-2 text-xs border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Receiver Account</span>
                <span className="font-mono font-semibold text-slate-900">{receiverAccountNumber}</span>
              </div>
              {verifiedHolderName && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Verified Name</span>
                  <span className="font-semibold text-emerald-700">{verifiedHolderName}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Amount</span>
                <span className="font-bold text-slate-900 text-sm">
                  ₹{Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Description</span>
                <span className="text-slate-800">{description}</span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Executing this transfer runs SQL injection validation, balance checks, and an atomic database transaction.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmTransfer}
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Processing Atomic Transfer...' : 'Confirm & Send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
