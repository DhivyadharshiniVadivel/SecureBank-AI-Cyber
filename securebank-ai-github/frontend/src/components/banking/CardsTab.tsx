import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Globe,
  KeyRound,
  Lock,
  ShieldAlert,
  ShoppingBag,
  Snowflake,
  Wifi,
} from 'lucide-react';
import { apiRequest } from '../../services/api';

interface DebitCardItem {
  id: number;
  cardNumberMasked: string;
  cardLast4: string;
  cardHolderName: string;
  expiry: string;
  cardNetwork: string;
  status: 'ACTIVE' | 'FROZEN';
  dailyLimit: number;
  onlineEnabled: boolean;
  internationalEnabled: boolean;
  contactlessEnabled: boolean;
  pinSet: boolean;
}

export function CardsTab() {
  const [cards, setCards] = useState<DebitCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pinInput, setPinInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadCards() {
    setLoading(true);
    try {
      const res = await apiRequest<{ success: boolean; cards: DebitCardItem[] }>('/banking/cards');
      setCards(res.cards);
    } catch (err) {
      setError((err as Error).message || 'Unable to load cards.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCards();
  }, []);

  async function updateControls(cardId: number, patch: Record<string, unknown>) {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>(
        `/banking/cards/${cardId}/controls`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }
      );
      setMessage(res.message);
      await loadCards();
    } catch (err) {
      setError((err as Error).message || 'Failed to update card controls.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSetPin(e: React.FormEvent, cardId: number) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ success: boolean; message: string }>(
        `/banking/cards/${cardId}/pin`,
        {
          method: 'POST',
          body: JSON.stringify({ pin: pinInput }),
        }
      );
      setMessage(res.message);
      setPinInput('');
      await loadCards();
    } catch (err) {
      setError((err as Error).message || 'Failed to update PIN.');
    } finally {
      setSaving(false);
    }
  }

  if (loading && cards.length === 0) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-44 bg-slate-200 rounded-2xl" />
        <div className="h-36 bg-slate-200 rounded-2xl" />
      </div>
    );
  }

  const card = cards[0];
  if (!card) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
        No debit cards linked to this account yet.
      </div>
    );
  }

  const isFrozen = card.status === 'FROZEN';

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
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Virtual Platinum Debit Card Visual */}
      <div
        className={`rounded-2xl p-5 text-white shadow-lg relative overflow-hidden transition-all ${
          isFrozen
            ? 'bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900'
            : 'bg-gradient-to-br from-[#0A1F38] via-[#133A63] to-[#2563EB]'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-blue-200" />
            <span className="text-xs font-bold tracking-wider uppercase text-blue-100">
              SecureBank {card.cardNetwork.replace('_', ' ')}
            </span>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
              isFrozen
                ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
            }`}
          >
            {isFrozen ? 'FROZEN' : 'ACTIVE'}
          </span>
        </div>

        <div className="my-5">
          <p className="font-mono text-lg sm:text-xl font-bold tracking-widest">
            {card.cardNumberMasked}
          </p>
        </div>

        <div className="flex items-end justify-between text-xs">
          <div>
            <p className="text-[10px] text-blue-200/75 uppercase">Card Holder</p>
            <p className="font-semibold tracking-wide">{card.cardHolderName}</p>
          </div>
          <div>
            <p className="text-[10px] text-blue-200/75 uppercase">Valid Thru</p>
            <p className="font-mono font-semibold">{card.expiry}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-blue-200/75 uppercase">Daily Limit</p>
            <p className="font-bold">₹{card.dailyLimit.toLocaleString('en-IN')}</p>
          </div>
        </div>
      </div>

      {/* Card Security Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Card Security &amp; Channel Controls</h3>
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              updateControls(card.id, { status: isFrozen ? 'ACTIVE' : 'FROZEN' })
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              isFrozen
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
            }`}
          >
            <Snowflake className="w-3.5 h-3.5" />
            {isFrozen ? 'Unfreeze Card' : 'Freeze Card'}
          </button>
        </div>

        <div className="divide-y divide-slate-100 text-xs">
          <div className="py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="w-4 h-4 text-blue-600" />
              <div>
                <p className="font-semibold text-slate-800">Online &amp; E-Commerce Payments</p>
                <p className="text-[11px] text-slate-500">Allow web &amp; app merchant transactions</p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => updateControls(card.id, { onlineEnabled: !card.onlineEnabled })}
              className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                card.onlineEnabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {card.onlineEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-indigo-600" />
              <div>
                <p className="font-semibold text-slate-800">International Usage</p>
                <p className="text-[11px] text-slate-500">Allow foreign currency &amp; overseas POS</p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                updateControls(card.id, { internationalEnabled: !card.internationalEnabled })
              }
              className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                card.internationalEnabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {card.internationalEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Wifi className="w-4 h-4 text-emerald-600" />
              <div>
                <p className="font-semibold text-slate-800">Contactless Tap &amp; Pay (NFC)</p>
                <p className="text-[11px] text-slate-500">Tap without PIN up to ₹5,000</p>
              </div>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                updateControls(card.id, { contactlessEnabled: !card.contactlessEnabled })
              }
              className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                card.contactlessEnabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {card.contactlessEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Daily Spend Limit Selector */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Daily Spend &amp; ATM Limit</span>
            <span className="font-mono font-bold text-blue-700">
              ₹{card.dailyLimit.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[25000, 50000, 100000, 200000].map((lim) => (
              <button
                key={lim}
                type="button"
                disabled={saving}
                onClick={() => updateControls(card.id, { dailyLimit: lim })}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                  card.dailyLimit === lim
                    ? 'bg-[#0F2942] text-white border-[#0F2942]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                ₹{lim.toLocaleString('en-IN')}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Set / Reset ATM PIN */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-700" />
            {card.pinSet ? 'Change 4-Digit Card PIN' : 'Set 4-Digit Card PIN'}
          </h4>
          <span className="text-[11px] flex items-center gap-1 text-emerald-700 font-semibold">
            <Lock className="w-3 h-3" /> {card.pinSet ? 'PIN Active' : 'PIN Not Set'}
          </span>
        </div>

        <form onSubmit={(e) => handleSetPin(e, card.id)} className="flex gap-2">
          <input
            type="password"
            required
            maxLength={4}
            pattern="\d{4}"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="Enter 4-digit PIN"
            className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border border-slate-300"
          />
          <button
            type="submit"
            disabled={saving || pinInput.length !== 4}
            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Update PIN
          </button>
        </form>
      </div>
    </div>
  );
}
