import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  Flame,
  Landmark,
  Lightbulb,
  PlusCircle,
  Receipt,
  ShieldAlert,
  Smartphone,
  Wifi,
  CreditCard,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { BankAccountInfo } from '../../types';

interface FixedDepositItem {
  id: number;
  fd_ref: string;
  principal_amount: number;
  interest_rate: number;
  tenure_months: number;
  maturity_amount: number;
  status: 'ACTIVE' | 'CLOSED';
  maturity_date: string;
}

interface BillsAndDepositTabProps {
  account: BankAccountInfo;
  onBalanceUpdated: () => void;
}

const BILLERS: Array<{
  category: 'ELECTRICITY' | 'MOBILE_RECHARGE' | 'BROADBAND' | 'WATER' | 'CREDIT_CARD';
  label: string;
  defaultBiller: string;
  placeholderRef: string;
  icon: typeof Lightbulb;
}> = [
  {
    category: 'ELECTRICITY',
    label: 'Electricity',
    defaultBiller: 'TANGEDCO Power Grid',
    placeholderRef: 'EB-09441238',
    icon: Lightbulb,
  },
  {
    category: 'MOBILE_RECHARGE',
    label: 'Mobile',
    defaultBiller: 'Airtel / Jio Prepaid',
    placeholderRef: '9840011223',
    icon: Smartphone,
  },
  {
    category: 'BROADBAND',
    label: 'Broadband',
    defaultBiller: 'ACT Fibernet',
    placeholderRef: 'ACT-772190',
    icon: Wifi,
  },
  {
    category: 'WATER',
    label: 'Water Tax',
    defaultBiller: 'Metro Water Board',
    placeholderRef: 'MW-331098',
    icon: Droplets,
  },
  {
    category: 'CREDIT_CARD',
    label: 'Credit Card',
    defaultBiller: 'SecureBank Platinum Card',
    placeholderRef: '4532-XXXX-8812',
    icon: CreditCard,
  },
];

export function BillsAndDepositTab({ account, onBalanceUpdated }: BillsAndDepositTabProps) {
  // Bill Pay state
  const [billerCategory, setBillerCategory] = useState<
    'ELECTRICITY' | 'MOBILE_RECHARGE' | 'BROADBAND' | 'WATER' | 'CREDIT_CARD'
  >('ELECTRICITY');
  const [billerName, setBillerName] = useState('TANGEDCO Power Grid');
  const [consumerNumber, setConsumerNumber] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [payingBill, setPayingBill] = useState(false);

  // Demo Deposit state
  const [depositAmount, setDepositAmount] = useState('10000');
  const [sourceLabel, setSourceLabel] = useState('Instant Demo Salary Credit');
  const [depositing, setDepositing] = useState(false);

  // Fixed Deposit state
  const [fds, setFds] = useState<FixedDepositItem[]>([]);
  const [fdPrincipal, setFdPrincipal] = useState('10000');
  const [fdTenure, setFdTenure] = useState(12);
  const [bookingFd, setBookingFd] = useState(false);

  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<{ eventId?: string; riskScore?: number } | null>(null);

  async function loadFds() {
    try {
      const res = await apiRequest<{ success: boolean; deposits: FixedDepositItem[] }>('/banking/deposits');
      setFds(res.deposits);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadFds();
  }, []);

  function selectBiller(cat: (typeof BILLERS)[number]) {
    setBillerCategory(cat.category);
    setBillerName(cat.defaultBiller);
    setErrorMsg(null);
    setBlockedInfo(null);
  }

  async function handlePayBill(e: React.FormEvent) {
    e.preventDefault();
    setPayingBill(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    setBlockedInfo(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        message: string;
        transactionRef: string;
      }>('/banking/bills/pay', {
        method: 'POST',
        body: JSON.stringify({
          billerCategory,
          billerName,
          consumerNumber,
          amount: Number(billAmount),
        }),
      });
      setSuccessMsg(`${res.message} (Ref: ${res.transactionRef})`);
      setConsumerNumber('');
      setBillAmount('');
      onBalanceUpdated();
    } catch (err) {
      const eObj = err as Error & { data?: { blocked?: boolean; eventId?: string; riskScore?: number } };
      setErrorMsg(eObj.message || 'Bill payment failed.');
      if (eObj.data?.blocked) {
        setBlockedInfo({ eventId: eObj.data.eventId, riskScore: eObj.data.riskScore });
      }
    } finally {
      setPayingBill(false);
    }
  }

  async function handleDeposit(e: React.FormEvent) {
    e.preventDefault();
    setDepositing(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    setBlockedInfo(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        message: string;
        transactionRef: string;
      }>('/banking/deposit', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(depositAmount),
          sourceLabel,
        }),
      });
      setSuccessMsg(`${res.message} (Ref: ${res.transactionRef})`);
      onBalanceUpdated();
    } catch (err) {
      const eObj = err as Error & { data?: { blocked?: boolean; eventId?: string; riskScore?: number } };
      setErrorMsg(eObj.message || 'Deposit failed.');
      if (eObj.data?.blocked) {
        setBlockedInfo({ eventId: eObj.data.eventId, riskScore: eObj.data.riskScore });
      }
    } finally {
      setDepositing(false);
    }
  }

  async function handleBookFd(e: React.FormEvent) {
    e.preventDefault();
    setBookingFd(true);
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>('/banking/deposits', {
        method: 'POST',
        body: JSON.stringify({
          principalAmount: Number(fdPrincipal),
          tenureMonths: Number(fdTenure),
        }),
      });
      setSuccessMsg(res.message);
      await loadFds();
      onBalanceUpdated();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Failed to open Fixed Deposit.');
    } finally {
      setBookingFd(false);
    }
  }

  async function handleRedeemFd(fdId: number) {
    setSuccessMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>(
        `/banking/deposits/${fdId}/close`,
        { method: 'POST' }
      );
      setSuccessMsg(res.message);
      await loadFds();
      onBalanceUpdated();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Failed to close Fixed Deposit.');
    }
  }

  const estRate = fdTenure >= 24 ? 7.5 : fdTenure >= 12 ? 7.25 : fdTenure >= 6 ? 6.75 : 6.25;
  const estMaturity = Math.round(
    Number(fdPrincipal || 0) + Number(fdPrincipal || 0) * (estRate / 100) * (fdTenure / 12)
  );

  const activeBillerMeta = BILLERS.find((b) => b.category === billerCategory) || BILLERS[0];

  return (
    <div className="space-y-5">
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span className="font-medium">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2 ${
            blockedInfo
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {blockedInfo ? (
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-semibold">{errorMsg}</p>
            {blockedInfo && (
              <p className="text-[11px] text-rose-700 mt-0.5">
                Event {blockedInfo.eventId} • Risk Score: {blockedInfo.riskScore}/100
              </p>
            )}
          </div>
        </div>
      )}

      {/* Utility Bill Payments */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Utility &amp; Bill Payments</h3>
              <p className="text-[11px] text-slate-500">
                Available Balance: ₹{account.balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            BBPS Secured
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {BILLERS.map((b) => {
            const Icon = b.icon;
            const active = billerCategory === b.category;
            return (
              <button
                key={b.category}
                type="button"
                onClick={() => selectBiller(b)}
                className={`p-2 rounded-xl border text-center flex flex-col items-center gap-1 transition cursor-pointer ${
                  active
                    ? 'bg-[#0F2942] text-white border-[#0F2942]'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[10px] font-semibold truncate w-full">{b.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handlePayBill} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Biller / Provider Name
              </label>
              <input
                type="text"
                required
                value={billerName}
                onChange={(e) => setBillerName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Consumer / Subscriber ID
              </label>
              <input
                type="text"
                required
                value={consumerNumber}
                onChange={(e) => setConsumerNumber(e.target.value)}
                placeholder={activeBillerMeta.placeholderRef}
                className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Bill Amount (₹)
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                max={account.balance}
                value={billAmount}
                onChange={(e) => setBillAmount(e.target.value)}
                placeholder="1450"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>

            <button
              type="submit"
              disabled={payingBill}
              className="py-2 px-4 rounded-xl bg-[#0F2942] hover:bg-[#173A5C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {payingBill ? 'Processing Payment...' : 'Pay Bill Securely'}
            </button>
          </div>
        </form>
      </div>

      {/* Add Demo Funds (Simulated Self-Deposit) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <PlusCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Add Demo Funds (Simulated Deposit)</h3>
              <p className="text-[11px] text-slate-500">
                Top up your prototype account balance with simulated funds
              </p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
            Demo Only
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['2500', '5000', '10000', '25000'].map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => setDepositAmount(amt)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                depositAmount === amt
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              +₹{Number(amt).toLocaleString('en-IN')}
            </button>
          ))}
        </div>

        <form onSubmit={handleDeposit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Amount (₹)</label>
            <input
              type="number"
              required
              min="1"
              max="100000"
              step="0.01"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Source Label</label>
            <input
              type="text"
              required
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <button
            type="submit"
            disabled={depositing}
            className="py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Flame className="w-3.5 h-3.5" />
            {depositing ? 'Crediting...' : 'Credit Demo Funds'}
          </button>
        </form>
      </div>

      {/* Fixed Deposits (Open & Redeem) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Landmark className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Fixed Deposits (Up to 7.50% p.a.)</h3>
              <p className="text-[11px] text-slate-500">
                Book an instant term deposit or redeem anytime back to savings
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleBookFd} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Principal (Min ₹5,000)
            </label>
            <input
              type="number"
              required
              min="5000"
              max={account.balance}
              value={fdPrincipal}
              onChange={(e) => setFdPrincipal(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Tenure ({estRate}% p.a.)
            </label>
            <select
              value={fdTenure}
              onChange={(e) => setFdTenure(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
            >
              <option value={6}>6 Months (6.75%)</option>
              <option value={12}>12 Months (7.25%)</option>
              <option value={24}>24 Months (7.50%)</option>
              <option value={36}>36 Months (7.50%)</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={bookingFd}
            className="py-2 px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {bookingFd ? 'Booking...' : `Open FD (Mat: ₹${estMaturity.toLocaleString('en-IN')})`}
          </button>
        </form>

        {fds.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
            {fds.map((fd) => (
              <div key={fd.fd_ref} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-800">
                    {fd.fd_ref} • ₹{fd.principal_amount.toLocaleString('en-IN')} @ {fd.interest_rate}%
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {fd.tenure_months} Months • Maturity: ₹{fd.maturity_amount.toLocaleString('en-IN')} • Status:{' '}
                    <span className={fd.status === 'ACTIVE' ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                      {fd.status}
                    </span>
                  </p>
                </div>
                {fd.status === 'ACTIVE' && (
                  <button
                    type="button"
                    onClick={() => handleRedeemFd(fd.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold cursor-pointer"
                  >
                    Redeem
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
