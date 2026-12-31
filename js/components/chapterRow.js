// components/chapterRow.js — Milestone-style reading assignment card.
export function renderChapterRow({
  step,
  logId,
  bookChapterRef,
  isCatchUp = false,
  status = 'pending',
  onToggle,
  onOpen
}) {
  const el = document.createElement('div');
  el.className = `chapter-card milestone ${status === 'completed' ? 'completed' : ''} ${isCatchUp ? 'catchup' : ''}`;
  el.dataset.logId = logId;
  const done = status === 'completed';
  const stepNum = step !== undefined ? step : '';

  el.innerHTML = `
    <div class="check-box" role="checkbox" aria-checked="${done}" tabindex="0" aria-label="Mark ${bookChapterRef} as read">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>
    </div>
    <div class="step-num">${stepNum}</div>
    <div class="chapter-meta">
      <div class="chapter-ref">${escapeHtml(bookChapterRef)}</div>
      <div class="chapter-sub">${done ? 'Completed' : 'Reading assignment'}</div>
    </div>
    <div class="chapter-actions">
      ${done ? `
        <button class="action-link" data-action="re-read" title="Re-read ${bookChapterRef}">Re-read</button>
      ` : `
        <button class="action-link" data-action="read-now" title="Read ${bookChapterRef} now">Read Now</button>
      `}
      <div class="chapter-arrow" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
      </div>
    </div>
  `;

  const checkBox = el.querySelector('.check-box');
  const arrow = el.querySelector('.chapter-arrow');
  const actions = el.querySelector('.chapter-actions');

  checkBox.addEventListener('click', e => {
    e.stopPropagation();
    if (onToggle) onToggle(logId, !done);
  });
  checkBox.addEventListener('keydown', e => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (onToggle) onToggle(logId, !done);
    }
  });

  actions.addEventListener('click', e => {
    const btn = e.target.closest('.action-link');
    if (!btn) return;
    e.stopPropagation();
    if (btn.dataset.action === 're-read' && onOpen) {
      onOpen(logId, bookChapterRef);
    } else if (btn.dataset.action === 'read-now' && onOpen) {
      onOpen(logId, bookChapterRef);
    }
  });

  el.addEventListener('click', e => {
    if (e.target.closest('.check-box')) return;
    if (e.target.closest('.action-link')) return;
    if (e.target.closest('.chapter-arrow')) return;
    if (onOpen) onOpen(logId, bookChapterRef);
  });
  arrow.addEventListener('click', e => {
    e.stopPropagation();
    if (onOpen) onOpen(logId, bookChapterRef);
  });

  return el;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
