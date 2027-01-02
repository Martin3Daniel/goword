'use client';

import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, X } from 'lucide-react';

const DISMISS_KEY = 'goword.appDownload.dismissedAt';
const DISMISS_DAYS = 7;

function isMobileWeb(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.isNativePlatform()) return false;
  if (window.matchMedia('(display-mode: standalone)').matches) return false;
  const ua = navigator.userAgent || '';
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const mobileWidth = window.matchMedia('(max-width: 767px)').matches;
  return mobileUa || mobileWidth;
}

function recentlyDismissed(): boolean {
  try {
    const saved = localStorage.getItem(DISMISS_KEY);
    if (!saved) return false;
    const then = Number(saved);
    if (!Number.isFinite(then)) return false;
    return Date.now() - then < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function dismiss(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Ignore storage failures.
  }
}

export default function AppDownloadBanner() {
  const [visible, setVisible] = useState(false);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    if (!isMobileWeb()) return;
    if (recentlyDismissed()) return;
    setVisible(true);
  }, []);

  if (!visible) return null;

  return (
    <>
      <aside className="app-download-banner" role="dialog" aria-label="Download GoWord app">
        <div className="app-download-banner__icon" aria-hidden="true">
          <img src="/icon.svg" alt="" width={36} height={36} />
        </div>
        <div className="app-download-banner__copy">
          <strong className="app-download-banner__title">Get the GoWord App</strong>
          <span className="app-download-banner__subtitle">
            Faster reading, offline access &amp; daily streaks on Android.
          </span>
        </div>
        <div className="app-download-banner__actions">
          <a
            href="/downloads/goword-latest.apk"
            download="GoWord.apk"
            className="btn btn--primary btn--sm app-download-banner__download"
            onClick={() => {
              setHint(true);
              window.setTimeout(() => setHint(false), 4000);
            }}
          >
            <Download size={16} aria-hidden="true" /> Download APK
          </a>
          <button
            type="button"
            className="app-download-banner__dismiss"
            aria-label="Dismiss download prompt"
            onClick={() => {
              dismiss();
              setVisible(false);
            }}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </aside>

      {hint ? (
        <div className="app-download-banner__toast" role="status">
          Open the downloaded file to install GoWord on your device.
        </div>
      ) : null}
    </>
  );
}
