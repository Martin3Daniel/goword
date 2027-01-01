'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  Clock,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';

const tabs = [
  { href: '/today', label: 'Today', icon: Sun },
  { href: '/learns', label: 'Learns Log', icon: BookOpen, ariaLabel: 'Learns Log' },
  { href: '/history', label: 'History', icon: Clock },
  { href: '/settings', label: 'Settings', icon: SlidersHorizontal },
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
            <Icon aria-hidden="true" size={22} strokeWidth={1.8} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}