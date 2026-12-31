// app.js — GoWord app shell, bootstrap, five screens, Bible reader, onboarding,
// next-batch progression, and expandable History with copy/share.
// Local-first; preserves existing streak/progress logic and persistence.

import { db } from './db.js';
import { localDateKey, evaluateDay, ensureToday, processCompletion, isDayComplete, addDays } from './streakEngine.js';
import { advancePlan, allBooks } from './bible.js';
import { bookKeyFor } from './bibleData.js';
import { createSyncManager, createMockRemote } from './syncManager.js';
import { filterTranscript } from './voiceFilter.js';
import { renderCatchUpBanner } from './components/catchUpBanner.js';
import { renderSyncStatusBadge } from './components/syncStatusBadge.js';
import { renderStreakProgressCard } from './components/streakProgressCard.js';
import { renderChapterRow } from './components/chapterRow.js';
import { renderVoiceFilterPreview } from './components/voiceFilterPreview.js';
import { renderReader } from './components/bibleReader.js';

let topBarEl, mainRegionEl, bottomNavEl, syncBadgeEl;
let currentScreen = 'today';
let user = null;
let today = null;
let syncManager = null;
let booksIndex = null;   // { books: [{key,name,chapters}] } for names / counts
let readerState = null;  // { translation, bookKey, chapter } or null

const TAB_LABELS = { today: 'Today', tracker: 'Tracker', lens: 'Learns Log', history: 'History', settings: 'Settings' };

const TAB_ICONS = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  tracker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18c0 1.1 0 2-0.627 2.828C7.679 22 5 22 5 22c0 0-1.105 0-2.362-1.182S2 18 2 18s0-2 1.464-3.586C3.95 13.543 5 12.543 5 12.543S6.364 12 8 12c1.105 0 2 1 2 2 0 1 0 2 1 2s1-1 1-2c0-1 1-2 2-2s2 1 2 2c0 1 0 2 1 2s1-1 1-2c0-1 0-2 1-2 0 0 1 0 1-1 0 0-1-1-2-2c0 0-1-1-2-2-1-1-2-1-2-1 0 0-2-2-2-4"/></svg>',
  lens: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8 2.8l.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function goalOf(u) { return Math.max(1, Number(u.daily_goal_count) || 1); }

// Parse "Genesis 1" / "1 Samuel 3" -> { bookKey, chapter }
function parseRef(ref) {
  const m = String(ref || '').match(/^(.*?)\s+(\d+)$/);
  if (!m) return { bookKey: 'genesis', chapter: 1 };
  return { bookKey: m[1].toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/g, ''), chapter: parseInt(m[2], 10) };
}

function bookKeyIndexOf(key) { return (booksIndex?.books || []).findIndex(b => b.key === key); }

function humanBookName(key) {
  const b = (booksIndex?.books || []).find(x => x.key === key);
  return b ? b.name : key.charAt(0).toUpperCase() + key.slice(1);
}

function refForBookKey(bookKey, chapter) {
  return `${humanBookName(bookKey)} ${chapter}`;
}

function getGoalCount() { return goalOf(user); }

function todayLogs() {
  return db.getLogs().filter(l => l.user_id === user.id && l.target_date === today);
}

function todayBatchComplete() {
  const logs = todayLogs();
  const required = getGoalCount() * ((evaluateTodayCache ? evaluateTodayCache.multiplier : 1));
  return logs.length > 0 && logs.length === required && logs.every(l => l.status === 'completed');
}

// Compute the next batch (goal chapters) from plan_position.
function computeNextBatch() {
  const pos = user.plan_position || { book: 0, chapter: 1 };
  const { assigned, position } = advancePlan(pos, getGoalCount());
  return { refs: assigned, position, scheduled: addDays(today, 1) };
}

// ---------- Theme / font preference ----------
function applyTheme(theme) {
  const html = document.documentElement;
  if (theme === 'system') {
    html.dataset.theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } else {
    html.dataset.theme = theme;
  }
}

function applyFontSize(scale) {
  document.documentElement.style.setProperty('--font-scale', String(scale || 1));
}

// ---------- Bootstrap ----------
async function bootstrap() {
  user = db.getCurrentUser();
  if (!user) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    user = await db.upsertUser({
      oauth_provider_id: 'google:stub',
      email: 'reader@local',
      timezone: tz,
      daily_goal_count: 5,
      current_streak: 0,
      longest_streak: 0,
      plan_position: { book: 0, chapter: 1 },
      translation: 'kjv',
      font_scale: 1,
      theme: 'system',
      onboarded: false
    });
  }

  today = localDateKey(new Date(), user.timezone);
  const logs = db.getLogs();
  const evaluation = evaluateDay({ user, logs, today });

  if (evaluation.streak !== (user.current_streak || 0)) {
    user = await db.upsertUser({ ...user, current_streak: evaluation.streak });
  }

  const { user: nextUser, newLogs } = ensureToday({ user, logs, today });
  if (newLogs.length) {
    for (const log of newLogs) await db.upsertLog(log);
    user = await db.upsertUser(nextUser);
  }

  applyTheme(user.theme || 'system');
  applyFontSize(user.font_scale || 1);

  // Load book index once for names / counts.
  try { booksIndex = await (await import('./bibleData.js')).loadBibleIndex(); } catch { /* fallback below */ }

  if (booksIndex) {
    booksIndex = { books: allBooks().map(b => ({ key: bookKeyFor(b.name), name: b.name, chapters: b.chapters })) };
  }
}

let evaluateTodayCache = null;

// ---------- Shell ----------
function buildShell() {
  const app = document.getElementById('app');
  app.innerHTML = '';

  topBarEl = document.createElement('div');
  topBarEl.className = 'top-bar';
  const title = document.createElement('span');
  title.className = 'screen-title';
  title.textContent = 'GoWord';
  topBarEl.appendChild(title);
  syncBadgeEl = renderSyncStatusBadge({ state: 'synced', onTap: () => navigate('history') });
  topBarEl.appendChild(syncBadgeEl);
  app.appendChild(topBarEl);

  mainRegionEl = document.createElement('div');
  mainRegionEl.className = 'main-region';
  app.appendChild(mainRegionEl);

  bottomNavEl = document.createElement('div');
  bottomNavEl.className = 'bottom-nav';
  for (const tab of Object.keys(TAB_LABELS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-item' + (tab === currentScreen ? ' active' : '');
    btn.dataset.tab = tab;
    btn.setAttribute('aria-label', TAB_LABELS[tab]);
    btn.innerHTML = `${TAB_ICONS[tab] || ''}<span>${TAB_LABELS[tab]}</span>`;
    btn.addEventListener('click', () => navigate(tab));
    bottomNavEl.appendChild(btn);
  }
  app.appendChild(bottomNavEl);
}

// ---------- Navigation ----------
function navigate(screen) {
  currentScreen = screen;
  bottomNavEl.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === screen));
  const title = topBarEl.querySelector('.screen-title');
  if (title) title.textContent = TAB_LABELS[screen] || 'GoWord';
  renderCurrentScreen();
}

function renderCurrentScreen() {
  const logs = db.getLogs();
  const notes = db.getNotes();
  mainRegionEl.innerHTML = '';
  if (!user.onboarded) {
    renderOnboarding(mainRegionEl);
    return;
  }
  switch (currentScreen) {
    case 'today': renderToday(mainRegionEl, { user, today, logs, notes }); break;
    case 'tracker': renderTracker(mainRegionEl, { user, today, logs }); break;
    case 'lens': renderLearns(mainRegionEl, { user, today, logs, notes }); break;
    case 'history': renderHistory(mainRegionEl, { user, logs, notes }); break;
    case 'settings': renderSettings(mainRegionEl, { user }); break;
  }
  if (readerState) {
    renderReaderOverlay();
  }
}

function todayContext() {
  const logs = db.getLogs();
  const evaluation = evaluateDay({ user, logs, today });
  evaluateTodayCache = evaluation;
  const logsToday = todayLogs();
  const completed = logsToday.filter(l => l.status === 'completed').length;
  const target = goalOf(user) * evaluation.multiplier;
  return { logs, evaluation, todayLogs: logsToday, completed, target };
}

// ---------- Reader integration ----------
function firstPendingLog() {
  const { todayLogs: logs } = todayContext();
  const pending = logs.filter(l => l.status !== 'completed');
  return pending[0] || logs[0] || null;
}

async function openReaderForRef(bookChapterRef, translation) {
  const { bookKey, chapter } = parseRef(bookChapterRef);
  readerState = { translation: translation || (user.translation || 'kjv'), bookKey, chapter };
  renderCurrentScreen();
}

async function openReaderByPosition() {
  const log = firstPendingLog();
  if (log) {
    openReaderForRef(log.book_chapter_ref, user.translation);
  } else {
    readerState = { translation: user.translation || 'kjv', bookKey: 'genesis', chapter: 1 };
    renderCurrentScreen();
  }
}

function closeReader() {
  readerState = null;
  renderCurrentScreen();
}

async function renderReaderOverlay() {
  const existing = document.querySelector('.reader-overlay');
  if (existing) existing.remove();

  const overlay = await renderReader({
    initialTranslation: readerState.translation,
    initialBookKey: readerState.bookKey,
    initialChapter: readerState.chapter,
    onClose: closeReader,
    onMarkRead: async (bookKey, chapter, translation) => {
      await markChapterRead(bookKey, chapter, translation);
      closeReader();
      navigate(currentScreen);
    },
    onWriteLearn: (bookKey, chapter, ref) => {
      closeReader();
      navigate('lens');
    }
  });
  if (overlay) mainRegionEl.appendChild(overlay);
}

async function markChapterRead(bookKey, chapter, translation) {
  const ref = refForBookKey(bookKey, chapter);
  const now = new Date().toISOString();
  const existingLog = db.getLogs().find(l => l.book_chapter_ref === ref && l.target_date === today && l.status === 'pending');
  if (existingLog) {
    await db.upsertLog({ ...existingLog, status: 'completed', completed_at: now, sync_state: 'queued' });
  } else {
    await db.upsertLog({
      id: `log-${bookKey}-${chapter}-${today}`,
      user_id: user.id,
      book_chapter_ref: ref,
      target_date: today,
      status: 'completed',
      completed_at: now,
      is_catchup: false,
      required_multiplier: 1,
      sync_state: 'queued'
    });
  }
  const result = processCompletion({ user, logs: db.getLogs(), today });
  if (result.streakAdvanced) {
    user = await db.upsertUser(result.user);
  }
  if (syncManager) await syncManager.syncNow();
}

// ---------- Read-ahead / next batch ----------
async function startReadAhead() {
  const batch = computeNextBatch();
  const now = new Date().toISOString();
  const targetDate = batch.scheduled;
  const created = [];
  for (const ref of batch.refs) {
    const { bookKey, chapter } = parseRef(ref);
    created.push(db.upsertLog({
      id: `log-ra-${bookKey}-${chapter}-${targetDate}`,
      user_id: user.id,
      book_chapter_ref: ref,
      target_date: targetDate,
      status: 'pending',
      is_catchup: false,
      required_multiplier: 1,
      sync_state: 'queued'
    }));
  }
  await Promise.all(created);
  user = await db.upsertUser({ ...user, plan_position: batch.position });
  if (syncManager) await syncManager.syncNow();
  renderCurrentScreen();
}

// ---------- Today Screen ----------
function renderToday(root, ctx) {
  const { todayLogs: logs, evaluation, completed, target } = todayContext();
  const complete = todayBatchComplete();

  const banner = renderCatchUpBanner({ isActive: evaluation.isCatchUp && completed < target, multiplier: evaluation.multiplier, remainingCount: Math.max(0, target - completed) });
  if (banner.nodeType === 1) root.appendChild(banner);

  root.appendChild(renderStreakProgressCard({ currentStreak: evaluation.streak, completed, target }));

  if (logs.length > 0) {
    const list = document.createElement('div');
    list.className = 'chapter-list';
    logs.forEach((log, i) => {
      list.appendChild(renderChapterRow({
        step: i + 1,
        logId: log.id, bookChapterRef: log.book_chapter_ref, isCatchUp: log.is_catchup,
        status: log.status, onToggle: handleChapterToggle,
        onOpen: (logId, ref) => openReaderForRef(ref, user.translation)
      }));
    });
    root.appendChild(list);

    const actions = document.createElement('div');
    actions.className = 'gap-3';
    actions.style.marginTop = 'var(--space-3)';
    const primary = document.createElement('button');
    primary.className = 'btn btn-primary btn-block';
    primary.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>Open Today\'s Reading';
    primary.addEventListener('click', openReaderByPosition);
    const secondary = document.createElement('button');
    secondary.className = 'btn btn-outline btn-block';
    secondary.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>Write / Dictate Learn';
    secondary.addEventListener('click', () => navigate('lens'));
    actions.append(primary, secondary);
    root.appendChild(actions);

    // Next-batch CTA when today's batch is complete
    if (complete) {
      const batch = computeNextBatch();
      const card = document.createElement('div');
      card.className = 'card next-batch-card card-elevated';
      card.style.marginTop = 'var(--space-4)';
      card.innerHTML = `
        <div class="caption">Next Batch — Scheduled ${new Date(batch.scheduled).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
        <h3 style="margin:6px 0 8px;font-family:var(--font-serif);font-size:20px;color:var(--ink)">Start Next Reading</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:var(--space-3)">
          ${batch.refs.map(r => `<span style="padding:6px 10px;border-radius:8px;background:var(--surface-sunken);color:var(--ink-soft);font-size:13px;font-weight:600">${escapeHtml(r)}</span>`).join('')}
        </div>
        <div class="gap-2">
          <button class="btn btn-primary btn-block" id="read-ahead">Read Next Batch Now</button>
          <button class="btn btn-outline btn-block" id="open-next">Open ${escapeHtml(batch.refs[0])}</button>
        </div>
      `;
      root.appendChild(card);
      card.querySelector('#read-ahead').addEventListener('click', async () => {
        await startReadAhead();
      });
      card.querySelector('#open-next').addEventListener('click', () => {
        openReaderForRef(batch.refs[0], user.translation);
      });
    }

    const notes = db.getNotes({ user_id: user.id });
    if (notes.length) {
      const latest = notes.slice().sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
      const preview = document.createElement('div');
      preview.className = 'card';
      preview.style.marginTop = 'var(--space-4)';
      preview.innerHTML = `<div class="caption">Recent Learns</div><div class="wrap-safe" style="margin-top:8px;color:var(--ink-soft)">${escapeHtml((latest.filtered_text || latest.raw_transcript || '').slice(0, 220))}</div>`;
      root.appendChild(preview);
    }
  } else {
    const empty = document.createElement('div');
    empty.className = 'card card-elevated';
    empty.innerHTML = `<h2 class="section-title">Set Your Daily Goal</h2><p class="section-lead">Choose how many chapters you'd like to read each day.</p><div class="field"><label for="goal-select">Daily chapter target</label><select id="goal-select">${[1,2,3,4,5].map(v=>`<option value="${v}" ${v===(user.daily_goal_count||5)?'selected':''}>${v} chapter${v>1?'s':''}</option>`).join('')}</select></div><button class="btn btn-primary btn-block" id="goal-start" style="margin-top:16px">Start Reading</button>`;
    root.appendChild(empty);
    empty.querySelector('#goal-start').addEventListener('click', async () => {
      const goal = parseInt(empty.querySelector('#goal-select').value, 10);
      await db.upsertUser({ ...user, daily_goal_count: goal, plan_position: { book: 0, chapter: 1 } });
      location.reload();
    });
  }
}

// ---------- Tracker Screen ----------
function renderTracker(root, ctx) {
  const { todayLogs: logs, evaluation, completed, target } = todayContext();
  const complete = todayBatchComplete();

  const header = document.createElement('div');
  header.style.marginBottom = 'var(--space-3)';
  header.innerHTML = `<h2 style="font-family:var(--font-serif);font-size:22px;margin:0 0 4px;color:var(--accent)">${today}</h2><p class="section-lead" style="margin:0">${completed} / ${target} chapters completed${evaluation.isCatchUp ? ' • 2× Catch-Up day' : ''}</p>`;
  root.appendChild(header);

  const regular = logs.filter(l => !l.is_catchup);
  const catchup = logs.filter(l => l.is_catchup);

  const addRows = (logs) => {
    const list = document.createElement('div');
    list.className = 'chapter-list';
    for (const log of logs) {
      list.appendChild(renderChapterRow({ logId: log.id, bookChapterRef: log.book_chapter_ref, isCatchUp: log.is_catchup, status: log.status, onToggle: handleChapterToggle, onOpen: (logId, ref) => openReaderForRef(ref, user.translation) }));
    }
    root.appendChild(list);
  };
  if (regular.length) addRows(regular);
  if (catchup.length) {
    const sub = document.createElement('div');
    sub.className = 'section-lead';
    sub.style.margin = 'var(--space-4) 0 var(--space-2)';
    sub.textContent = '2× Catch-Up Slots';
    root.appendChild(sub);
    addRows(catchup);
  }

  if (complete) {
    const batch = computeNextBatch();
    const card = document.createElement('div');
    card.className = 'card next-batch-card';
    card.style.marginTop = 'var(--space-4)';
    card.innerHTML = `
      <div class="caption">Next Batch — Scheduled ${new Date(batch.scheduled).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
      <h3 style="margin:6px 0 8px;font-family:var(--font-serif);font-size:18px;color:var(--accent)">Start Next Reading: ${batch.refs.join(', ')}</h3>
      <div class="gap-2">
        <button class="btn btn-primary btn-block" id="read-ahead">Read Next Batch Now</button>
        <button class="btn btn-outline btn-block" id="open-next">Open ${batch.refs[0]}</button>
      </div>
      <p class="note" style="margin-top:8px;font-size:12px">Read ahead starts ${batch.refs.join(', ')} on ${new Date(batch.scheduled).toLocaleDateString()} without changing today's ${completed}/${target} progress.</p>
    `;
    root.appendChild(card);
    card.querySelector('#read-ahead').addEventListener('click', async () => { await startReadAhead(); });
    card.querySelector('#open-next').addEventListener('click', () => { openReaderForRef(batch.refs[0], user.translation); });
  }
}

// ---------- Learns Log Screen (journal + grouped learns) ----------
function batchRangeForLogs(logs) {
  if (!logs || !logs.length) return null;
  const refs = logs.map(l => l.book_chapter_ref);
  return refs.length === 1 ? refs[0] : refs[0] + '\u2013' + refs[refs.length - 1];
}

function batchIdFor(date, range) {
  return `${date}-${(range || '').replace(/\s/g, '')}`;
}

function batchForToday() {
  const logs = todayLogs();
  const range = batchRangeForLogs(logs);
  if (!range) {
    const nb = computeNextBatch();
    const r = nb.refs.length === 1 ? nb.refs[0] : nb.refs[0] + '\u2013' + nb.refs[nb.refs.length - 1];
    return { refs: nb.refs, range: r, taskDate: today, batchId: batchIdFor(today, r) };
  }
  return { refs: logs.map(l => l.book_chapter_ref), range, taskDate: today, batchId: batchIdFor(today, range) };
}

function compileBatchSummary(notes) {
  const parts = notes.map(n => {
    const text = (n.filtered_text || n.raw_transcript || '').trim();
    if (!text) return null;
    const first = text.split(/[.!?]\s/)[0];
    return (first.length > 120 ? first.slice(0, 117) + '\u2026' : first) + (first.endsWith('.') ? '' : '.');
  }).filter(Boolean);
  if (!parts.length) return '';
  return parts.join(' ');
}

function renderLearns(root, ctx) {
  const { notes } = ctx;
  const userNotes = (notes || []).filter(n => n.user_id === user.id);
  const batch = batchForToday();

  const composerCard = document.createElement('div');
  composerCard.className = 'card';
  composerCard.style.marginBottom = 'var(--space-3)';
  composerCard.innerHTML = `<div class="caption">Write / Dictate Learn</div><div class="field" style="margin-top:8px"><label for="learn-chapter-sel">Linked chapter / batch</label><select id="learn-chapter-sel"></select></div>`;
  root.appendChild(composerCard);

  const sel = composerCard.querySelector('#learn-chapter-sel');
  const batchOpt = document.createElement('option');
  batchOpt.value = 'batch';
  batchOpt.textContent = batch.range + ' (whole batch)';
  sel.appendChild(batchOpt);
  for (const ref of batch.refs) {
    const o = document.createElement('option');
    o.value = ref;
    o.textContent = ref;
    sel.appendChild(o);
  }
  sel.value = batch.refs[0] || 'batch';

  const composer = document.createElement('div');
  root.appendChild(composer);

  function saveLearn(text, mode, chapterSel) {
    const ref = chapterSel === 'batch' ? batch.range : chapterSel;
    const { bookKey, chapter } = parseRef(ref === batch.range ? batch.refs[0] : ref);
    const isBatch = chapterSel === 'batch';
    db.upsertNote({
      user_id: user.id,
      input_mode: mode,
      raw_transcript: text,
      filtered_text: text,
      book: bookKey,
      chapter: isBatch ? null : chapter,
      batchId: batch.batchId,
      taskDate: batch.taskDate,
      batchRange: batch.range,
      book_chapter_ref: isBatch ? batch.range : ref,
      sync_state: 'queued'
    }).then(() => renderCurrentScreen());
  }

  let mode = 'type';
  const seg = document.createElement('div');
  seg.className = 'card';
  seg.style.marginBottom = 'var(--space-3)';
  seg.innerHTML = `<div class="segment-control" role="tablist"><button class="btn btn-sm active" id="seg-type" role="tab">Type Reflection</button><button class="btn btn-sm" id="seg-voice" role="tab">Voice Note</button></div>`;
  composerCard.appendChild(seg);

  const segType = seg.querySelector('#seg-type');
  const segVoice = seg.querySelector('#seg-voice');
  segType.addEventListener('click', () => { mode = 'type'; refresh(); });
  segVoice.addEventListener('click', () => { mode = 'voice'; refresh(); });

  function refresh() {
    segType.classList.toggle('active', mode === 'type');
    segVoice.classList.toggle('active', mode === 'voice');
    composer.innerHTML = '';
    if (mode === 'type') {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<label for="learn-text" style="font-size:13px;font-weight:600;color:var(--ink-soft);display:block;margin-bottom:8px">Your reflection</label><textarea id="learn-text" rows="6" placeholder="Write your reflection..."></textarea><button class="btn btn-primary btn-block" id="learn-save" style="margin-top:12px">Save Learn</button><p class="note" style="margin-top:8px">Saved verbatim. No AI rewriting.</p>`;
      composer.appendChild(card);
      card.querySelector('#learn-save').addEventListener('click', async () => {
        const text = card.querySelector('#learn-text').value.trim();
        if (!text) return;
        saveLearn(text, 'typed', sel.value);
      });
    } else {
      const card = document.createElement('div');
      card.className = 'card voice-panel';
      card.innerHTML = `<div class="voice-flow"><button class="record-btn" id="voice-record" type="button" aria-label="Record voice note"><svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="8" fill="currentColor"/></svg><span>Record</span></button><div class="record-state" id="voice-state">Tap to start recording</div></div><div id="voice-preview" style="margin-top:16px" hidden></div><button class="btn btn-primary btn-block" id="voice-save" style="margin-top:12px" hidden>Save Learn</button><p class="note">Voice notes pass through a deterministic, non-AI filter.</p>`;
      composer.appendChild(card);
      const recordBtn = card.querySelector('#voice-record');
      const stateEl = card.querySelector('#voice-state');
      const previewEl = card.querySelector('#voice-preview');
      const saveBtn = card.querySelector('#voice-save');
      let isRecording = false, recognition = null, rawTranscript = '';
      const SR = (typeof window !== 'undefined') && (window.SpeechRecognition || window.webkitSpeechRecognition);
      if (SR) {
        recognition = new SR();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        recognition.onresult = (e) => {
          rawTranscript = Array.from(e.results).map(r => r[0].transcript).join(' ');
          const filtered = filterTranscript(rawTranscript).filtered;
          previewEl.hidden = false;
          previewEl.innerHTML = '';
          previewEl.appendChild(renderVoiceFilterPreview({ rawTranscript, filteredText: filtered, mode: 'diff' }));
          saveBtn.hidden = false;
          stateEl.textContent = 'Recording \u2014 tap Stop when finished';
        };
        recognition.onerror = () => { stateEl.textContent = 'Recording error \u2014 try again'; };
        recognition.onend = () => { isRecording = false; recordBtn.classList.remove('recording'); recordBtn.querySelector('span').textContent = 'Record'; };
        recordBtn.addEventListener('click', () => {
          if (isRecording) { recognition.stop(); stateEl.textContent = 'Stopped'; }
          else { rawTranscript = ''; isRecording = true; recordBtn.classList.add('recording'); recordBtn.querySelector('span').textContent = 'Stop'; stateEl.textContent = 'Listening\u2026'; try { recognition.start(); } catch { /* ok */ } }
        });
        saveBtn.addEventListener('click', async () => {
          if (!rawTranscript) return;
          const { filtered } = filterTranscript(rawTranscript);
          saveLearn(filtered, 'voice', sel.value);
        });
      } else {
        recordBtn.disabled = true;
        stateEl.textContent = 'Voice input is not supported in this browser.';
      }
    }
  }
  refresh();

  const savedSection = document.createElement('div');
  savedSection.style.marginTop = 'var(--space-4)';
  const sectionTitle = document.createElement('h3');
  sectionTitle.className = 'section-title';
  sectionTitle.textContent = 'Saved Learns Log';
  savedSection.appendChild(sectionTitle);

  if (!userNotes.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'No saved Learns yet. Write or dictate a reflection above.';
    savedSection.appendChild(empty);
  } else {
    const groups = {};
    for (const n of userNotes) {
      const bid = n.batchId || 'unknown';
      if (!groups[bid]) groups[bid] = [];
      groups[bid].push(n);
    }
    const sortedBids = Object.keys(groups).sort().reverse();
    for (const bid of sortedBids) {
      const groupNotes = groups[bid];
      const compiled = groupNotes.find(n => n.isCompiled);
      const individuals = groupNotes.filter(n => !n.isCompiled);
      const batchRange = groupNotes[0].batchRange || 'Unknown batch';
      const taskDate = groupNotes[0].taskDate || '';

      const card = document.createElement('div');
      card.className = 'card';
      card.style.marginBottom = 'var(--space-3)';
      card.innerHTML = `<div class="caption">${escapeHtml(batchRange)}${taskDate ? ' \u00b7 ' + new Date(taskDate + 'T00:00:00').toLocaleDateString() : ''}</div>`;

      if (compiled) {
        const summaryDiv = document.createElement('div');
        summaryDiv.style.marginTop = '8px';
        summaryDiv.style.padding = '8px';
        summaryDiv.style.borderRadius = '8px';
        summaryDiv.style.background = 'var(--muted)';
        summaryDiv.innerHTML = `<div class="caption">Compiled Summary</div><div class="wrap-safe" style="margin-top:4px">${escapeHtml(compiled.filtered_text || compiled.raw_transcript || '')}</div>`;
        const copyBtn = document.createElement('button');
        copyBtn.className = 'btn btn-outline btn-sm';
        copyBtn.textContent = 'Copy Full Batch Log';
        copyBtn.style.marginTop = '8px';
        copyBtn.addEventListener('click', async () => {
          const text = compiled.filtered_text || compiled.raw_transcript || '';
          const ok = await copyToClipboard(text);
          copyBtn.textContent = ok ? 'Copied!' : 'Copy failed';
          setTimeout(() => { copyBtn.textContent = 'Copy Full Batch Log'; }, 1400);
        });
        summaryDiv.appendChild(copyBtn);
        card.appendChild(summaryDiv);
      }

      for (const n of individuals) {
        const row = document.createElement('div');
        row.className = 'history-row';
        row.innerHTML = `<div class="time">${new Date(n.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div><div class="content flex-1"><div class="type">${escapeHtml(n.book_chapter_ref || '')} \u2022 Learn</div><div class="preview wrap-safe">${escapeHtml((n.filtered_text || n.raw_transcript || '').slice(0, 80))}</div></div>`;
        const clickTarget = row.querySelector('.content');
        clickTarget.style.cursor = 'pointer';
        let expanded = false;
        const expandedDiv = document.createElement('div');
        expandedDiv.className = 'history-expanded';
        expandedDiv.style.display = 'none';
        expandedDiv.innerHTML = `<div class="history-expanded-body"><div class="caption">Full Learn</div><div class="wrap-safe learn-full" style="white-space:pre-wrap;line-height:1.6;margin-top:8px">${escapeHtml(n.filtered_text || n.raw_transcript || '')}</div></div>`;
        row.appendChild(expandedDiv);
        clickTarget.addEventListener('click', () => {
          expanded = !expanded;
          expandedDiv.style.display = expanded ? 'block' : 'none';
        });
        const actions = document.createElement('div');
        actions.className = 'copy-share';
        actions.style.display = 'flex';
        actions.style.gap = '4px';
        const copyBtn = document.createElement('button');
        copyBtn.className = 'btn-ghost btn-sm';
        copyBtn.innerHTML = '<span class="copy-label">Copy Learn</span>';
        copyBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          const ok = await copyToClipboard(n.filtered_text || n.raw_transcript || '');
          const label = copyBtn.querySelector('.copy-label');
          label.textContent = ok ? 'Copied!' : 'Copy failed';
          setTimeout(() => { label.textContent = 'Copy Learn'; }, 1400);
        });
        const delBtn = document.createElement('button');
        delBtn.className = 'btn-ghost btn-sm';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          if (confirm('Delete this Learn?')) {
            const rows = db.getNotes().filter(x => x.id !== n.id);
            localStorage.setItem('goword.Note', JSON.stringify(rows));
            renderCurrentScreen();
          }
        });
        actions.append(copyBtn, delBtn);
        row.appendChild(actions);
        card.appendChild(row);
      }
      savedSection.appendChild(card);
    }
  }
  root.appendChild(savedSection);
}

// ---------- History Screen (activity timeline) ----------
function renderHistory(root, ctx) {
  const { logs } = ctx;
  const pending = db.getQueue().length;
  const lastSync = db.getMeta('lastSyncAt');

  const summary = document.createElement('div');
  summary.className = 'card';
  summary.style.marginBottom = 'var(--space-3)';
  summary.innerHTML = `<div class="caption">Sync Status</div><div class="gap-3" style="margin-top:8px"><div class="ui-text">Pending items: <strong class="tabular" style="color:var(--accent)">${pending}</strong></div><div class="ui-text">Last sync: <strong class="tabular" style="color:var(--accent)">${lastSync ? new Date(lastSync).toLocaleString() : 'Never'}</strong></div><button class="btn btn-primary" id="manual-sync">Sync Now</button></div>`;
  root.appendChild(summary);
  summary.querySelector('#manual-sync').addEventListener('click', async () => { if (syncManager) await syncManager.syncNow(); renderCurrentScreen(); });

  const byDay = {};
  for (const l of (logs || []).filter(l => l.user_id === user.id)) {
    if (!byDay[l.target_date]) byDay[l.target_date] = [];
    byDay[l.target_date].push(l);
  }
  const days = Object.keys(byDay).sort().reverse();

  if (!days.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'No history yet. Complete a chapter or save a Learn note.';
    root.appendChild(empty);
    return;
  }

  for (const day of days) {
    const dayLogs = byDay[day];
    const completed = dayLogs.filter(l => l.status === 'completed');
    const allDone = dayLogs.length > 0 && completed.length === dayLogs.length;
    const batchRange = batchRangeForLogs(dayLogs) || 'Unknown';

    const card = document.createElement('div');
    card.className = 'card';
    card.style.marginBottom = 'var(--space-3)';
    card.innerHTML = `<div class="caption">${day} \u00b7 ${escapeHtml(batchRange)}${allDone ? ' \u00b7 Completed' : ' \u00b7 In progress'}</div>`;

    const list = document.createElement('div');
    list.className = 'chapter-list';
    list.style.marginTop = '8px';
    for (const l of dayLogs) {
      const row = document.createElement('div');
      row.className = 'chapter-card ' + (l.status === 'completed' ? 'completed' : '');
      row.innerHTML = `<div class="chapter-meta"><div class="chapter-ref">${escapeHtml(l.book_chapter_ref)}</div><div class="chapter-sub">${l.status === 'completed' ? 'Completed' : 'Pending'}</div></div>`;
      list.appendChild(row);
    }
    card.appendChild(list);

    if (allDone) {
      const link = document.createElement('button');
      link.className = 'btn btn-outline btn-sm';
      link.style.marginTop = '8px';
      link.textContent = 'View Learns \u2192';
      link.addEventListener('click', () => navigate('lens'));
      card.appendChild(link);
    }

    root.appendChild(card);
  }
}

// ---------- Settings Screen ----------
function renderSettings(root, ctx) {
  const hasProgress = db.getLogs().filter(l => l.user_id === user.id).length > 0;

  const prefCard = document.createElement('div');
  prefCard.className = 'card settings-section';
  prefCard.innerHTML = `<h3>Preferences</h3>
    <div class="field"><label for="pref-theme">Theme</label><select id="pref-theme"><option value="system" ${user.theme==='system'?'selected':''}>System</option><option value="light" ${user.theme==='light'?'selected':''}>Light (Parchment)</option><option value="dark" ${user.theme==='dark'?'selected':''}>Dark (Chocolate)</option></select></div>
    <div class="field"><label for="pref-font">Font size</label><select id="pref-font"><option value="1" ${(user.font_scale||1)==1?'selected':''}>Small</option><option value="1.25" ${(user.font_scale||1)==1.25?'selected':''}>Medium</option><option value="1.5" ${(user.font_scale||1)==1.5?'selected':''}>Large</option></select></div>
    <div class="field"><label for="pref-translation">Translation</label><select id="pref-translation"><option value="kjv" ${user.translation==='kjv'?'selected':''}>King James Version (KJV)</option><option value="web" ${user.translation==='web'?'selected':''}>World English Bible (WEB)</option></select><p class="note" style="margin-top:6px">Stored locally; chapters load on first use and work offline after that.</p></div>
    <div class="field"><label for="pref-goal">Daily reading goal (chapters/day)</label><select id="pref-goal">${[1,2,3,4,5,6,7,8,9,10].map(v=>`<option value="${v}" ${v===goalOf(user)?'selected':''}>${v}</option>`).join('')}</select><p class="note" style="margin-top:6px">Applies to upcoming batches; does not reset completed progress.</p></div>
  `;
  root.appendChild(prefCard);
  prefCard.querySelector('#pref-theme').addEventListener('change', async (e) => { user = await db.upsertUser({ ...user, theme: e.target.value }); applyTheme(e.target.value); });
  prefCard.querySelector('#pref-font').addEventListener('change', async (e) => { const v = parseFloat(e.target.value); user = await db.upsertUser({ ...user, font_scale: v }); applyFontSize(v); });
  prefCard.querySelector('#pref-translation').addEventListener('change', async (e) => { user = await db.upsertUser({ ...user, translation: e.target.value }); });
  prefCard.querySelector('#pref-goal').addEventListener('change', async (e) => { user = await db.upsertUser({ ...user, daily_goal_count: parseInt(e.target.value, 10) }); });

  // Starting point
  const spCard = document.createElement('div');
  spCard.className = 'card settings-section';
  const currentRef = refForBookKey((user.plan_position && user.plan_position.book !== undefined) ? (booksIndex?.books?.[user.plan_position.book]?.key || 'genesis') : 'genesis', user.plan_position ? user.plan_position.chapter : 1);
  spCard.innerHTML = `<h3>Starting Point</h3><div class="field"><label>Current plan starts at</label><div style="font-family:var(--font-serif);font-size:17px;color:var(--accent);margin:6px 0">${escapeHtml(currentRef)}</div></div>`;
  const changeBtn = document.createElement('button');
  changeBtn.className = 'btn btn-outline btn-block';
  changeBtn.textContent = 'Change Starting Book & Chapter';
  changeBtn.style.marginTop = '8px';
  spCard.appendChild(changeBtn);
  root.appendChild(spCard);

  changeBtn.addEventListener('click', async () => {
    if (hasProgress && !confirm('Changing your starting point will reset your reading progress (logs & learns). This cannot be undone. Continue?')) return;
    renderStartPicker(spCard);
  });

  function renderStartPicker(container) {
    container.innerHTML = `<h3>Starting Point</h3><div class="field"><label for="start-book">Start at book</label><select id="start-book"></select></div><div class="field"><label for="start-chapter">Chapter</label><select id="start-chapter"></select></div><div class="gap-2" style="margin-top:12px"><button class="btn btn-primary btn-block" id="start-confirm">Set Starting Point</button><button class="btn btn-ghost btn-block" id="start-cancel">Cancel</button></div><p class="note" style="margin-top:8px">${hasProgress ? 'This will reset your reading progress.' : ''}</p>`;
    const bookSel = container.querySelector('#start-book');
    const chapSel = container.querySelector('#start-chapter');
    const fillBooks = () => { bookSel.innerHTML = allBooks().map((b,i)=>`<option value="${i}" ${i===((user.plan_position&&user.plan_position.book)!==undefined?user.plan_position.book:0)?'selected':''}>${b.name}</option>`).join(''); chapSel.innerHTML = ''; const bc = allBooks()[bookSel.value].chapters; for(let c=1;c<=bc;c++){const o=document.createElement('option');o.value=String(c);o.textContent=String(c);chapSel.appendChild(o);} chapSel.value = String((user.plan_position&&user.plan_position.chapter)!==undefined?user.plan_position.chapter:1); };
    fillBooks();
    bookSel.addEventListener('change', fillBooks);
    container.querySelector('#start-cancel').addEventListener('click', () => { renderSettings(root, ctx); });
    container.querySelector('#start-confirm').addEventListener('click', async () => {
      const bookIdx = parseInt(bookSel.value, 10);
      const chapter = parseInt(chapSel.value, 10);
      await db.upsertUser({ ...user, plan_position: { book: bookIdx, chapter } });
      if (hasProgress) {
        await resetProgress();
      }
      location.reload();
    });
  }

  async function resetProgress() {
    // Clear logs, notes, queue; keep user (preferences + plan_position).
    db.clearAll();
    // Recreate a minimal user row preserving preferences/position.
    const kept = { id: user.id, oauth_provider_id: user.oauth_provider_id, email: user.email, timezone: user.timezone, daily_goal_count: user.daily_goal_count, current_streak: 0, longest_streak: 0, plan_position: user.plan_position, translation: user.translation, font_scale: user.font_scale, theme: user.theme, onboarded: true };
    await db.upsertUser(kept);
    // Reset current in-memory user too.
    Object.assign(user, { current_streak: 0, longest_streak: 0 });
    expandedLearnId = null;
  }

  const acctCard = document.createElement('div');
  acctCard.className = 'card settings-section';
  acctCard.innerHTML = `<h3>Account</h3><p class="section-lead">Signed in locally. Your data stays on this device.</p><button class="signout-btn" id="signout">Sign Out</button>`;
  root.appendChild(acctCard);
  acctCard.querySelector('#signout').addEventListener('click', async () => {
    if (db.getQueue().length > 0 && !confirm('You have unsynced entries. Sign out anyway?')) return;
    await db.setMeta('currentUserId', null);
    location.reload();
  });
}

// ---------- Onboarding (first run) ----------
function renderOnboarding(root) {
  root.innerHTML = '';
  const card = document.createElement('div');
  card.className = 'card onboarding-card';
  card.style.maxWidth = '560px';
  card.style.margin = '0 auto';
  card.innerHTML = `
    <h2 class="section-title">Welcome to GoWord</h2>
    <p class="section-lead" style="margin-bottom:var(--space-4)">Set up your reading plan. Everything stays on your device.</p>
    <div class="field"><label for="ob-book">Start at book</label><select id="ob-book"></select></div>
    <div class="field"><label for="ob-chapter">Chapter</label><select id="ob-chapter"></select></div>
    <div class="field"><label for="ob-goal">Daily reading goal (chapters/day)</label><select id="ob-goal">${[1,2,3,4,5].map(v=>`<option value="${v}" ${v===5?'selected':''}>${v}</option>`).join('')}</select></div>
    <div class="field"><label for="ob-translation">Translation</label><select id="ob-translation"><option value="kjv">King James Version (KJV)</option><option value="web">World English Bible (WEB)</option></select></div>
    <div class="field"><label for="ob-theme">Theme</label><select id="ob-theme"><option value="system">System</option><option value="light">Light (Parchment)</option><option value="dark">Dark (Chocolate)</option></select></div>
    <button class="btn btn-primary btn-block" id="ob-save" style="margin-top:var(--space-3)">Continue</button>
  `;
  root.appendChild(card);

  const bookSel = card.querySelector('#ob-book');
  const chapSel = card.querySelector('#ob-chapter');
  const fillBooks = () => {
    bookSel.innerHTML = allBooks().map((b,i)=>`<option value="${i}">${b.name}</option>`).join('');
    chapSel.innerHTML = '';
    const bc = allBooks()[bookSel.value].chapters;
    for (let c=1;c<=bc;c++){ const o=document.createElement('option'); o.value=String(c); o.textContent=String(c); chapSel.appendChild(o); }
    chapSel.value='1';
  };
  fillBooks();
  bookSel.addEventListener('change', fillBooks);

  card.querySelector('#ob-save').addEventListener('click', async () => {
    const bookIdx = parseInt(bookSel.value, 10);
    const chapter = parseInt(chapSel.value, 10);
    const goal = parseInt(card.querySelector('#ob-goal').value, 10);
    const translation = card.querySelector('#ob-translation').value;
    const theme = card.querySelector('#ob-theme').value;
    const startPos = { book: bookIdx, chapter };
    await db.upsertUser({ ...user, plan_position: startPos, daily_goal_count: goal, translation, theme, font_scale: user.font_scale||1, onboarded: true });
    Object.assign(user, { plan_position: startPos, daily_goal_count: goal, translation, theme, onboarded: true });
    applyTheme(theme);
    applyFontSize(user.font_scale||1);
    today = localDateKey(new Date(), user.timezone);
    // Clear any stale today logs from bootstrap (which used default goal=5)
    const staleLogs = db.getLogs().filter(l => l.user_id === user.id && l.target_date === today);
    if (staleLogs.length) {
      const remaining = db.getLogs().filter(l => !(l.user_id === user.id && l.target_date === today));
      localStorage.setItem('goword.ReadingLog', JSON.stringify(remaining));
    }
    const logs = db.getLogs();
    const { user: nextUser, newLogs } = ensureToday({ user, logs, today });
    if (newLogs.length) { for (const log of newLogs) await db.upsertLog(log); user = await db.upsertUser(nextUser); }
    renderCurrentScreen();
  });
}

// ---------- Handlers ----------
async function handleChapterToggle(logId, checked) {
  const log = db.getLog(logId);
  if (!log) return;
  const now = new Date().toISOString();
  await db.upsertLog({ ...log, status: checked ? 'completed' : 'pending', completed_at: checked ? now : null, sync_state: 'queued' });
  const result = processCompletion({ user, logs: db.getLogs(), today });
  if (result.streakAdvanced) { user = await db.upsertUser(result.user); }
  // Auto-compile batch summary when batch completes
  if (checked && todayBatchComplete()) {
    const b = batchForToday();
    const existing = db.getNotes().find(n => n.user_id === user.id && n.batchId === b.batchId && n.isCompiled);
    if (!existing) {
      const batchNotes = db.getNotes().filter(n => n.user_id === user.id && n.batchId === b.batchId && !n.isCompiled);
      if (batchNotes.length > 0) {
        const summary = compileBatchSummary(batchNotes);
        const fullText = batchNotes.map(n => `[${n.book_chapter_ref || n.batchRange}] ${(n.filtered_text || n.raw_transcript || '').trim()}`).join('\n\n');
        await db.upsertNote({
          user_id: user.id,
          input_mode: 'compiled',
          raw_transcript: fullText,
          filtered_text: summary || fullText,
          book: null,
          chapter: null,
          batchId: b.batchId,
          taskDate: b.taskDate,
          batchRange: b.range,
          book_chapter_ref: b.range,
          isCompiled: true,
          sync_state: 'queued'
        });
      }
    }
  }
  renderCurrentScreen();
}

async function copyToClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

// ---------- Sync ----------
function initSyncManager() {
  const remote = createMockRemote({ latencyMs: 120, failureRate: 0 });
  syncManager = createSyncManager({ db, remote, onStateChange: (state) => { const next = renderSyncStatusBadge({ state, onTap: () => navigate('history') }); syncBadgeEl.replaceWith(next); syncBadgeEl = next; } });
  syncManager.start();
}

// ---------- Watchers ----------
function startWatchers() {
  setInterval(() => { const nt = localDateKey(new Date(), user?.timezone); if (nt !== today) location.reload(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { const nt = localDateKey(new Date(), user?.timezone); if (nt !== today) location.reload(); } });
}

// ---------- Entry ----------
export async function runApp() {
  await bootstrap();
  buildShell();
  initSyncManager();
  startWatchers();
  renderCurrentScreen();
}
