'use client';

import { useEffect, useRef, useState } from 'react';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { ArrowDownToLine, RefreshCw, X } from 'lucide-react';
import {
  applyPendingUpdate,
  checkForUpdates,
  isNative,
  markLastCheck,
} from '@/lib/ota';

interface Toast {
  state: 'downloading' | 'ready' | 'error';
  version?: string;
  notes?: string;
}

export default function OtaUpdateManager() {
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!isNative()) return;

    let active = true;
    CapacitorUpdater.notifyAppReady().catch(() => {});

    const run = async () => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        const result = await checkForUpdates();
        if (!active) return;
        markLastCheck();
        if (result.state === 'ready' && result.update) {
          setToast({
            state: 'ready',
            version: result.update.version,
            notes: result.update.notes,
          });
        } else if (result.state === 'error') {
          setToast({ state: 'error' });
        }
      } finally {
        busyRef.current = false;
        if (active) setBusy(false);
      }
    };

    const timer = setTimeout(() => void run(), 3500);
    const onManualCheck = () => void run();

    window.addEventListener('goword:ota-check', onManualCheck);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('goword:ota-check', onManualCheck);
    };
  }, []);

  async function restart() {
    await applyPendingUpdate();
  }

  if (!toast) return null;

  return (
    <div className="ota-toast" role="status" aria-live="polite">
      <span className="ota-toast__icon" aria-hidden="true">
        {toast.state === 'downloading' ? (
          <ArrowDownToLine size={18} />
        ) : (
          <RefreshCw size={18} />
        )}
      </span>
      <span className="ota-toast__copy">
        <strong>
          {toast.state === 'downloading'
            ? 'Downloading update…'
            : `GoWord ${toast.version ?? ''} is ready`}
        </strong>
        {toast.state === 'ready' && toast.notes ? (
          <span>{toast.notes}</span>
        ) : toast.state === 'ready' ? (
          <span>Restart to apply the update.</span>
        ) : (
          <span>Could not check for updates.</span>
        )}
      </span>
      {toast.state === 'ready' ? (
        <button
          type="button"
          className="ota-toast__action"
          onClick={() => void restart()}
          disabled={busy}
        >
          {busy ? 'Restarting…' : 'Restart now'}
        </button>
      ) : (
        <button
          type="button"
          className="ota-toast__dismiss"
          onClick={() => setToast(null)}
          aria-label="Dismiss update message"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}