import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Capacitor } from '@capacitor/core';

export type OtaState =
  | 'web'
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'error';

export interface OtaUpdate {
  version: string;
  url: string;
  checksum?: string;
  size?: number;
  notes?: string;
  releasedAt?: string;
}

interface OtaPending {
  id: string;
  version: string;
  status: 'downloading' | 'ready';
  savedAt: string;
}

const PENDING_KEY = 'goword.ota.pending';
const LAST_CHECK_KEY = 'goword.ota.lastCheck';

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

export async function getNativeVersion(): Promise<string> {
  try {
    const { version } = await CapacitorUpdater.getBuiltinVersion();
    return version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function versionParts(version: string): number[] {
  return version
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0);
}

function isNewer(latest: string, current: string): boolean {
  const a = versionParts(latest);
  const b = versionParts(current);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return false;
}

function readPending(): OtaPending | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as OtaPending) : null;
  } catch {
    return null;
  }
}

function writePending(pending: OtaPending | null): void {
  try {
    if (pending) localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // Persistence is optional; the active native bundle remains authoritative.
  }
}

function resolveUrl(url: string): string {
  return new URL(url, window.location.origin).toString();
}

export async function checkForUpdates(
  options: { download?: boolean } = {},
): Promise<{ state: OtaState; update?: OtaUpdate }> {
  if (!isNative()) return { state: 'web' };

  try {
    const response = await fetch('/updates/latest.json', { cache: 'no-store' });
    if (!response.ok) return { state: 'error' };

    const update = (await response.json()) as OtaUpdate;
    if (!update?.version || !update?.url) return { state: 'error' };

    const current = await getNativeVersion();
    if (!isNewer(update.version, current)) {
      writePending(null);
      return { state: 'up-to-date' };
    }

    const pending = readPending();
    if (pending?.version === update.version && pending.status === 'ready') {
      return { state: 'ready', update };
    }

    if (options.download === false) {
      writePending({
        id: '',
        version: update.version,
        status: 'downloading',
        savedAt: new Date().toISOString(),
      });
      return { state: 'checking', update };
    }

    writePending({
      id: '',
      version: update.version,
      status: 'downloading',
      savedAt: new Date().toISOString(),
    });

    const bundle = await CapacitorUpdater.download({
      url: resolveUrl(update.url),
      version: update.version,
      checksum: update.checksum,
    });

    await CapacitorUpdater.next({ id: bundle.id });
    writePending({
      id: bundle.id,
      version: update.version,
      status: 'ready',
      savedAt: new Date().toISOString(),
    });
    return { state: 'ready', update };
  } catch {
    return { state: 'error' };
  }
}

export async function applyPendingUpdate(): Promise<boolean> {
  if (!isNative()) return false;
  const pending = readPending();
  if (!pending?.id) return false;
  try {
    await CapacitorUpdater.reload();
    return true;
  } catch {
    return false;
  }
}

export function getPendingVersion(): string | null {
  return readPending()?.version ?? null;
}

export function markLastCheck(): void {
  try {
    localStorage.setItem(LAST_CHECK_KEY, new Date().toISOString());
  } catch {
    // Ignore private-mode storage failures.
  }
}

export function hasCheckedRecently(): boolean {
  try {
    const saved = localStorage.getItem(LAST_CHECK_KEY);
    if (!saved) return false;
    return Date.now() - Number(saved) < 1000 * 60 * 60 * 6;
  } catch {
    return false;
  }
}