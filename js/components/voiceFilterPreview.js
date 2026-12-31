// components/voiceFilterPreview.js
// Displays a reflection verbatim. In diff mode, renders removed fillers and
// immediate duplicates with strikethrough in --strike-filler.
import { filterTranscript } from '../voiceFilter.js';

export function renderVoiceFilterPreview({ rawTranscript, filteredText, mode = 'clean', onModeChange }) {
  const el = document.createElement('div');
  el.className = 'voice-preview';

  let currentMode = mode;
  const switches = [
    { key: 'clean', label: 'Clean' },
    { key: 'raw', label: 'Raw' },
    { key: 'diff', label: 'Compare' }
  ];

  const switchEl = document.createElement('div');
  switchEl.className = 'mode-switch';
  switchEl.setAttribute('role', 'tablist');
  for (const sw of switches) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mode-btn' + (sw.key === currentMode ? ' active' : '');
    btn.dataset.mode = sw.key;
    btn.textContent = sw.label;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', sw.key === currentMode);
    btn.addEventListener('click', () => {
      currentMode = sw.key;
      paint();
      if (onModeChange) onModeChange(sw.key);
    });
    switchEl.appendChild(btn);
  }

  const bodyEl = document.createElement('div');
  bodyEl.className = 'token-list';

  function paint() {
    switchEl.querySelectorAll('.mode-btn').forEach(b => {
      const isActive = b.dataset.mode === currentMode;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-selected', isActive);
    });

    bodyEl.textContent = '';
    if (currentMode === 'clean') {
      bodyEl.textContent = filteredText || '';
    } else if (currentMode === 'raw') {
      bodyEl.textContent = rawTranscript || '';
    } else {
      const { tokens } = filterTranscript(rawTranscript || '');
      for (const t of tokens) {
        if (t.kind === 'space') {
          bodyEl.appendChild(document.createTextNode(' '));
        } else {
          const span = document.createElement('span');
          span.textContent = t.text;
          if (t.removed) span.className = 'struck';
          bodyEl.appendChild(span);
        }
      }
    }
  }

  paint();
  el.appendChild(switchEl);
  el.appendChild(bodyEl);
  return el;
}