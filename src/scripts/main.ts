import Lenis from 'lenis';
import { initAmbient } from './ambient';

type SearchEntry = {
  key: string;
  title: string;
  description: string;
  tags: string[];
  date: string;
  kind: 'blog' | 'notes';
  url: string;
  body: string;
};

type Bookmark = { key: string; title: string; url: string; kind: string; savedAt: number };
type HistoryEntry = { key: string; title: string; url: string; kind: string; visitedAt: number; progress: number };
type Settings = { fontSize: number; motion: boolean };

const storage = {
  read<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) as T : fallback;
    } catch { return fallback; }
  },
  write(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

const BOOKMARK_KEY = 'sj-bookmarks-v1';
const HISTORY_KEY = 'sj-history-v1';
const LIKE_KEY = 'sj-likes-v1';
const SETTINGS_KEY = 'sj-settings-v1';
let searchIndex: SearchEntry[] | null = null;
let searchSelected = 0;
let searchResults: SearchEntry[] = [];
let pageController: AbortController | null = null;
let currentHistory: HistoryEntry | null = null;
let speechUtterance: SpeechSynthesisUtterance | null = null;
let smoothScroll: Lenis | null = null;
let scrollFrame = 0;
let firstPageInit = true;
let pointerController: AbortController | null = null;

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const settings = storage.read<Settings>(SETTINGS_KEY, { fontSize: 17, motion: !reduceMotion });

function toast(message: string) {
  const region = document.querySelector<HTMLElement>('[data-toast-region]');
  if (!region) return;
  const item = document.createElement('div');
  item.className = 'toast';
  item.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12 4 4L19 6"/></svg>';
  const text = document.createElement('span');
  text.textContent = message;
  item.append(text);
  region.append(item);
  window.setTimeout(() => {
    item.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 250, fill: 'forwards' });
    window.setTimeout(() => item.remove(), 260);
  }, 2600);
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

function icon(name: string) {
  const paths: Record<string, string> = {
    moon: '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"/>',
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

function updateThemeButton() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const button = document.querySelector('[data-theme-toggle]');
  const holder = button?.querySelector('[data-theme-icon]');
  if (holder && !holder.querySelector('.theme-icon')) {
    holder.innerHTML = `<span class="theme-icon theme-icon--moon">${icon('moon')}</span><span class="theme-icon theme-icon--sun">${icon('sun')}</span>`;
  }
  button?.setAttribute('aria-label', isDark ? '切换到浅色主题' : '切换到深色主题');
  button?.setAttribute('aria-pressed', String(isDark));
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', isDark ? '#171717' : '#f2f2f2');
}

function toggleTheme(event?: MouseEvent) {
  const root = document.documentElement;
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  const apply = () => {
    root.dataset.theme = next;
    try { localStorage.setItem('sj-theme', next); } catch {}
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#171717' : '#f2f2f2');
    updateThemeButton();
    window.dispatchEvent(new CustomEvent('sj:theme', { detail: { theme: next } }));
  };
  const startView = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } }).startViewTransition;
  if (startView && !reduceMotion && settings.motion !== false) {
    const rect = event?.currentTarget instanceof Element ? event.currentTarget.getBoundingClientRect() : null;
    const x = event?.clientX || (rect ? rect.left + rect.width / 2 : innerWidth - 40);
    const y = event?.clientY || (rect ? rect.top + rect.height / 2 : 40);
    root.style.setProperty('--theme-x', `${x}px`);
    root.style.setProperty('--theme-y', `${y}px`);
    root.style.viewTransitionName = 'theme-reveal';
    const transition = startView.call(document, apply);
    transition.finished.finally(() => { root.style.removeProperty('view-transition-name'); }).catch(() => {});
  } else apply();
}

function initSmoothScroll(signal: AbortSignal) {
  cancelAnimationFrame(scrollFrame);
  smoothScroll?.destroy();
  smoothScroll = null;
  if (reduceMotion || settings.motion === false || !matchMedia('(pointer: fine)').matches) return;
  smoothScroll = new Lenis({
    duration: 0.85,
    easing: (time) => Math.min(1, 1.001 - Math.pow(2, -10 * time)),
    smoothWheel: true,
    syncTouch: false,
    wheelMultiplier: 0.9,
  });
  const raf = (time: number) => {
    smoothScroll?.raf(time);
    scrollFrame = requestAnimationFrame(raf);
  };
  scrollFrame = requestAnimationFrame(raf);
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(scrollFrame);
    smoothScroll?.destroy();
    smoothScroll = null;
  }, { once: true });
}

function scrollToTarget(target: number | HTMLElement) {
  if (smoothScroll) smoothScroll.scrollTo(target, { offset: -100, duration: 1.05 });
  else if (typeof target === 'number') scrollTo({ top: target, behavior: settings.motion ? 'smooth' : 'auto' });
  else target.scrollIntoView({ behavior: settings.motion ? 'smooth' : 'auto', block: 'start' });
}

function applySettings() {
  const root = document.documentElement;
  root.style.setProperty('--reading-size', `${settings.fontSize}px`);
  root.classList.toggle('motion-off', !settings.motion);
  const range = document.querySelector<HTMLInputElement>('[data-reading-size]');
  if (range) range.value = String(settings.fontSize);
  const motion = document.querySelector<HTMLButtonElement>('[data-motion-toggle]');
  if (motion) {
    motion.classList.toggle('is-active', settings.motion);
    motion.setAttribute('aria-pressed', String(settings.motion));
  }
}

function getBookmarks(): Bookmark[] { return storage.read<Bookmark[]>(BOOKMARK_KEY, []); }
function getLikes(): Bookmark[] {
  return storage.read<Array<Bookmark | string>>(LIKE_KEY, []).map((item) => typeof item === 'string'
    ? { key: item, title: item, url: '/writing', kind: item.startsWith('notes:') ? 'note' : 'post', savedAt: Date.now() }
    : item);
}

function refreshBookmarkButtons() {
  const bookmarks = getBookmarks();
  document.querySelectorAll<HTMLButtonElement>('[data-bookmark]').forEach((button) => {
    const active = bookmarks.some((item) => item.key === button.dataset.bookmark);
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', active ? '取消收藏' : '收藏');
    button.title = active ? '取消收藏' : '收藏';
  });
}

function toggleBookmark(button: HTMLButtonElement) {
  const key = button.dataset.bookmark;
  if (!key) return;
  const bookmarks = getBookmarks();
  const index = bookmarks.findIndex((item) => item.key === key);
  if (index >= 0) {
    bookmarks.splice(index, 1);
    toast('已从阅读空间移除');
  } else {
    bookmarks.unshift({
      key,
      title: button.dataset.title || document.title.split(' · ')[0],
      url: button.dataset.url || location.pathname,
      kind: key.startsWith('notes:') ? 'note' : 'post',
      savedAt: Date.now(),
    });
    toast('已收藏到阅读空间');
  }
  storage.write(BOOKMARK_KEY, bookmarks);
  refreshBookmarkButtons();
  window.dispatchEvent(new CustomEvent('sj:library-change'));
}

function recordHistory() {
  const article = document.querySelector<HTMLElement>('[data-reading-article]');
  if (!article) return;
  currentHistory = {
    key: article.dataset.readingKey || location.pathname,
    title: article.dataset.readingTitle || document.title.split(' · ')[0],
    url: location.pathname,
    kind: article.dataset.readingKind || 'post',
    visitedAt: Date.now(),
    progress: 0,
  };
  updateHistory(0);
}

let lastHistoryWrite = 0;
function updateHistory(progress: number) {
  if (!currentHistory) return;
  currentHistory.progress = Math.round(progress);
  const now = Date.now();
  if (now - lastHistoryWrite < 1200 && progress < 99) return;
  lastHistoryWrite = now;
  const history = storage.read<HistoryEntry[]>(HISTORY_KEY, []).filter((item) => item.key !== currentHistory?.key);
  history.unshift({ ...currentHistory, visitedAt: Date.now() });
  storage.write(HISTORY_KEY, history.slice(0, 60));
}

function initReading() {
  const article = document.querySelector<HTMLElement>('[data-reading-article]');
  const progressBar = document.querySelector<HTMLElement>('[data-reading-progress]');
  if (article) {
    recordHistory();
    const update = () => {
      const start = article.getBoundingClientRect().top + scrollY - innerHeight * .25;
      const height = article.offsetHeight - innerHeight * .45;
      const progress = Math.max(0, Math.min(100, ((scrollY - start) / Math.max(height, 1)) * 100));
      if (progressBar) progressBar.style.width = `${progress}%`;
      document.querySelectorAll('[data-progress-label]').forEach((label) => { label.textContent = `${Math.round(progress)}%`; });
      updateHistory(progress);
    };
    let ticking = false;
    addEventListener('scroll', () => {
      if (!ticking) { requestAnimationFrame(() => { update(); ticking = false; }); ticking = true; }
    }, { passive: true, signal: pageController?.signal });
    update();

    const headings = [...document.querySelectorAll<HTMLElement>('.prose h2, .prose h3')];
    const tocLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-toc] a')];
    if ('IntersectionObserver' in window && headings.length) {
      const visible = new Set<string>();
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        });
        const active = headings.find((heading) => visible.has(heading.id)) || headings.find((heading) => heading.getBoundingClientRect().top > 100);
        const id = active?.id || headings[0]?.id;
        tocLinks.forEach((link) => link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`));
      }, { rootMargin: '-15% 0px -65% 0px', threshold: [0, 1] });
      headings.forEach((heading) => observer.observe(heading));
      pageController?.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    }
  }

  document.querySelectorAll<HTMLPreElement>('.prose pre').forEach((pre) => {
    if (pre.querySelector('.code-copy')) return;
    const button = document.createElement('button');
    button.className = 'code-copy';
    button.type = 'button';
    button.setAttribute('aria-label', '复制代码');
    button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
    button.addEventListener('click', async () => {
      await copyText(pre.querySelector('code')?.innerText || pre.innerText);
      button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12 4 4L19 6"/></svg>';
      toast('代码已复制');
      setTimeout(() => button.remove(), 1800);
    }, { signal: pageController?.signal });
    pre.append(button);
  });
}

function stopSpeech() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  speechUtterance = null;
  document.querySelectorAll<HTMLButtonElement>('[data-read-aloud]').forEach((button) => {
    button.classList.remove('is-active');
    button.setAttribute('aria-pressed', 'false');
    button.title = '朗读全文';
  });
}

function toggleSpeech(button: HTMLButtonElement) {
  if (!('speechSynthesis' in window)) { toast('当前浏览器不支持语音朗读'); return; }
  if (speechSynthesis.speaking) { stopSpeech(); return; }
  const text = document.querySelector('.prose')?.textContent?.trim();
  if (!text) return;
  speechUtterance = new SpeechSynthesisUtterance(text);
  speechUtterance.lang = 'zh-CN';
  speechUtterance.rate = .96;
  const voices = speechSynthesis.getVoices();
  const chinese = voices.find((voice) => voice.lang.startsWith('zh'));
  if (chinese) speechUtterance.voice = chinese;
  speechUtterance.onend = stopSpeech;
  speechUtterance.onerror = stopSpeech;
  speechSynthesis.speak(speechUtterance);
  button.classList.add('is-active');
  button.setAttribute('aria-pressed', 'true');
  button.title = '停止朗读';
}

async function loadSearchIndex() {
  if (searchIndex) return searchIndex;
  try {
    const response = await fetch('/search-index.json');
    if (!response.ok) throw new Error('search index unavailable');
    searchIndex = await response.json() as SearchEntry[];
  } catch {
    searchIndex = [...document.querySelectorAll<HTMLElement>('[data-search]')].map((el) => ({
      key: el.dataset.contentKey || '', title: el.querySelector('h3')?.textContent || '',
      description: '', tags: [], date: '', kind: 'blog' as const,
      url: el.querySelector('h3 a')?.getAttribute('href') || location.pathname,
      body: el.dataset.search || '',
    }));
  }
  return searchIndex;
}

function commandTemplate(entry: SearchEntry, index: number) {
  return `<button class="command-item ${index === searchSelected ? 'is-selected' : ''}" type="button" data-command-index="${index}" data-command-url="${entry.url}" role="option" aria-selected="${index === searchSelected}">
    <span class="command-item__icon">${entry.kind === 'blog' ? '文' : '念'}</span>
    <span><strong>${escapeHtml(entry.title)}</strong><p>${escapeHtml(entry.description || entry.body.slice(0, 90))}</p></span>
    <time>${entry.tags[0] ? `#${escapeHtml(entry.tags[0])}` : ''}</time>
  </button>`;
}

function escapeHtml(value: string) {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

function renderSearchResults(query: string, preserveSelection = false) {
  const container = document.querySelector<HTMLElement>('[data-command-results]');
  if (!container) return;
  const q = query.trim().toLowerCase();
  if (!q) {
    container.innerHTML = `<div class="search-hint"><p>输入关键词，或从一个信号开始：</p><div class="quick-tags">${['Astro', '设计', '前端', '效率', '思考'].map((tag) => `<button class="chip" type="button" data-quick-search="${tag}">${tag}</button>`).join('')}</div></div>`;
    return;
  }
  const terms = q.split(/\s+/).filter(Boolean);
  searchResults = (searchIndex || []).map((entry) => {
    const haystack = `${entry.title} ${entry.description} ${entry.tags.join(' ')} ${entry.body}`.toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (!haystack.includes(term)) return { entry, score: -1 };
      if (entry.title.toLowerCase().includes(term)) score += 8;
      if (entry.tags.some((tag) => tag.toLowerCase().includes(term))) score += 5;
      score += Math.min(entry.body.toLowerCase().split(term).length - 1, 4);
    }
    return { entry, score };
  }).filter((item) => item.score >= 0).sort((a, b) => b.score - a.score).slice(0, 12).map((item) => item.entry);
  if (!preserveSelection) searchSelected = 0;
  container.innerHTML = searchResults.length
    ? `<div class="command-group-label">${searchResults.length} 个信号 / RESULTS</div>${searchResults.map(commandTemplate).join('')}`
    : '<div class="command-empty">没有找到匹配的信号。<br>试试更短的关键词，或浏览标签星图。</div>';
}

function isInteractionActive() {
  return Boolean(document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open], .mobile-nav.is-open'));
}

function mountCursorLayer(dialog?: HTMLDialogElement | null) {
  const layer = document.querySelector<HTMLElement>('[data-cursor-layer]');
  if (!layer || !dialog) return;
  const popoverSupported = typeof (layer as HTMLElement & { showPopover?: () => void }).showPopover === 'function';
  if (popoverSupported && layer.matches(':popover-open')) layer.hidePopover();
  dialog.append(layer);
  if (popoverSupported) layer.showPopover();
}

function restoreCursorLayer() {
  const layer = document.querySelector<HTMLElement>('[data-cursor-layer]');
  const anchor = document.querySelector('[data-back-top]');
  if (!layer || layer.parentElement === document.body) return;
  const popoverSupported = typeof (layer as HTMLElement & { showPopover?: () => void }).showPopover === 'function';
  if (popoverSupported && layer.matches(':popover-open')) layer.hidePopover();
  if (anchor) anchor.before(layer);
  else document.body.append(layer);
  if (popoverSupported && document.documentElement.classList.contains('custom-cursor')) layer.showPopover();
}

async function openSearch() {
  const dialog = document.querySelector<HTMLDialogElement>('[data-search-dialog]');
  const input = document.querySelector<HTMLInputElement>('[data-command-input]');
  if (!dialog) return;
  if (!dialog.open) {
    smoothScroll?.stop();
    dialog.showModal();
    mountCursorLayer(dialog);
    dialog.addEventListener('close', () => {
      restoreCursorLayer();
      if (!document.querySelector('dialog[open], .mobile-nav.is-open')) smoothScroll?.start();
    }, { once: true });
  }
  input?.focus();
  if (!searchIndex) {
    const container = document.querySelector('[data-command-results]');
    if (container) container.innerHTML = '<div class="command-empty">正在重建信号索引…</div>';
    await loadSearchIndex();
    renderSearchResults(input?.value || '');
  }
}

function closeSearch() {
  const dialog = document.querySelector<HTMLDialogElement>('[data-search-dialog]');
  if (dialog?.open) dialog.close();
  restoreCursorLayer();
  if (!document.querySelector('dialog[open], .mobile-nav.is-open')) smoothScroll?.start();
}

function closeMobileMenu() {
  const menu = document.querySelector<HTMLElement>('[data-menu-toggle]');
  const nav = document.querySelector<HTMLElement>('#mobile-nav');
  if (!nav?.classList.contains('is-open')) return;
  nav.classList.remove('is-open');
  menu?.setAttribute('aria-expanded', 'false');
  if (menu) menu.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  if (!document.querySelector('dialog[open]')) smoothScroll?.start();
}

function navigateSearch(index: number) {
  const entry = searchResults[index];
  if (entry) location.href = entry.url;
}

function initExplorer() {
  const explorer = document.querySelector<HTMLElement>('[data-explorer]');
  if (!explorer) return;
  const items = [...explorer.querySelectorAll<HTMLElement>('[data-explorer-item]')];
  const search = explorer.querySelector<HTMLInputElement>('[data-explorer-search]');
  const count = explorer.querySelector<HTMLElement>('[data-result-count]');
  const empty = explorer.querySelector<HTMLElement>('[data-empty-state]');
  const loadMore = explorer.querySelector<HTMLButtonElement>('[data-load-more]');
  const sort = explorer.querySelector<HTMLSelectElement>('[data-sort]');
  const grid = explorer.querySelector<HTMLElement>('[data-explorer-items]');
  let tag = new URLSearchParams(location.search).get('tag') || '';
  let mood = '';
  let query = '';
  let visible = Number(explorer.dataset.limit || 100);

  const apply = () => {
    let shown = 0;
    const sorted = [...items].sort((a, b) => {
      if (sort?.value === 'title') return (a.dataset.title || '').localeCompare(b.dataset.title || '', 'zh-CN');
      if (sort?.value === 'oldest') return (a.dataset.date || '').localeCompare(b.dataset.date || '');
      return (b.dataset.date || '').localeCompare(a.dataset.date || '');
    });
    sorted.forEach((item) => grid?.append(item));
    sorted.forEach((item) => {
      const matchesQuery = !query || (item.dataset.search || '').toLowerCase().includes(query.toLowerCase());
      const matchesTag = !tag || (item.dataset.tags || '').split('|').includes(tag);
      const matchesMood = !mood || item.dataset.mood === mood;
      const matches = matchesQuery && matchesTag && matchesMood;
      const show = matches && shown < visible;
      item.hidden = !show;
      if (show) {
        shown += 1;
        item.classList.add('is-visible');
      }
    });
    const totalMatches = items.filter((item) => {
      const q = !query || (item.dataset.search || '').toLowerCase().includes(query.toLowerCase());
      const t = !tag || (item.dataset.tags || '').split('|').includes(tag);
      const m = !mood || item.dataset.mood === mood;
      return q && t && m;
    }).length;
    if (count) count.textContent = `${totalMatches} 个信号`;
    if (empty) empty.hidden = totalMatches !== 0;
    if (loadMore) {
      loadMore.hidden = visible >= totalMatches;
      loadMore.textContent = `加载更多（剩余 ${Math.max(0, totalMatches - visible)}）`;
    }
    explorer.querySelectorAll<HTMLButtonElement>('[data-filter-tag]').forEach((button) => {
      const active = button.dataset.filterTag === tag;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    explorer.querySelectorAll<HTMLButtonElement>('[data-filter-mood]').forEach((button) => {
      const active = button.dataset.filterMood === mood;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const url = new URL(location.href);
    if (tag) url.searchParams.set('tag', tag); else url.searchParams.delete('tag');
    history.replaceState({}, '', url);
  };

  search?.addEventListener('input', () => { query = search.value.trim(); visible = Number(explorer.dataset.limit || 100); apply(); }, { signal: pageController?.signal });
  sort?.addEventListener('change', apply, { signal: pageController?.signal });
  explorer.querySelectorAll<HTMLButtonElement>('[data-filter-tag]').forEach((button) => {
    button.addEventListener('click', () => { tag = tag === button.dataset.filterTag ? '' : button.dataset.filterTag || ''; visible = Number(explorer.dataset.limit || 100); apply(); }, { signal: pageController?.signal });
  });
  explorer.querySelectorAll<HTMLButtonElement>('[data-filter-mood]').forEach((button) => {
    button.addEventListener('click', () => { mood = mood === button.dataset.filterMood ? '' : button.dataset.filterMood || ''; apply(); }, { signal: pageController?.signal });
  });
  loadMore?.addEventListener('click', () => { visible += 6; apply(); }, { signal: pageController?.signal });
  explorer.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const view = button.dataset.view;
      grid?.classList.toggle('is-list', view === 'list');
      explorer.querySelectorAll('[data-view]').forEach((other) => other.classList.toggle('is-active', other === button));
      try { localStorage.setItem('sj-view', view || 'grid'); } catch {}
    }, { signal: pageController?.signal });
  });
  try {
    if (localStorage.getItem('sj-view') === 'list') explorer.querySelector<HTMLButtonElement>('[data-view="list"]')?.click();
  } catch {}
  apply();
}

function renderLibrary() {
  const app = document.querySelector<HTMLElement>('[data-saved-app]');
  if (!app) return;
  const list = app.querySelector<HTMLElement>('[data-library-list]');
  const empty = app.querySelector<HTMLElement>('[data-library-empty]');
  const count = app.querySelector<HTMLElement>('[data-library-count]');
  const historyCount = app.querySelector<HTMLElement>('[data-history-count]');
  const likesCount = app.querySelector<HTMLElement>('[data-likes-count]');
  let tab = 'bookmarks';
  const render = () => {
    if (!list) return;
    const bookmarks = getBookmarks();
    const history = storage.read<HistoryEntry[]>(HISTORY_KEY, []);
    const likes = getLikes();
    app.querySelectorAll<HTMLButtonElement>('[data-library-tab]').forEach((button) => {
      const active = button.dataset.libraryTab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    if (count) count.textContent = String(bookmarks.length);
    if (historyCount) historyCount.textContent = String(history.length);
    if (likesCount) likesCount.textContent = String(likes.length);
    const entries: Array<Bookmark | HistoryEntry> = tab === 'bookmarks' ? bookmarks : tab === 'history' ? history : likes;
    if (empty) {
      empty.hidden = entries.length > 0;
      empty.querySelector('h3')!.textContent = tab === 'likes' ? '还没有产生共鸣' : tab === 'history' ? '还没有阅读记录' : '这里还没有收藏';
      empty.querySelector('p')!.textContent = tab === 'likes'
        ? '在文章或笔记底部点击「产生共鸣」，喜欢的内容会出现在这里。'
        : tab === 'history' ? '打开任意文章或笔记，阅读进度会自动保存在这里。' : '浏览文章或笔记时点击书签图标，就能把信号留在当前设备。';
    }
    list.innerHTML = entries.map((item) => libraryRow(item, tab === 'history')).join('');
  };
  const libraryRow = (item: Bookmark | HistoryEntry, showProgress: boolean) => `<article class="saved-row">
    <div><span class="kicker">${item.kind === 'note' ? 'NOTE / 闪念' : 'ARTICLE / 长文'}</span>
      <h3><a href="${item.url}">${escapeHtml(item.title)}</a></h3>
      <p>${new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(new Date('savedAt' in item ? item.savedAt : item.visitedAt))}${showProgress && 'progress' in item ? ` · 阅读至 ${item.progress}%` : ''}</p>
      ${showProgress && 'progress' in item ? `<div class="read-history-bar" style="width:${Math.max(2, item.progress)}%"></div>` : ''}
    </div>
    <div class="saved-row__actions"><a class="icon-button" href="${item.url}" aria-label="继续阅读">→</a>
      <button class="icon-button" type="button" data-remove-library="${item.key}" data-library-mode="${tab}" aria-label="移除记录"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 6h18M8 6V3h8v3M19 6l-1 15H6L5 6"/></svg></button>
    </div></article>`;

  app.querySelectorAll<HTMLButtonElement>('[data-library-tab]').forEach((button) => {
    button.addEventListener('click', () => { tab = button.dataset.libraryTab || 'bookmarks'; render(); }, { signal: pageController?.signal });
  });
  list?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-remove-library]');
    if (!target) return;
    const key = target.dataset.removeLibrary;
    if (target.dataset.libraryMode === 'bookmarks') storage.write(BOOKMARK_KEY, getBookmarks().filter((item) => item.key !== key));
    else if (target.dataset.libraryMode === 'likes') storage.write(LIKE_KEY, getLikes().filter((item) => item.key !== key));
    else storage.write(HISTORY_KEY, storage.read<HistoryEntry[]>(HISTORY_KEY, []).filter((item) => item.key !== key));
    render(); refreshBookmarkButtons();
  }, { signal: pageController?.signal });
  app.querySelector('[data-export-library]')?.addEventListener('click', () => {
    const data = { exportedAt: new Date().toISOString(), bookmarks: getBookmarks(), history: storage.read(HISTORY_KEY, []), likes: storage.read(LIKE_KEY, []) };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `lumen-signal-library-${new Date().toISOString().slice(0, 10)}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('阅读数据已导出');
  }, { signal: pageController?.signal });
  app.querySelector('[data-clear-library]')?.addEventListener('click', () => {
    if (!confirm('确定清空这台设备上的收藏、历史和共鸣记录吗？此操作无法撤销。')) return;
    localStorage.removeItem(BOOKMARK_KEY); localStorage.removeItem(HISTORY_KEY); localStorage.removeItem(LIKE_KEY);
    render(); refreshBookmarkButtons(); toast('本地阅读记录已清空');
  }, { signal: pageController?.signal });
  render();
}

function initReveal() {
  const elements = document.querySelectorAll<HTMLElement>('[data-reveal]');
  if (reduceMotion || settings.motion === false || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: .06 });
  elements.forEach((el) => observer.observe(el));
  pageController?.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
}

function initRefinements() {
  const signal = pageController?.signal;
  const motionOkay = !reduceMotion && settings.motion !== false;

  document.querySelectorAll<HTMLElement>('[data-decode]:not([data-decoded])').forEach((el) => {
    const text = el.textContent || '';
    el.dataset.decoded = 'true';
    if (!motionOkay) return;
    el.innerHTML = [...text].map((char, index) => `<span class="decode-char" style="--i:${index}" aria-hidden="true">${char === ' ' ? '&nbsp;' : char}</span>`).join('');
  });

  const since = document.querySelector<HTMLElement>('[data-since]')?.dataset.since;
  if (since) {
    const start = new Date(`${since}T00:00:00`);
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
    const liveDays = Math.max(1, Math.floor((today - startDay) / 86400000) + 1);
    document.querySelectorAll<HTMLElement>('[data-days]').forEach((el) => {
      el.textContent = String(liveDays);
    });
  }
  const counters = [...document.querySelectorAll<HTMLElement>('[data-count]')];
  const animateCount = (el: HTMLElement) => {
    if (el.dataset.countDone) return;
    el.dataset.countDone = 'true';
    const target = Number(el.dataset.count || 0);
    if (!motionOkay || target === 0) { el.textContent = String(target); return; }
    const start = performance.now();
    const duration = 1100;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      el.textContent = Math.round(target * eased).toLocaleString('zh-CN');
      if (progress < 1 && !signal?.aborted) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { animateCount(entry.target as HTMLElement); observer.unobserve(entry.target); }
      });
    }, { threshold: .35 });
    counters.forEach((el) => observer.observe(el));
    signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
  } else counters.forEach(animateCount);

  const clock = document.querySelector<HTMLElement>('[data-footer-clock]');
  if (clock) {
    const update = () => {
      const now = new Date();
      clock.textContent = `LOCAL TIME · ${now.toLocaleTimeString('zh-CN', { hour12: false })} · UTC${now.getTimezoneOffset() <= 0 ? '+' : '-'}${Math.abs(now.getTimezoneOffset()) / 60}`;
    };
    update();
    const timer = window.setInterval(update, 1000);
    signal?.addEventListener('abort', () => window.clearInterval(timer), { once: true });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-random]').forEach((button) => {
    button.addEventListener('click', () => {
      let links: string[] = [];
      try { links = JSON.parse(button.dataset.links || '[]') as string[]; } catch { links = []; }
      if (!links.length) return;
      const current = location.pathname;
      const choices = links.filter((link) => link !== current);
      const destination = choices[Math.floor(Math.random() * choices.length)] || links[0];
      toast('正在前往一束随机的光…');
      window.setTimeout(() => { location.href = destination; }, 280);
    }, { signal });
  });

  document.querySelector<HTMLFormElement>('#subscribe-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    await copyText(new URL('/rss.xml', location.origin).href);
    const button = form.querySelector('button');
    if (button) {
      const original = button.textContent;
      button.textContent = '已复制 ✓';
      window.setTimeout(() => { button.textContent = original; }, 1800);
    }
    toast('RSS 地址已复制');
  }, { signal });

  if (matchMedia('(pointer: fine)').matches && motionOkay) {
    document.querySelectorAll<HTMLElement>('.hero-actions .button').forEach((button) => {
      button.addEventListener('pointermove', (event) => {
        const rect = button.getBoundingClientRect();
        const x = (event.clientX - rect.left - rect.width / 2) * .1;
        const y = (event.clientY - rect.top - rect.height / 2) * .16;
        button.style.translate = `${x}px ${y}px`;
      }, { passive: true, signal });
      button.addEventListener('pointerleave', () => { button.style.translate = '0 0'; }, { signal });
    });
  }
}

function initPointer() {
  pointerController?.abort();
  pointerController = new AbortController();
  const signal = pointerController.signal;
  const layer = document.querySelector<HTMLElement>('[data-cursor-layer]');
  const dot = document.querySelector<HTMLElement>('[data-cursor-dot]');
  const ring = document.querySelector<HTMLElement>('[data-cursor-ring]');
  const popoverLayer = layer as HTMLElement & { showPopover?: () => void; hidePopover?: () => void; matches(selector: string): boolean };
  if (!matchMedia('(pointer: fine)').matches || reduceMotion || settings.motion === false || !dot || !ring || typeof popoverLayer?.showPopover !== 'function') {
    if (popoverLayer?.matches(':popover-open')) popoverLayer.hidePopover?.();
    document.documentElement.classList.remove('custom-cursor');
    return;
  }
  const label = ring.querySelector<HTMLElement>('[data-cursor-label]');
  if (typeof popoverLayer.showPopover === 'function' && !popoverLayer.matches(':popover-open')) popoverLayer.showPopover();
  document.documentElement.classList.add('custom-cursor');
  let mouseX = innerWidth / 2;
  let mouseY = innerHeight / 2;
  let ringX = mouseX;
  let ringY = mouseY;
  let visible = false;
  let frame = 0;
  const render = () => {
    ringX += (mouseX - ringX) * .16;
    ringY += (mouseY - ringY) * .16;
    dot.style.transform = `translate3d(${mouseX}px,${mouseY}px,0) translate(-50%,-50%)`;
    ring.style.transform = `translate3d(${ringX}px,${ringY}px,0) translate(-50%,-50%) scale(${ring.dataset.down === 'true' ? .82 : 1})`;
    frame = requestAnimationFrame(render);
  };
  const move = (event: PointerEvent) => {
    mouseX = event.clientX;
    mouseY = event.clientY;
    if (!visible) {
      visible = true;
      dot.classList.add('is-visible');
      ring.classList.add('is-visible');
    }
    const target = event.target as Element | null;
    const interactive = target?.closest?.('a, button, [role="button"], [data-cursor]');
    const cursorLabel = interactive?.getAttribute('data-cursor') || '';
    ring.classList.toggle('is-active', !!interactive && !cursorLabel);
    ring.classList.toggle('has-label', !!cursorLabel);
    if (label) label.textContent = cursorLabel;
  };
  const leave = () => {
    visible = false;
    dot.classList.remove('is-visible');
    ring.classList.remove('is-visible');
  };
  const down = () => { ring.dataset.down = 'true'; };
  const up = () => { delete ring.dataset.down; };
  document.addEventListener('pointermove', move, { passive: true, signal });
  document.documentElement.addEventListener('mouseleave', leave, { signal });
  document.addEventListener('pointerdown', down, { passive: true, signal });
  document.addEventListener('pointerup', up, { passive: true, signal });
  frame = requestAnimationFrame(render);
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    ring.classList.remove('is-visible', 'is-active', 'has-label');
    dot.classList.remove('is-visible');
    delete ring.dataset.down;
    document.documentElement.classList.remove('custom-cursor');
  }, { once: true });
}

function initPage() {
  pageController?.abort();
  pointerController?.abort();
  pageController = new AbortController();
  const signal = pageController.signal;
  currentHistory = null;
  stopSpeech();
  if (firstPageInit) {
    try {
      const preferredTheme = localStorage.getItem('sj-theme');
      if (preferredTheme === 'dark' || preferredTheme === 'light') document.documentElement.dataset.theme = preferredTheme;
      else document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch { /* storage unavailable */ }
    addEventListener('storage', (event) => {
      if (event.key !== 'sj-theme' || (event.newValue !== 'dark' && event.newValue !== 'light')) return;
      document.documentElement.dataset.theme = event.newValue;
      updateThemeButton();
      window.dispatchEvent(new CustomEvent('sj:theme', { detail: { theme: event.newValue } }));
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
      let saved: string | null = null;
      try { saved = localStorage.getItem('sj-theme'); } catch {}
      if (saved !== 'dark' && saved !== 'light') {
        const theme = event.matches ? 'dark' : 'light';
        document.documentElement.dataset.theme = theme;
        updateThemeButton();
        window.dispatchEvent(new CustomEvent('sj:theme', { detail: { theme } }));
      }
    });
    firstPageInit = false;
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', document.documentElement.dataset.theme === 'dark' ? '#171717' : '#f2f2f2');
  applySettings();
  updateThemeButton();
  refreshBookmarkButtons();
  const tagSearch = document.querySelector<HTMLInputElement>('[data-tag-search]');
  if (tagSearch) {
    const cards = [...document.querySelectorAll<HTMLElement>('[data-tag-card]')];
    const empty = document.querySelector<HTMLElement>('[data-tag-empty]');
    const count = document.querySelector<HTMLElement>('[data-tag-count]');
    const filterTags = () => {
      const query = tagSearch.value.trim().toLocaleLowerCase();
      let visible = 0;
      for (const card of cards) {
        const match = !query || (card.dataset.tagCard || '').includes(query);
        card.hidden = !match;
        if (match) visible += 1;
      }
      if (empty) empty.hidden = visible > 0;
      if (count) count.textContent = query ? `找到 ${visible} 个坐标` : `${visible} 个主题坐标`;
    };
    tagSearch.addEventListener('input', filterTags, { signal });
    signal.addEventListener('abort', () => { tagSearch.value = ''; }, { once: true });
  }

  initSmoothScroll(signal);
  initReveal();
  initPointer();
  initAmbient();
  initRefinements();
  initExplorer();
  initReading();
  renderLibrary();

  const header = document.querySelector<HTMLElement>('[data-site-header]');
  const backTop = document.querySelector<HTMLButtonElement>('[data-back-top]');
  const globalProgress = document.querySelector<HTMLElement>('[data-scroll-progress]');
  const onScroll = () => {
    const y = scrollY;
    header?.classList.toggle('is-scrolled', y > 24);
    backTop?.classList.toggle('is-visible', y > 650);
    const max = document.documentElement.scrollHeight - innerHeight;
    if (!document.querySelector('[data-reading-article]') && globalProgress) globalProgress.style.width = `${max > 0 ? (y / max) * 100 : 0}%`;
  };
  addEventListener('scroll', onScroll, { passive: true, signal });
  onScroll();
  backTop?.addEventListener('click', () => scrollToTarget(0), { signal });
  document.querySelector('[data-back-top-footer]')?.addEventListener('click', () => scrollToTarget(0), { signal });

  const menu = document.querySelector<HTMLElement>('[data-menu-toggle]');
  const mobileNav = document.querySelector<HTMLElement>('#mobile-nav');
  menu?.addEventListener('click', () => {
    const open = Boolean(mobileNav && !mobileNav.classList.contains('is-open'));
    if (open) {
      mobileNav?.classList.add('is-open');
      smoothScroll?.stop();
    } else closeMobileMenu();
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
    menu.innerHTML = open
      ? '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 6 12 12M18 6 6 18"/></svg>'
      : '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  }, { signal });
  mobileNav?.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => closeMobileMenu(), { signal }));
  addEventListener('resize', () => { if (innerWidth > 860) closeMobileMenu(); }, { passive: true, signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMobileMenu();
  }, { signal });

  const dock = document.querySelector<HTMLElement>('[data-reading-dock]');
  if (dock) {
    const showDock = () => dock.classList.toggle('is-visible', scrollY > 500);
    addEventListener('scroll', showDock, { passive: true, signal }); showDock();
  }
  document.querySelector('[data-reading-settings-toggle]')?.addEventListener('click', (event) => {
    const panel = document.querySelector('[data-reading-settings]');
    const open = panel?.classList.toggle('is-open');
    (event.currentTarget as HTMLElement).classList.toggle('is-active', Boolean(open));
  }, { signal });
  document.querySelector<HTMLInputElement>('[data-reading-size]')?.addEventListener('input', (event) => {
    settings.fontSize = Number((event.target as HTMLInputElement).value);
    storage.write(SETTINGS_KEY, settings); applySettings();
  }, { signal });
  document.querySelector('[data-motion-toggle]')?.addEventListener('click', () => {
    settings.motion = !settings.motion;
    storage.write(SETTINGS_KEY, settings); applySettings(); initReveal();
    initSmoothScroll(signal);
    initPointer();
    window.dispatchEvent(new CustomEvent('sj:motion', { detail: { enabled: settings.motion } }));
    toast(settings.motion ? '已开启细腻动效' : '已减少界面动效');
  }, { signal });
  document.querySelector('[data-focus-mode]')?.addEventListener('click', (event) => {
    const active = document.body.classList.toggle('focus-mode');
    (event.currentTarget as HTMLElement).classList.toggle('is-active', active);
    toast(active ? '专注模式：按 Esc 退出' : '已退出专注模式');
  }, { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') document.body.classList.remove('focus-mode');
  }, { signal });
  document.querySelector('[data-read-aloud]')?.addEventListener('click', (event) => toggleSpeech(event.currentTarget as HTMLButtonElement), { signal });

  document.querySelectorAll<HTMLElement>('[data-tilt]').forEach((card) => {
    if (!matchMedia('(pointer: fine)').matches || reduceMotion) return;
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
      card.style.setProperty('--my', `${event.clientY - rect.top}px`);
    }, { passive: true, signal });
  });
}

declare global { interface Window { __sjInitialized?: boolean } }

function bindGlobal() {
  if (window.__sjInitialized) return;
  window.__sjInitialized = true;
  document.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    const theme = target.closest<HTMLButtonElement>('[data-theme-toggle]');
    if (theme) { toggleTheme(event as MouseEvent); return; }
    const searchOpen = target.closest('[data-open-search]');
    if (searchOpen) { openSearch(); return; }
    if (target.closest('[data-search-close]')) { closeSearch(); return; }
    const quick = target.closest<HTMLButtonElement>('[data-quick-search]');
    if (quick) {
      const input = document.querySelector<HTMLInputElement>('[data-command-input]');
      if (input) { input.value = quick.dataset.quickSearch || ''; input.focus(); }
      renderSearchResults(input?.value || ''); return;
    }
    const command = target.closest<HTMLButtonElement>('[data-command-index]');
    if (command) { navigateSearch(Number(command.dataset.commandIndex)); return; }
    const bookmark = target.closest<HTMLButtonElement>('[data-bookmark]');
    if (bookmark) { event.preventDefault(); toggleBookmark(bookmark); return; }
    const like = target.closest<HTMLButtonElement>('[data-like]');
    if (like) {
      const key = like.dataset.like || '';
      const likes = getLikes();
      const index = likes.findIndex((item) => item.key === key);
      if (index >= 0) likes.splice(index, 1);
      else likes.unshift({ key, title: document.title.split(' · ')[0], url: location.pathname, kind: key.startsWith('notes:') ? 'note' : 'post', savedAt: Date.now() });
      storage.write(LIKE_KEY, likes);
      like.classList.toggle('is-liked', index < 0);
      like.setAttribute('aria-pressed', String(index < 0));
      const label = like.querySelector('[data-like-label]');
      if (label) label.textContent = index < 0 ? '已产生共鸣' : '产生共鸣';
      toast(index < 0 ? '共鸣已记录在这台设备' : '已取消共鸣');
      return;
    }
    const share = target.closest<HTMLElement>('[data-share]');
    if (share) {
      const data = { title: document.title, text: document.querySelector('meta[name="description"]')?.getAttribute('content') || '', url: location.href };
      if (navigator.share) { try { await navigator.share(data); } catch { /* cancelled */ } }
      else { await copyText(location.href); toast('文章链接已复制'); }
      return;
    }
    const copy = target.closest<HTMLElement>('[data-copy-link]');
    if (copy) { await copyText(location.href); toast('链接已复制'); }
    const copyValue = target.closest<HTMLElement>('[data-copy-text]');
    if (copyValue) { await copyText(copyValue.dataset.copyText || ''); toast('内容已复制'); return; }
    const hashLink = target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (hashLink && !hashLink.classList.contains('skip-link') && hashLink.getAttribute('href') !== '#') {
      const id = decodeURIComponent((hashLink.getAttribute('href') || '').slice(1));
      const destination = document.getElementById(id);
      if (destination) { event.preventDefault(); history.pushState(null, '', `#${encodeURIComponent(id)}`); scrollToTarget(destination); }
    }
  });

  document.addEventListener('input', (event) => {
    if ((event.target as HTMLElement).matches('[data-command-input]')) {
      searchSelected = 0;
      renderSearchResults((event.target as HTMLInputElement).value);
    }
  });

  document.addEventListener('keydown', (event) => {
    const input = event.target as HTMLElement;
    const typing = input.matches('input, textarea, select, [contenteditable="true"]');
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault(); openSearch(); return;
    }
    if (event.key === '/' && !typing && !document.querySelector('dialog[open]')) {
      const tagSearch = document.querySelector<HTMLInputElement>('[data-tag-search]');
      if (tagSearch) { event.preventDefault(); tagSearch.focus(); return; }
      event.preventDefault(); openSearch(); return;
    }
    const dialog = document.querySelector<HTMLDialogElement>('[data-search-dialog]');
    if (!dialog?.open) return;
    if (event.key === 'Escape') { closeSearch(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!searchResults.length) return;
      searchSelected = (searchSelected + (event.key === 'ArrowDown' ? 1 : -1) + searchResults.length) % searchResults.length;
      renderSearchResults(document.querySelector<HTMLInputElement>('[data-command-input]')?.value || '', true);
      document.querySelector(`[data-command-index="${searchSelected}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    if (event.key === 'Enter' && searchResults.length) {
      event.preventDefault(); navigateSearch(searchSelected);
    }
  });

  document.addEventListener('click', (event) => {
    const dialog = document.querySelector<HTMLDialogElement>('[data-search-dialog]');
    if (dialog && event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeSearch();
    }
  });

  document.addEventListener('astro:before-swap', (event) => {
    stopSpeech();
    updateHistory(currentHistory?.progress || 0);
    const incoming = (event as unknown as { newDocument?: Document }).newDocument;
    if (incoming?.documentElement) {
      incoming.documentElement.dataset.theme = document.documentElement.dataset.theme || 'light';
      const meta = incoming.querySelector('meta[name="theme-color"]');
      meta?.setAttribute('content', document.documentElement.dataset.theme === 'dark' ? '#171717' : '#f2f2f2');
    }
  });
  document.addEventListener('astro:after-swap', () => {
    const saved = document.documentElement.dataset.theme;
    if (saved !== 'dark' && saved !== 'light') document.documentElement.dataset.theme = 'light';
    updateThemeButton();
  });
  document.addEventListener('astro:page-load', initPage);
  window.addEventListener('storage', (event) => {
    if (event.key === BOOKMARK_KEY) refreshBookmarkButtons();
    if (event.key === SETTINGS_KEY) applySettings();
  });

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const showUpdate = (worker: ServiceWorker | null) => {
      if (!worker) return;
      const notice = document.querySelector<HTMLElement>('[data-sw-update]');
      if (!notice) return;
      notice.hidden = false;
      const refresh = () => {
        if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' });
        else location.reload();
      };
      notice.querySelector('[data-sw-refresh]')?.addEventListener('click', refresh, { once: true });
      notice.querySelector('[data-sw-dismiss]')?.addEventListener('click', () => { notice.hidden = true; }, { once: true });
    };
    addEventListener('load', async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js');
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (refreshing) return;
          if (isInteractionActive()) {
            const notice = document.querySelector<HTMLElement>('[data-sw-update]');
            if (notice) {
              notice.hidden = false;
              const button = notice.querySelector<HTMLButtonElement>('[data-sw-refresh]');
              if (button) {
                button.textContent = '刷新页面';
                button.onclick = () => location.reload();
              }
            }
            return;
          }
          refreshing = true;
          location.reload();
        });
        const activateWhenSafe = (worker: ServiceWorker) => {
          if (isInteractionActive()) showUpdate(worker);
          else worker.postMessage({ type: 'SKIP_WAITING' });
        };
        if (registration.waiting) activateWhenSafe(registration.waiting);
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) activateWhenSafe(worker);
          });
        });
        setInterval(() => { registration.update().catch(() => {}); }, 60 * 60 * 1000);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => {});
        });
      } catch { /* offline or unsupported registration */ }
    });
  }
}

bindGlobal();
initPage();
