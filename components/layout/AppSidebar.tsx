'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Shield,
  LayoutDashboard,
  ClipboardCheck,
  History,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { authClient } from '@/lib/auth-client';

// Navigation items configuration
const navItems = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/check', label: 'New Assessment', icon: ClipboardCheck },
  { href: '/history', label: 'Assessment History', icon: History },
];

export default function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const user = session?.user as
    | { name?: string; email?: string; role?: string }
    | undefined;
  const role = user?.role ?? 'USER';
  const visibleNavItems = navItems.filter(
    (item) => !(role === 'AUDITOR' && item.href === '/check'),
  );

  async function handleLogout() {
    await authClient.signOut();
    router.push('/login');
    router.refresh();
  }

  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-sidebar text-white">
      {/* App branding */}
      <div className="flex items-center gap-3 px-6 py-6 border-b border-white/10">
        <Shield className="h-8 w-8 text-primary-light" aria-hidden="true" />
        <div>
          <h1 className="text-lg font-bold tracking-tight">WiFi Check</h1>
          <p className="text-xs text-slate-400">Understand Your Wi-Fi Security</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4" aria-label="Main navigation">
        <ul className="space-y-1">
          {visibleNavItems.map((item) => {
            const isActive =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);
            const Icon = item.icon;

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-sidebar-active text-primary-light'
                      : 'text-slate-300 hover:bg-sidebar-hover hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* User info & Footer */}
      <div className="px-4 py-4 border-t border-white/10 space-y-3">
        {user ? (
          <div className="rounded-lg bg-white/5 p-3">
            <div className="flex items-center gap-2.5">
              <UserIcon className="h-4 w-4 text-primary-light flex-shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-white">
                  {user.name || user.email}
                </p>
                <span className="inline-block mt-0.5 rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-light">
                  {role}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Keluar
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="block w-full rounded-md bg-primary px-3 py-1.5 text-center text-xs font-medium text-white hover:bg-primary/90 transition-colors"
          >
            Masuk
          </Link>
        )}
        <p className="text-xs text-slate-500 px-1">v0.3 — WiFi Check</p>
      </div>
    </aside>
  );
}
