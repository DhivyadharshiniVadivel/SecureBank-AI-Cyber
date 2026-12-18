import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Send,
  Users,
  History,
  Settings,
  Building2,
  RefreshCw,
  Receipt,
  LogOut,
  CreditCard,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { BeneficiaryRecord, CustomerUser } from '../../types';
import { AccountSecurityTab } from './AccountSecurityTab';
import { BankAuthView } from './BankAuthView';
import { BankDashboardTab, DashboardData } from './BankDashboardTab';
import { BeneficiariesTab } from './BeneficiariesTab';
import { BillsAndDepositTab } from './BillsAndDepositTab';
import { CardsTab } from './CardsTab';
import { MoneyTransferTab } from './MoneyTransferTab';
import { TransactionHistoryTab } from './TransactionHistoryTab';

type BankTab = 'dashboard' | 'transfer' | 'cards' | 'bills' | 'beneficiaries' | 'history' | 'account';

interface DashboardResponse {
  success: boolean;
  dashboard: DashboardData;
}

interface BankingPanelProps {
  customer: CustomerUser | null;
  bankingTick: number;
  onLoginSuccess: (user: CustomerUser) => void;
  onLogout: () => void;
}

export function BankingPanel({
  customer,
  bankingTick,
  onLoginSuccess,
  onLogout,
}: BankingPanelProps) {
  const [activeTab, setActiveTab] = useState<BankTab>('dashboard');
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryRecord[]>([]);
  const [loadingDash, setLoadingDash] = useState(false);
  const [dashError, setDashError] = useState<string | null>(null);
  const [preselectedReceiver, setPreselectedReceiver] = useState<{
    accountNumber: string;
    name: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!customer) {
      setDashboardData(null);
      setBeneficiaries([]);
      setDashError(null);
      return;
    }
    setLoadingDash(true);
    setDashError(null);
    try {
      const [dashRes, benRes] = await Promise.all([
        apiRequest<DashboardResponse>('/banking/dashboard'),
        apiRequest<{ success: boolean; beneficiaries: BeneficiaryRecord[] }>('/banking/beneficiaries'),
      ]);
      setDashboardData(dashRes.dashboard);
      setBeneficiaries(benRes.beneficiaries);
    } catch (err) {
      setDashError((err as Error).message || 'Could not reach banking server.');
    } finally {
      setLoadingDash(false);
    }
  }, [customer]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, bankingTick]);

  function renderAuthenticatedTab() {
    switch (activeTab) {
      case 'dashboard':
        return (
          <BankDashboardTab
            data={dashboardData}
            beneficiaries={beneficiaries}
            loading={loadingDash}
            error={dashError}
            onRetry={loadDashboard}
            onNavigateTab={(t) => setActiveTab(t)}
            onQuickSendToBeneficiary={(accountNumber, name) => {
              setPreselectedReceiver({ accountNumber, name });
              setActiveTab('transfer');
            }}
          />
        );
      case 'transfer':
        return (
          <MoneyTransferTab
            account={dashboardData?.account ?? null}
            preselectedReceiver={preselectedReceiver}
            onTransferComplete={loadDashboard}
          />
        );
      case 'cards':
        return <CardsTab />;
      case 'bills':
        return dashboardData ? (
          <BillsAndDepositTab
            account={dashboardData.account}
            onBalanceUpdated={loadDashboard}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
            Loading account details...
          </div>
        );
      case 'beneficiaries':
        return (
          <BeneficiariesTab
            onSendToBeneficiary={(accountNumber, name) => {
              setPreselectedReceiver({ accountNumber, name });
              setActiveTab('transfer');
            }}
          />
        );
      case 'history':
        return <TransactionHistoryTab />;
      case 'account':
        return <AccountSecurityTab onLogout={onLogout} />;
    }
  }

  return (
    <section className="flex flex-col h-full bg-slate-50 text-slate-900 border-r border-slate-300/80 min-h-0">
      {/* Left Panel Heading */}
      <div className="px-4 sm:px-5 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-[#0F2942] text-white flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#0F2942] leading-tight truncate">
              Bank Activity
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {customer ? `${customer.fullName} • Online Banking` : 'Customer Online Banking System'}
            </p>
          </div>
        </div>

        {customer && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={loadDashboard}
              className="text-xs text-slate-600 hover:text-blue-700 flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
              title="Refresh Account Balance"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
            <button
              onClick={onLogout}
              className="text-xs text-rose-700 hover:bg-rose-100 flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 font-semibold cursor-pointer"
              title="Logout from Banking Account"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        )}
      </div>

      {/* Sub-navigation when authenticated */}
      {customer && (
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
            { id: 'transfer', label: 'Transfer', icon: Send },
            { id: 'cards', label: 'Cards', icon: CreditCard },
            { id: 'bills', label: 'FD & Bills', icon: Receipt },
            { id: 'beneficiaries', label: 'Payees', icon: Users },
            { id: 'history', label: 'Passbook', icon: History },
            { id: 'account', label: 'Security', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as BankTab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#0F2942] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Independent Scrollable Banking Workspace */}
      <div className="flex-1 overflow-y-auto scroll-light p-4 sm:p-5">
        {!customer ? (
          <BankAuthView
            onLoginSuccess={(u) => {
              setActiveTab('dashboard');
              onLoginSuccess(u);
            }}
          />
        ) : (
          renderAuthenticatedTab()
        )}
      </div>
    </section>
  );
}
