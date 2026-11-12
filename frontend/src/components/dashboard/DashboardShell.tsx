import React from 'react';
import type { User } from '../../types/auth';
import { Sidebar, type DashboardTab } from './Sidebar';
import { Header } from './Header';

interface Props {
  user: User;
  activeMenu: DashboardTab;
  onSelectMenu: (tab: DashboardTab) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const DashboardShell: React.FC<Props> = ({ user, activeMenu, onSelectMenu, onLogout, children }) => (
  <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-800">
    <Sidebar user={user} activeMenu={activeMenu} onSelectMenu={onSelectMenu} onLogout={onLogout} />
    <div className="flex-1 flex flex-col min-w-0">
      <Header activeMenu={activeMenu} user={user} />
      <main className="flex-1 p-6 overflow-y-auto space-y-6">{children}</main>
    </div>
  </div>
);
