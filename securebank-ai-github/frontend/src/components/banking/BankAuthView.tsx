import React, { useState } from 'react';
import { Lock, UserPlus, LogIn, ShieldAlert, AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { apiRequest, setCustomerToken } from '../../services/api';
import { CustomerUser } from '../../types';

interface BankAuthViewProps {
  onLoginSuccess: (user: CustomerUser) => void;
}

export function BankAuthView({ onLoginSuccess }: BankAuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [username, setUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accountType, setAccountType] = useState<'SAVINGS' | 'CHECKING' | 'PREMIUM_SAVINGS'>('SAVINGS');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<{
    eventId?: string;
    riskScore?: number;
    attackCategory?: string;
  } | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setBlockedInfo(null);
    setSuccessMsg(null);

    try {
      const res = await apiRequest<{
        success: boolean;
        token: string;
        user: CustomerUser;
      }>('/auth/login', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({ identifier, password }),
      });
      setCustomerToken(res.token);
      onLoginSuccess(res.user);
    } catch (err) {
      const eObj = err as Error & {
        data?: { blocked?: boolean; eventId?: string; riskScore?: number; attackCategory?: string };
      };
      setError(eObj.message || 'Login failed.');
      if (eObj.data?.blocked) {
        setBlockedInfo({
          eventId: eObj.data.eventId,
          riskScore: eObj.data.riskScore,
          attackCategory: eObj.data.attackCategory,
        });
      }
    } finally {
      setLoading(false);
    }
  }

  async function submitRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setBlockedInfo(null);
    setSuccessMsg(null);

    try {
      const res = await apiRequest<{
        success: boolean;
        message: string;
        customer: { username: string; accountNumber: string };
      }>('/auth/register', {
        method: 'POST',
        authScope: 'none',
        body: JSON.stringify({
          fullName,
          email,
          mobileNumber,
          username,
          password: regPassword,
          confirmPassword,
          accountType,
        }),
      });
      setSuccessMsg(`${res.message} Account No: ${res.customer.accountNumber}`);
      setIdentifier(res.customer.username);
      setPassword('');
      setMode('login');
    } catch (err) {
      const eObj = err as Error & {
        data?: { blocked?: boolean; eventId?: string; riskScore?: number; attackCategory?: string };
      };
      setError(eObj.message || 'Registration failed.');
      if (eObj.data?.blocked) {
        setBlockedInfo({
          eventId: eObj.data.eventId,
          riskScore: eObj.data.riskScore,
          attackCategory: eObj.data.attackCategory,
        });
      }
    } finally {
      setLoading(false);
    }
  }

  function fillDemoCustomer(user: 'aarav_demo' | 'priya_demo') {
    setMode('login');
    setIdentifier(user);
    setPassword(user === 'aarav_demo' ? 'Demo@1234' : 'Demo@5678');
    setError(null);
    setBlockedInfo(null);
  }

  function fillSqliProbe() {
    setMode('login');
    setIdentifier("admin' OR '1'='1' --");
    setPassword('anything123');
    setError(null);
    setBlockedInfo(null);
  }

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="bg-gradient-to-br from-[#0F2942] to-[#1E3A5F] text-white rounded-2xl p-5 shadow-md">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-blue-200">
            SecureBank Online Banking
          </span>
          <span className="text-[11px] bg-white/10 px-2.5 py-0.5 rounded-full text-blue-100">
            Educational Prototype
          </span>
        </div>
        <h2 className="text-xl font-bold">Welcome to Customer Banking</h2>
        <p className="text-xs text-blue-100/85 mt-1 leading-relaxed">
          Every login and registration request is inspected in real time by the SQL Injection Defense Engine on the right panel.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => fillDemoCustomer('aarav_demo')}
            className="text-xs bg-white/15 hover:bg-white/25 text-white px-2.5 py-1.5 rounded-lg transition cursor-pointer"
          >
            Demo: Aarav Nair
          </button>
          <button
            type="button"
            onClick={() => fillDemoCustomer('priya_demo')}
            className="text-xs bg-white/15 hover:bg-white/25 text-white px-2.5 py-1.5 rounded-lg transition cursor-pointer"
          >
            Demo: Priya Sharma
          </button>
          <button
            type="button"
            onClick={fillSqliProbe}
            className="text-xs bg-rose-500/25 hover:bg-rose-500/40 border border-rose-300/40 text-rose-100 px-2.5 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3 h-3" />
            Test SQLi Attack Probe
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setBlockedInfo(null);
            }}
            className={`py-3 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-[#0F2942] border-b-2 border-blue-600'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <LogIn className="w-4 h-4" />
            Customer Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
              setBlockedInfo(null);
            }}
            className={`py-3 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-[#0F2942] border-b-2 border-blue-600'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            Open Bank Account
          </button>
        </div>

        <div className="p-5">
          {successMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {error && (
            <div
              className={`mb-4 p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                blockedInfo
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {blockedInfo ? (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              )}
              <div>
                <p className="font-semibold">{error}</p>
                {blockedInfo && (
                  <p className="mt-1 text-[11px] text-rose-700">
                    Blocked Pre-Execution • Event {blockedInfo.eventId} • Category:{' '}
                    {blockedInfo.attackCategory} • Risk Score: {blockedInfo.riskScore}/100 (Check Live Monitor →)
                  </p>
                )}
              </div>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={submitLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Username or Email
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. aarav_demo or aarav.demo@securebank.local"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0F2942] hover:bg-[#163B5F] text-white text-sm font-semibold shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Authenticating...' : 'Sign In Securely'}
              </button>
            </form>
          ) : (
            <form onSubmit={submitRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Kavin Kumar"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="kavin_bank"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="kavin@example.com"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="text"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="+91-9876543210"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account Type</label>
                <select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as 'SAVINGS' | 'CHECKING' | 'PREMIUM_SAVINGS')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                >
                  <option value="SAVINGS">Savings Account (Demo Opening Balance: ₹50,000)</option>
                  <option value="CHECKING">Checking Account (Demo Opening Balance: ₹50,000)</option>
                  <option value="PREMIUM_SAVINGS">Premium Savings (Demo Opening Balance: ₹50,000)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Creating Account...' : 'Create Bank Account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
