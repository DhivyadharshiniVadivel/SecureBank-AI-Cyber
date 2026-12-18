import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Shield, UserCog, AlertCircle, LogOut } from 'lucide-react';
import { apiRequest } from '../../services/api';

interface AccountProfileResponse {
  profile: {
    customerUid: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    username: string;
    address: string;
    status: string;
    createdAt: string;
  };
  account: {
    accountNumber: string;
    maskedAccountNumber: string;
    accountType: string;
    balance: number;
    status: string;
    createdAt: string;
  };
}

interface SecurityActivityResponse {
  loginHistory: Array<{
    id: number;
    attempted_identifier: string;
    ip_address: string;
    outcome: string;
    risk_score: number;
    created_at: string;
  }>;
  recentSecurityEvents: Array<{
    event_id: string;
    banking_module: string;
    request_type: string;
    risk_score: number;
    severity: string;
    prevention_action: string;
    created_at: string;
  }>;
}

interface AccountSecurityTabProps {
  onLogout: () => void;
}

export function AccountSecurityTab({ onLogout }: AccountSecurityTabProps) {
  const [data, setData] = useState<AccountProfileResponse | null>(null);
  const [activity, setActivity] = useState<SecurityActivityResponse | null>(null);

  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [address, setAddress] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    try {
      const [acct, sec] = await Promise.all([
        apiRequest<AccountProfileResponse>('/banking/account'),
        apiRequest<SecurityActivityResponse>('/banking/security/activity'),
      ]);
      setData(acct);
      setActivity(sec);
      setFullName(acct.profile.fullName);
      setMobileNumber(acct.profile.mobileNumber);
      setAddress(acct.profile.address || '');
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleUpdateProfile(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/banking/account', {
        method: 'PUT',
        body: JSON.stringify({ fullName, mobileNumber, address }),
      });
      setMessage('Personal details updated.');
      loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/banking/security/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setMessage('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      loadAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <UserCog className="w-4 h-4 text-blue-700" />
              Account Information &amp; Personal Details
            </h3>
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout Session
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block">Account Number</span>
              <span className="font-mono font-semibold text-slate-900">{data.account.accountNumber}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Account Status</span>
              <span className="font-semibold text-emerald-700">{data.account.status}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Username</span>
              <span className="font-mono text-slate-800">{data.profile.username}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Opened On</span>
              <span className="text-slate-800">{new Date(data.account.createdAt).toLocaleDateString()}</span>
            </div>
          </div>

          <form onSubmit={handleUpdateProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mobile</label>
              <input
                type="text"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0F2942] text-white text-xs font-semibold cursor-pointer"
              >
                Update Profile
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Change Password */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-blue-700" />
          Change Password
        </h3>
        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="px-3 py-2 text-xs rounded-xl border border-slate-300"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password"
            className="px-3 py-2 text-xs rounded-xl border border-slate-300"
          />
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new"
            className="px-3 py-2 text-xs rounded-xl border border-slate-300"
          />
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              Update Password
            </button>
          </div>
        </form>
      </div>

      {/* Login History & Security Notifications */}
      {activity && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600" />
            Recent Login History &amp; Account Activity
          </h3>
          <div className="divide-y divide-slate-100 text-xs max-h-52 overflow-y-auto">
            {activity.loginHistory.map((item) => (
              <div key={item.id} className="py-2 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-800">{item.outcome}</span>
                  <span className="text-slate-400 ml-2">IP: {item.ip_address}</span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {new Date(item.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
