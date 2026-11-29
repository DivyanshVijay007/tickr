import { useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Timer, Users, FolderKanban, FileText, Mail, Settings, LogOut, Menu, X, Square, Play } from 'lucide-react';
import Logo from './Logo';
import { useAuth } from '../context/AuthContext';
import { useTimer } from '../context/TimerContext';
import { formatClock } from '../utils/format';
import { Button } from './ui';

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/time', label: 'Time tracking', icon: Timer },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/invoices', label: 'Invoices', icon: FileText },
  { to: '/emails', label: 'Email activity', icon: Mail },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function Sidebar({ onNavigate }) {
  const { user, logout } = useAuth();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Logo tagline />
      </div>
      <nav className="flex-1 space-y-0.5 px-3">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive ? 'bg-indigo-50 text-indigo-700' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
              }`
            }
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-gray-100 p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
            {user?.name?.[0]?.toUpperCase() || '?'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-gray-900">{user?.name}</div>
            <div className="truncate text-xs text-gray-500">{user?.email}</div>
          </div>
          <button onClick={logout} title="Log out" className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Running timer, shown in the top bar on every page. */
function TimerBar() {
  const { running, elapsed, stop, busy } = useTimer();
  if (!running) {
    return (
      <Link to="/time" className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-100">
        <Play className="h-4 w-4" /> <span className="hidden sm:inline">No timer running - start one</span>
        <span className="sm:hidden">Start timer</span>
      </Link>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 py-1 pl-3 pr-1">
      <span className="pulse-dot h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" />
      <div className="min-w-0 text-sm leading-tight">
        <div className="flex items-center gap-1.5 font-medium text-gray-900">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: running.projectColor }} />
          <span className="truncate">{running.projectName}</span>
        </div>
        <div className="hidden truncate text-xs text-gray-500 sm:block">{running.description || running.clientName}</div>
      </div>
      <span className="tabular font-mono text-base font-semibold text-indigo-700">{formatClock(elapsed)}</span>
      <Button variant="danger" size="sm" icon={Square} loading={busy} onClick={stop}>
        Stop
      </Button>
    </div>
  );
}

export default function Layout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="flex h-full">
      {/* desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-gray-200 bg-white lg:block">
        <Sidebar />
      </aside>

      {/* mobile sidebar */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-gray-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl">
            <button className="absolute right-3 top-5 rounded-md p-1 text-gray-500 cursor-pointer" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-gray-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100 lg:hidden cursor-pointer" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex min-w-0 flex-1 justify-end">
            <TimerBar />
          </div>
        </header>
        <main key={location.pathname} className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
