import { useEffect, useState } from 'react';
import { BankingPanel } from './components/banking/BankingPanel';
import { CybersecurityPanel } from './components/cybersecurity/CybersecurityPanel';
import { Header } from './components/Header';
import { useSocketEvents } from './hooks/useSocketEvents';
import { apiRequest, setAdminToken, setCustomerToken } from './services/api';
import { AdminUser, CustomerUser } from './types';

export function App() {
  const [customer, setCustomer] = useState<CustomerUser | null>(null);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [dbDriver, setDbDriver] = useState('sqlite');

  const { connected, lastEvent, lastAlert, bankingTick } = useSocketEvents(customer?.id);

  useEffect(() => {
    apiRequest<{ success: boolean; user: CustomerUser }>('/auth/me', { authScope: 'customer' })
      .then((res) => setCustomer(res.user))
      .catch(() => setCustomerToken(null));

    apiRequest<{ success: boolean; admin: AdminUser }>('/auth/admin/me', { authScope: 'admin' })
      .then((res) => setAdmin(res.admin))
      .catch(() => setAdminToken(null));

    const onCustUnauth = () => setCustomer(null);
    const onAdminUnauth = () => setAdmin(null);
    window.addEventListener('sb:customer-unauthorized', onCustUnauth);
    window.addEventListener('sb:admin-unauthorized', onAdminUnauth);
    return () => {
      window.removeEventListener('sb:customer-unauthorized', onCustUnauth);
      window.removeEventListener('sb:admin-unauthorized', onAdminUnauth);
    };
  }, []);

  async function handleCustomerLogout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST', authScope: 'customer' });
    } catch {
      // ignore
    }
    setCustomerToken(null);
    setCustomer(null);
  }

  async function handleAdminLogout() {
    try {
      await apiRequest('/auth/admin/logout', { method: 'POST', authScope: 'admin' });
    } catch {
      // ignore
    }
    setAdminToken(null);
    setAdmin(null);
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-950">
      <Header
        customer={customer}
        admin={admin}
        socketConnected={connected}
        dbDriver={dbDriver}
        onCustomerLogout={handleCustomerLogout}
        onAdminLogout={handleAdminLogout}
      />

      {/* PERMANENT 50:50 SPLIT-SCREEN LAYOUT ON DESKTOP; STACKED ON MOBILE */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 overflow-y-auto lg:overflow-hidden">
        <div className="min-h-[60vh] lg:min-h-0 lg:h-full overflow-hidden">
          <BankingPanel
            customer={customer}
            bankingTick={bankingTick}
            onLoginSuccess={setCustomer}
            onLogout={handleCustomerLogout}
          />
        </div>
        <div className="min-h-[60vh] lg:min-h-0 lg:h-full overflow-hidden">
          <CybersecurityPanel
            admin={admin}
            lastSocketEvent={lastEvent}
            lastSocketAlert={lastAlert}
            onAdminLogin={setAdmin}
            onAdminLogout={handleAdminLogout}
            onDbDriverDetected={setDbDriver}
          />
        </div>
      </main>
    </div>
  );
}

export default App;
