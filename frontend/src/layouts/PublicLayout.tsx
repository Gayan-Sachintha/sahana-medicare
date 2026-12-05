import clsx from 'clsx';
import { Bot, CalendarCheck, Home, ListOrdered, LogOut, Menu, Mic, Phone, Stethoscope, User, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { LangSwitch } from '../components/LangSwitch';
import { Logo } from '../components/Logo';
import { api } from '../lib/api';

export type HospitalInfo = {
  hospitalName: string;
  hospitalPhone: string;
  hospitalEmail: string;
  hospitalAddress: string;
  serviceOpenFrom: string;
  serviceOpenTo: string;
  bookingDaysAhead: number;
  chatbotCanBook: boolean;
  voiceBookingEnabled: boolean;
  aiProvider: string;
  today: string;
};
export const useInfo = () => useQuery({ queryKey: ['info'], queryFn: () => api<HospitalInfo>('/info', { auth: 'none' }), staleTime: 300_000 });

export function PublicLayout() {
  const { t } = useTranslation();
  const { patient, logoutPatient } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const info = useInfo().data;
  const isChat = loc.pathname.startsWith('/assistant');

  const links = [
    { to: '/', label: t('nav.home'), end: true },
    { to: '/assistant', label: t('nav.assistant') },
    { to: '/doctors', label: t('nav.doctors') },
    { to: '/services', label: t('nav.services') },
    { to: '/queue', label: t('nav.queue') },
    { to: '/about', label: t('nav.about') },
    { to: '/contact', label: t('nav.contact') },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="shrink-0">
            <Logo />
          </Link>
          <nav className="ml-4 hidden flex-1 items-center gap-1 lg:flex">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => clsx('rounded-lg px-3 py-2 text-sm font-semibold', isActive ? 'text-brand-700' : 'text-muted hover:text-ink')}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LangSwitch />
            {patient ? (
              <div className="hidden items-center gap-2 sm:flex">
                <Link to="/my/bookings" className="rounded-lg px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
                  {t('nav.myBookings')}
                </Link>
                <Link to="/my/profile" className="grid size-9 place-items-center rounded-full bg-brand-50 text-brand-700" title={patient.fullName}>
                  <User className="size-4" />
                </Link>
              </div>
            ) : (
              <Link to="/signin" className="hidden rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 sm:inline-block">
                {t('common.signIn')}
              </Link>
            )}
            <button className="rounded-lg p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Menu">
              <Menu className="size-5" />
            </button>
          </div>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute top-0 right-0 h-full w-72 bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-6 flex items-center justify-between">
              <Logo small />
              <button onClick={() => setOpen(false)} aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <nav className="flex flex-col gap-1" onClick={() => setOpen(false)}>
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => clsx('rounded-lg px-3 py-2.5 text-sm font-semibold', isActive ? 'bg-brand-50 text-brand-700' : 'text-muted')}>
                  {l.label}
                </NavLink>
              ))}
              <NavLink to="/voice" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-muted">
                {t('nav.voice')}
              </NavLink>
              <div className="my-2 border-t border-line" />
              {patient ? (
                <>
                  <NavLink to="/my/bookings" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-muted">
                    {t('nav.myBookings')}
                  </NavLink>
                  <NavLink to="/my/profile" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-muted">
                    {t('nav.profile')}
                  </NavLink>
                  <button onClick={logoutPatient} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-red-600">
                    <LogOut className="size-4" /> {t('common.signOut')}
                  </button>
                </>
              ) : (
                <NavLink to="/signin" className="rounded-lg bg-brand-600 px-3 py-2.5 text-center text-sm font-semibold text-white">
                  {t('common.signIn')}
                </NavLink>
              )}
              <NavLink to="/staff/login" className="mt-2 px-3 py-2 text-xs text-subtle">
                {t('nav.staff')}
              </NavLink>
            </nav>
          </div>
        </div>
      )}

      <main className={clsx('flex-1', !isChat && 'pb-20 lg:pb-0')}>
        <Outlet />
      </main>

      {!isChat && (
        <footer className="mb-16 border-t border-line bg-brand-950 text-brand-100 lg:mb-0">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-4">
            <div className="md:col-span-2">
              <Logo dark />
              <p className="mt-4 max-w-sm text-sm text-brand-200">{t('about.lead')}</p>
              <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-white">
                <Phone className="size-4" /> {info?.hospitalPhone}
              </p>
            </div>
            <div className="flex flex-col gap-2 text-sm">
              <Link to="/doctors">{t('nav.doctors')}</Link>
              <Link to="/services">{t('nav.services')}</Link>
              <Link to="/queue">{t('nav.queue')}</Link>
              <Link to="/voice">{t('nav.voice')}</Link>
            </div>
            <div className="flex flex-col gap-2 text-sm">
              <Link to="/about">{t('nav.about')}</Link>
              <Link to="/contact">{t('nav.contact')}</Link>
              <Link to="/staff/login" className="text-brand-300">
                {t('nav.staff')}
              </Link>
              <span className="mt-2 text-xs text-brand-300">{t('contact.emergency')}</span>
            </div>
          </div>
          <div className="border-t border-white/10 py-4 text-center text-xs text-brand-300">© {new Date().getFullYear()} Sahana Hospital · {t('common.noOnlinePayment')}</div>
        </footer>
      )}

      {/* mobile tab bar */}
      {!isChat && (
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {[
            { to: '/', icon: Home, label: t('nav.home'), end: true },
            { to: '/assistant', icon: Bot, label: t('nav.assistantShort') },
            { to: '/doctors', icon: Stethoscope, label: t('nav.doctorsShort') },
            { to: '/queue', icon: ListOrdered, label: t('nav.queueShort') },
            patient ? { to: '/my/bookings', icon: CalendarCheck, label: t('nav.myBookings') } : { to: '/voice', icon: Mic, label: t('nav.voice') },
          ].map((x) => (
            <NavLink key={x.to} to={x.to} end={x.end} className={({ isActive }) => clsx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold', isActive ? 'text-brand-700' : 'text-subtle')}>
              <x.icon className="size-5" />
              <span className="max-w-full truncate px-1">{x.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
