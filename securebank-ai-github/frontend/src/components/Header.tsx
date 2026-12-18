import { ShieldCheck, Wifi, WifiOff, LogOut, UserCheck, ShieldAlert } from 'lucide-react';
import { AdminUser, CustomerUser } from '../types';

interface HeaderProps {
  customer: CustomerUser | null;
  admin: AdminUser | null;
  socketConnected: boolean;
  dbDriver: string;
  onCustomerLogout: () => void;
  onAdminLogout: () => void;
}

export function Header({
  customer,
  admin,
  socketConnected,
  dbDriver,
  onCustomerLogout,
  onAdminLogout,
}: HeaderProps) {
  return (
    <header className="h-14 shrink-0 bg-slate-950 border-b border-slate-800 px-4 flex items-center justify-between gap-3 text-slate-100">
      <div className="flex items-center gap-3 min-w-0">
        <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-blue-600 to-emerald-500 flex items-center justify-center shadow-sm shrink-0">
          <ShieldCheck className="w-5 h-5 text-white" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
              SecureBank AI
            </h1>
            <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              SQLi Defense Active
            </span>
          </div>
          <p className="text-[11px] text-slate-400 hidden sm:block truncate">
            Dual-Pane Banking &amp; Real-Time SQL Injection Prevention • DB: {dbDriver.toUpperCase()}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
            socketConnected
              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60'
              : 'bg-amber-950/60 text-amber-300 border-amber-700/60'
          }`}
          title={
            socketConnected
              ? 'Live Socket.IO telemetry stream connected'
              : 'Telemetry socket disconnected (backend protection still active)'
          }
        >
          {socketConnected ? (
            <>
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <Wifi className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">SOC Live</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Offline</span>
            </>
          )}
        </div>

        {customer && (
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1">
            <UserCheck className="w-3.5 h-3.5 text-blue-400" />
            <span className="text-xs font-medium text-slate-200 max-w-[130px] truncate">
              {customer.fullName}
            </span>
            <button
              onClick={onCustomerLogout}
              className="ml-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title="Logout from Bank Account"
            >
              <LogOut className="w-3 h-3" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        )}

        {admin && (
          <div className="flex items-center gap-2 bg-indigo-950/70 border border-indigo-700/60 rounded-lg px-2.5 py-1">
            <ShieldAlert className="w-3.5 h-3.5 text-indigo-300" />
            <span className="text-xs font-medium text-indigo-200 hidden md:inline">
              SOC: {admin.username}
            </span>
            <button
              onClick={onAdminLogout}
              className="ml-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title="SOC Admin Logout"
            >
              <LogOut className="w-3 h-3" />
              <span className="hidden sm:inline">Exit SOC</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
