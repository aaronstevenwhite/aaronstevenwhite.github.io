import Fuse from 'fuse.js';

export interface SearchItem {
  type: string;
  title: string;
  url: string;
  description?: string;
  keywords?: string;
}

let active: HTMLDialogElement | null = null;
let keyBinding: AbortController | undefined;
let loadIndex: Promise<SearchItem[]> | undefined;

function loadItems() {
  loadIndex ??= fetch('/search-index.json').then(async result => {
    if (!result.ok) throw new Error(String(result.status));
    return await result.json() as SearchItem[];
  }).catch(error => { loadIndex = undefined; throw error; });
  return loadIndex;
}

export function bindSiteSearch() {
  const dialog = document.querySelector<HTMLDialogElement>('#site-search');
  if (!dialog || active === dialog) return;
  active = dialog;
  const input = dialog.querySelector<HTMLInputElement>('#site-query')!;
  const scope = dialog.querySelector<HTMLSelectElement>('#site-scope')!;
  const results = dialog.querySelector<HTMLUListElement>('#site-search-results')!;
  const status = dialog.querySelector<HTMLElement>('#site-search-status')!;
  const trigger = document.getElementById('search-trigger');
  let items: SearchItem[] | undefined;
  let fuse: Fuse<SearchItem> | undefined;
  let opener: HTMLElement | null = null;
  function update() {
    if (!items) return;
    const query = input.value.trim();
    const pool = query
      ? (fuse ??= new Fuse(items, {
          keys: [{ name: 'title', weight: 3 }, 'keywords', 'description'],
          threshold: .36,
          ignoreLocation: true,
        })).search(query).map(match => match.item)
      : scope.value ? items : items.filter(item => item.type === 'Page');
    const matches = pool.filter(item => !scope.value || item.type === scope.value);
    const max = 30;
    status.textContent = query || scope.value
      ? matches.length > max ? `Showing ${max} of ${matches.length} results`
      : `${matches.length} ${matches.length === 1 ? 'result' : 'results'}`
      : 'Browse pages or enter a search.';
    results.replaceChildren(...matches.slice(0, max).map(item => {
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.href = item.url;
      const title = document.createElement('strong');
      title.textContent = item.title;
      const description = document.createElement('small');
      description.textContent = [item.type, item.description].filter(Boolean).join(' / ');
      link.append(title, description);
      row.append(link);
      return row;
    }));
  }

  async function open() {
    if (!dialog || dialog.open) return;
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    input.focus();
    if (items) { update(); return; }
    status.textContent = 'Loading search…';
    scope.disabled = true;
    try {
      items = await loadItems();
      if (active !== dialog) return;
      const types = [...new Set(items.map(item => item.type))].sort();
      scope.replaceChildren(new Option('All', ''), ...types.map(type => new Option(type, type)));
      scope.disabled = false;
      update();
    } catch {
      status.textContent = 'Search could not load. Close and reopen it to retry.';
    }
  }
  if (trigger) trigger.onclick = open;
  input.oninput = update;
  scope.onchange = update;
  dialog.onclick = event => {
    if (event.target === dialog) {
      const { left, right, top, bottom } = dialog.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
    }
    if ((event.target as HTMLElement).closest('a') && !event.metaKey && !event.ctrlKey) dialog.close();
  };
  dialog.onclose = () => opener?.focus();
  dialog.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    const links = Array.from(results.querySelectorAll('a'));
    if (event.target === input && event.key === 'Enter' && links.length) {
      event.preventDefault();
      links[0].click();
    }
    if (!['ArrowUp', 'ArrowDown'].includes(event.key) || event.target === scope || !links.length) return;
    const index = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.target !== input && index === -1) return;
    event.preventDefault();
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    (links[next] || (index === -1 ? links.at(-1) : input))?.focus();
  };
  keyBinding?.abort();
  keyBinding = new AbortController();
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else void open();
    } else if (event.key === '/' && !dialog.open && !event.metaKey && !event.ctrlKey && !event.altKey && !(event.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) {
      event.preventDefault();
      void open();
    }
  }, { signal: keyBinding.signal });
}
