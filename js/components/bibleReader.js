// components/bibleReader.js — Full Bible reader overlay.
// Handles book/chapter selection, prev/next, verse rendering, and mark-as-read.
// Supports multiple translations (KJV / WEB).

import { loadBible, loadBibleIndex, getChapter, bookKeyFor } from '../bibleData.js';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

export async function renderReader({
  onClose,
  onMarkRead,
  onWriteLearn,
  initialTranslation = 'kjv',
  initialBookKey = 'genesis',
  initialChapter = 1
}) {
  const el = document.createElement('div');
  el.className = 'bible-reader-overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');

  el.innerHTML = `
    <div class="reader-panel">
      <header class="reader-header">
        <button class="reader-back" type="button" aria-label="Close reader">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/></svg>
        </button>
        <div class="reader-selects">
          <select class="reader-select reader-translate-select" aria-label="Choose translation"></select>
          <select class="reader-select book-select" aria-label="Choose book"></select>
          <select class="reader-select chapter-select" aria-label="Choose chapter"></select>
        </div>
        <button class="reader-close" type="button" aria-label="Close reader">&times;</button>
      </header>
      <div class="reader-body" role="region" aria-label="Chapter text" aria-live="polite"></div>
      <footer class="reader-footer">
        <button class="reader-btn btn-sm btn-outline" type="button" id="reader-prev">Previous</button>
        <button class="reader-btn btn-sm btn-outline" type="button" id="reader-next">Next</button>
        <button class="reader-btn btn-sm btn-outline" type="button" id="reader-write-learn">Write a Learn</button>
        <button class="reader-btn btn-sm btn-primary" type="button" id="reader-mark-read">Mark as Read</button>
      </footer>
    </div>
  `;

  let translation = initialTranslation;
  let bookKey = initialBookKey;
  let chapter = initialChapter;
  let indexData = null;
  let loading = false;

  const statusEl = el.querySelector('.reader-body');
  const titleEl = null; // title now in selects area via header
  const body = el.querySelector('.reader-body');
  const prevBtn = el.querySelector('#reader-prev');
  const nextBtn = el.querySelector('#reader-next');
  const closeBtn = el.querySelector('.reader-close');
  const transSelect = el.querySelector('.reader-translate-select');
  const bookSelect = el.querySelector('.book-select');
  const chapterSelect = el.querySelector('.chapter-select');
  const markBtn = el.querySelector('#reader-mark-read');
  const writeLearnBtn = el.querySelector('#reader-write-learn');

  const bookCounts = () => (indexData?.books || []).find(b => b.key === bookKey)?.chapters || 1;
  const bookIndex = () => (indexData?.books || []).findIndex(b => b.key === bookKey);

  function fillTranslationOptions() {
    const cur = transSelect.value;
    transSelect.innerHTML = '';
    ['kjv', 'web'].forEach((t, i) => {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = t === 'kjv' ? 'King James Version (KJV)' : 'World English Bible (WEB)';
      transSelect.appendChild(opt);
    });
    transSelect.value = translation;
  }

  function fillBookOptions() {
    if (!indexData) return;
    bookSelect.innerHTML = '';
    for (const b of indexData.books) {
      const opt = document.createElement('option');
      opt.value = b.key;
      opt.textContent = b.name;
      bookSelect.appendChild(opt);
    }
    bookSelect.value = bookKey;
  }

  function fillChapterOptions() {
    const count = bookCounts();
    chapterSelect.innerHTML = '';
    for (let i = 1; i <= count; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = String(i);
      chapterSelect.appendChild(opt);
    }
    chapterSelect.value = String(chapter);
  }

  function updateHeaderLabels() {
    // header shows book/chapter via select values; title handled by selects
  }

  async function loadChapter() {
    if (loading) return;
    loading = true;
    statusEl.innerHTML = '<div class="reader-loading">Loading…</div>';
    markBtn.disabled = true;
    try {
      await loadBible(translation);
      const verses = getChapter(bookKey, chapter, translation);
      if (!verses) {
        statusEl.innerHTML = '<div class="reader-error">Chapter not found. Try another chapter.</div>';
        return;
      }
      body.innerHTML = '';
      const wrapper = document.createElement('div');
      wrapper.className = 'reader-verses';
      verses.forEach((text, i) => {
        const v = document.createElement('p');
        v.className = 'reader-verse-text';
        v.innerHTML = `<sup class="verse-num">${i + 1}</sup><span>${escapeHtml(text)}</span>`;
        wrapper.appendChild(v);
      });
      body.appendChild(wrapper);
      markBtn.disabled = false;
      markBtn.classList.remove('is-marked');
    } catch (err) {
      statusEl.innerHTML = `<div class="reader-error">Could not load chapter. Check your connection.</div>`;
      markBtn.disabled = true;
    } finally {
      loading = false;
    }
  }

  function bookName(key) {
    const b = (indexData?.books || []).find(x => x.key === key);
    return b ? b.name : key;
  }

  transSelect.addEventListener('change', () => {
    translation = transSelect.value;
    loadChapter();
  });

  bookSelect.addEventListener('change', () => {
    bookKey = bookSelect.value;
    fillChapterOptions();
    loadChapter();
  });

  chapterSelect.addEventListener('change', () => {
    chapter = parseInt(chapterSelect.value, 10);
    loadChapter();
  });

  prevBtn.addEventListener('click', () => {
    if (chapter > 1) {
      chapter -= 1;
    } else if (bookIndex() > 0) {
      bookKey = indexData.books[bookIndex() - 1].key;
      chapter = bookCounts();
    }
    bookSelect.value = bookKey;
    fillChapterOptions();
    loadChapter();
  });

  nextBtn.addEventListener('click', () => {
    if (chapter < bookCounts()) {
      chapter += 1;
    } else if (bookIndex() > 0 && bookIndex() < indexData.books.length - 1) {
      bookKey = indexData.books[bookIndex() + 1].key;
      chapter = 1;
    }
    bookSelect.value = bookKey;
    fillChapterOptions();
    loadChapter();
  });

  writeLearnBtn.addEventListener('click', () => {
    const ref = `${bookName(bookKey)} ${chapter}`;
    writeLearnBtn.disabled = true;
    writeLearnBtn.textContent = 'Opening…';
    setTimeout(() => {
      writeLearnBtn.disabled = false;
      writeLearnBtn.textContent = 'Write a Learn';
      if (onWriteLearn) onWriteLearn(bookKey, chapter, ref);
      else if (onClose) onClose();
    }, 300);
  });

  markBtn.addEventListener('click', async () => {
    markBtn.disabled = true;
    statusEl.innerHTML = '<div class="reader-loading">Saving…</div>';
    await onMarkRead(bookKey, chapter, translation);
    markBtn.classList.add('is-marked');
    statusEl.innerHTML = '<div class="reader-loading">Marked as read</div>';
    setTimeout(() => {
      markBtn.disabled = false;
      markBtn.classList.remove('is-marked');
    }, 1200);
  });

  closeBtn.addEventListener('click', onClose);

  // Init
  try {
    indexData = await loadBibleIndex();
    fillTranslationOptions();
    translation = transSelect.value || translation;
    fillBookOptions();
    fillChapterOptions();
    loadChapter();
  } catch {
    statusEl.innerHTML = '<div class="reader-error">Unable to load Bible data. Try reloading.</div>';
  }

  return el;
}
