// components/streakProgressCard.js — Streak counter + visual daily progress bar + weekly strip
export function renderStreakProgressCard({ currentStreak = 0, completed = 0, target = 1 }) {
  const el = document.createElement('div');
  el.className = 'streak-card card-elevated card fade-in';

  const safeTarget = Math.max(1, Number(target) || 1);
  const safeCompleted = Math.max(0, Number(completed) || 0);
  const pct = Math.min(100, Math.round((safeCompleted / safeTarget) * 100));

  // Weekdays M..S, today highlighted
  const weekdayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const todayIdx = new Date().getDay(); // 0 = Sunday
  const weekdays = [];

  for (let i = 0; i < 7; i++) {
    const label = weekdayLabels[i];
    const isToday = i === todayIdx;
    const idx = (i + 7 - todayIdx) % 7; // reorder so today comes first-ish? Keep natural order.
    const dayIdx = (todayIdx + i) % 7;
    weekdays.push({ label: weekdayLabels[dayIdx], isToday: dayIdx === todayIdx });
  }

  el.innerHTML = `
    <div class="streak-top">
      <div class="streak-flame">
          <div class="flame-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor"><path d="M12 2c.6 4-2.6 5.6-2.6 8.4A3.6 3.6 0 0 0 13 14a3.8 3.8 0 0 1-2 3.3V22h4v-2.2c1.5-.6 2.2-1.9 2.2-3.4 0-.9-.4-1.9-1.2-2.5.9-.6 1.4-1.4 1.4-2.4 0-1.7-1.4-2.7-3-3.2-.6-.1-1.2 0-1.7.1z"/></svg>
          </div>
        <div>
          <div class="streak-number" aria-live="polite">${currentStreak}</div>
          <div class="streak-label">day streak</div>
        </div>
      </div>
      <div class="caption streak-goal-label">Daily Goal · ${safeTarget} chapter${safeTarget > 1 ? 's' : ''}</div>
    </div>

    <div class="weekly-strip" role="list" aria-label="Weekly activity">
      ${weekdays.map(d => `
        <div class="weekly-day ${d.isToday ? 'today' : ''}" role="listitem" aria-label="${d.label}">
          <div class="day-label">${d.label}</div>
          <div class="day-dot">${d.isToday ? '●' : ''}</div>
        </div>
      `).join('')}
    </div>

    <div class="progress-wrap">
      <div class="progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${safeTarget}" aria-valuenow="${safeCompleted}">
        <div class="progress-fill ${safeCompleted >= safeTarget ? 'progress-fill--done' : ''}" style="width:${pct}%"></div>
      </div>
      <div class="progress-meta">
        <span>${safeCompleted} / ${safeTarget} chapters</span>
        <span>${pct}%</span>
      </div>
    </div>
  `;
  return el;
}
