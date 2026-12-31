// components/catchUpBanner.js
export function renderCatchUpBanner({ isActive, multiplier = 2, remainingCount }) {
  if (!isActive || remainingCount <= 0) return document.createComment('catchup-banner hidden');
  const el = document.createElement('div');
  el.className = 'catchup-banner';
  el.innerHTML = `
    <span class="accent-dot" aria-hidden="true"></span>
    <div class="text">
      <strong>Catch-Up Required</strong>
      You missed yesterday. Today you must complete <span class="count">${remainingCount}</span> chapters (${multiplier}×) to protect your streak.
    </div>
  `;
  return el;
}