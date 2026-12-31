// components/syncStatusBadge.js
export function renderSyncStatusBadge({ state = 'synced', onTap }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `sync-badge ${state}`;
  el.setAttribute('aria-label', `Sync status: ${state}`);
  const dots = { synced: 'Synced', queued: 'Queued locally', syncing: 'Syncing...', offline: 'Offline' };
  el.textContent = dots[state] || 'Synced';
  el.addEventListener('click', e => { e.preventDefault(); if (onTap) onTap(state); });
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (onTap) onTap(state); } });
  return el;
}