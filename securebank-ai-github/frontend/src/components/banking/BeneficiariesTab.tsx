import React, { useEffect, useState } from 'react';
import { UserPlus, Trash2, Edit3, CheckCircle2, Send, AlertCircle, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { BeneficiaryRecord } from '../../types';

interface BeneficiariesTabProps {
  onSendToBeneficiary: (accountNumber: string, name: string) => void;
}

export function BeneficiariesTab({ onSendToBeneficiary }: BeneficiariesTabProps) {
  const [list, setList] = useState<BeneficiaryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [nickname, setNickname] = useState('');
  const [bankName, setBankName] = useState('SecureBank AI');

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadBeneficiaries() {
    setLoading(true);
    try {
      const res = await apiRequest<{ success: boolean; beneficiaries: BeneficiaryRecord[] }>(
        '/banking/beneficiaries'
      );
      setList(res.beneficiaries);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBeneficiaries();
  }, []);

  function resetForm() {
    setEditingId(null);
    setBeneficiaryName('');
    setAccountNumber('');
    setNickname('');
    setBankName('SecureBank AI');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      if (editingId) {
        await apiRequest(`/banking/beneficiaries/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ beneficiaryName, accountNumber, nickname, bankName }),
        });
        setSuccess('Beneficiary updated successfully.');
      } else {
        const res = await apiRequest<{ message: string }>('/banking/beneficiaries', {
          method: 'POST',
          body: JSON.stringify({ beneficiaryName, accountNumber, nickname, bankName }),
        });
        setSuccess(res.message);
      }
      resetForm();
      loadBeneficiaries();
    } catch (err) {
      setError((err as Error).message || 'Operation failed.');
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/banking/beneficiaries/${id}`, { method: 'DELETE' });
      setSuccess('Beneficiary removed.');
      loadBeneficiaries();
    } catch (err) {
      setError((err as Error).message || 'Failed to delete beneficiary.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-blue-700" />
          {editingId ? 'Edit Beneficiary' : 'Add New Beneficiary'}
        </h3>

        {error && (
          <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="mb-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={beneficiaryName}
            onChange={(e) => setBeneficiaryName(e.target.value)}
            placeholder="Beneficiary Full Name"
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <input
            type="text"
            required
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="Account Number (e.g. 1002456789)"
            className="px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="Nickname (Optional)"
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <input
            type="text"
            required
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            placeholder="Bank Name"
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0F2942] hover:bg-[#173B5E] text-white text-xs font-semibold cursor-pointer"
            >
              {editingId ? 'Save Changes' : 'Add & Verify Beneficiary'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900">Saved Beneficiaries ({list.length})</h4>
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-slate-400">Loading beneficiaries...</div>
        ) : list.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">No beneficiaries saved yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {list.map((b) => (
              <div key={b.id} className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-slate-900 truncate">{b.beneficiary_name}</p>
                    {b.is_verified && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">
                        <ShieldCheck className="w-3 h-3" /> Verified
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                    {b.masked_account_number} • {b.bank_name}
                    {b.nickname ? ` (${b.nickname})` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onSendToBeneficiary(b.account_number, b.beneficiary_name)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    Pay
                  </button>
                  <button
                    onClick={() => {
                      setEditingId(b.id);
                      setBeneficiaryName(b.beneficiary_name);
                      setAccountNumber(b.account_number);
                      setNickname(b.nickname || '');
                      setBankName(b.bank_name);
                    }}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                    title="Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(b.id)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
