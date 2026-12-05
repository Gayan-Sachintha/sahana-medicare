import clsx from 'clsx';
import {
  Activity, BarChart3, Bell, Bot, BrainCircuit, CalendarCheck, CalendarDays, CalendarOff, ClipboardList, CreditCard, HandCoins, LayoutDashboard, LogOut, Menu,
  Receipt, Settings, Stethoscope, TestTubes, UserRound, Users, Wallet, X,
} from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Logo } from '../components/Logo';
import { Avatar } from '../components/ui';
import type { Role } from '../lib/types';

type Item = { to: string; label: string; icon: typeof Activity; roles: Role[]; group?: string };
const ITEMS: Item[] = [
  { to: '/staff/overview', label: 'Overview', icon: LayoutDashboard, roles: ['ADMIN'] },
  { to: '/staff/counter', label: 'Counter & Receipts', icon: Receipt, roles: ['CASHIER'] },
  { to: '/staff/doctor/today', label: 'Today', icon: CalendarCheck, roles: ['DOCTOR'] },
  { to: '/staff/opd', label: 'Live OPD queue', icon: Activity, roles: ['ADMIN', 'RECEPTIONIST'], group: 'Operations' },
  { to: '/staff/ml', label: 'Queue prediction (ML)', icon: BrainCircuit, roles: ['ADMIN'], group: 'Operations' },
  { to: '/staff/appointments', label: 'Appointments', icon: ClipboardList, roles: ['ADMIN', 'RECEPTIONIST', 'CASHIER'], group: 'Operations' },
  { to: '/staff/patients', label: 'Patients', icon: Users, roles: ['ADMIN', 'RECEPTIONIST'], group: 'Operations' },
  { to: '/staff/notifications', label: 'Notifications', icon: Bell, roles: ['ADMIN', 'RECEPTIONIST'], group: 'Operations' },
  { to: '/staff/doctors', label: 'Doctors & schedules', icon: Stethoscope, roles: ['ADMIN'], group: 'Setup' },
  { to: '/staff/leaves', label: 'Leave requests', icon: CalendarOff, roles: ['ADMIN'], group: 'Setup' },
  { to: '/staff/services', label: 'Services & fees', icon: TestTubes, roles: ['ADMIN'], group: 'Setup' },
  { to: '/staff/calendar', label: 'Calendar & closures', icon: CalendarDays, roles: ['ADMIN'], group: 'Setup' },
  { to: '/staff/chatbot', label: 'AI chatbot', icon: Bot, roles: ['ADMIN'], group: 'Setup' },
  { to: '/staff/revenue', label: 'Revenue & analytics', icon: BarChart3, roles: ['ADMIN'], group: 'Money' },
  { to: '/staff/payments', label: 'Payments', icon: CreditCard, roles: ['ADMIN'], group: 'Money' },
  { to: '/staff/payouts', label: 'Doctor payouts', icon: HandCoins, roles: ['ADMIN'], group: 'Money' },
  { to: '/staff/settings', label: 'Settings & audit', icon: Settings, roles: ['ADMIN'], group: 'Setup' },
  { to: '/staff/doctor/leave', label: 'Leave request', icon: CalendarOff, roles: ['DOCTOR'] },
  { to: '/staff/doctor/profile', label: 'My profile & schedule', icon: UserRound, roles: ['DOCTOR'] },
  { to: '/staff/doctor/payouts', label: 'My payouts', icon: Wallet, roles: ['DOCTOR'] },
];

export function homeFor(role: Role) {
  return { ADMIN: '/staff/overview', CASHIER: '/staff/counter', DOCTOR: '/staff/doctor/today', RECEPTIONIST: '/staff/opd' }[role];
}
const ROLE_LABEL: Record<Role, string> = { ADMIN: 'Hospital admin', CASHIER: 'Cashier', DOCTOR: 'Doctor', RECEPTIONIST: 'Reception' };

export function StaffLayout() {
  const { staff, logoutStaff } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  if (!staff) return null;
  const items = ITEMS.filter((i) => i.roles.includes(staff.role));
  const groups = [...new Set(items.map((i) => i.group ?? ''))];
  const name = staff.doctor ? `${staff.doctor.title} ${staff.doctor.fullName}` : staff.fullName;

  const side = (
    <div className="flex h-full flex-col bg-brand-950 text-brand-100">
      <div className="flex items-center justify-between px-5 py-5">
        <Logo dark />
        <button className="lg:hidden" onClick={() => setOpen(false)} aria-label="Close">
          <X className="size-5" />
        </button>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" onClick={() => setOpen(false)}>
        {groups.map((g) => (
          <div key={g}>
            {g && <div className="px-3 pb-1.5 text-[11px] font-bold tracking-wider text-brand-400 uppercase">{g}</div>}
            {items
              .filter((i) => (i.group ?? '') === g)
              .map((i) => (
                <NavLink key={i.to} to={i.to} className={({ isActive }) => clsx('flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition', isActive ? 'bg-white/10 text-white' : 'text-brand-200 hover:bg-white/5 hover:text-white')}>
                  <i.icon className="size-4.5" />
                  {i.label}
                </NavLink>
              ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3">
          <Avatar name={name} src={staff.doctor?.photoUrl} size={36} className="bg-white/10 text-white" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">{name}</div>
            <div className="text-xs text-brand-300">{ROLE_LABEL[staff.role]}</div>
          </div>
          <button
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-brand-300 hover:bg-white/10 hover:text-white"
            onClick={() => {
              logoutStaff();
              nav('/staff/login');
            }}
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 lg:block">{side}</aside>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="h-full w-72" onClick={(e) => e.stopPropagation()}>
            {side}
          </div>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-white px-4 lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Menu">
            <Menu className="size-5" />
          </button>
          <Logo small />
        </header>
        <main className="mx-auto max-w-[1400px] p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
