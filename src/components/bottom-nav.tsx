'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  CalendarDays,
  History,
  LibraryBig,
  Settings2,
} from 'lucide-react';

const tabs = [
  { href: '/today', label: 'Today', icon: CalendarDays },
  { href: '/tracker', label: 'Tracker', icon: BarChart3 },
  { href: '/learns', label: 'Learns Log', icon: LibraryBig, ariaLabel: 'Learns Log' },
  { href: '/history', label: 'History', icon: History },
  { href: '/settings', label: 'Settings', icon: Settings2 },
];

export default function BottomNav() {
  const pathname = usePathname();

  const isActive = (href: string) =>
    pathname === href || (href !== '/today' && pathname?.startsWith(`${href}/`));

  return (
    <nav className="bottom-nav" aria-label="Primary">
      {tabs.map(({ href, label, icon: Icon, ariaLabel }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            className="bottom-nav__item"
            aria-current={active ? 'page' : undefined}
            aria-label={ariaLabel ?? label}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}