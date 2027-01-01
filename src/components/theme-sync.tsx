'use client';

import { useEffect } from 'react';
import { applyTheme, type ThemeMode } from '@/lib/theme';

export function ThemeSync({ theme }: { theme: ThemeMode | string | undefined }) {
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  return null;
}