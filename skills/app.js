// Skills directory: live search, category chips, sort, lazy cards and install commands.
// Data: directory.json, written by oss/_tools/build-skills-hub.mjs.
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const root = document.documentElement;
const BATCH = 60;

$('#theme')?.addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch { /* private mode */ }
});

const input = $('#q');
const grid = $('#grid');
const count = $('#count');
const sortBox = $('#sort');
const chips = $('#chips');
const toast = $('#toast');
let toastTimer;
function say(text) {
  toast.textContent = text;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), 2200);
}
async function copy(text, button) {
  const label = button?.textContent;
  try {
    await navigator.clipboard.writeText(text);
    if (button) button.textContent = 'Copied';
    say(`Copied: ${text.length > 70 ? `${text.slice(0, 67)}...` : text}`);
  } catch {
    const code = button?.parentElement.querySelector('code');
    if (code) getSelection().selectAllChildren(code);
    if (button) button.textContent = 'Selected';
    say('Press Ctrl+C or Cmd+C to copy the selected command');
  }
  if (button) setTimeout(() => { button.textContent = label; }, 1500);
}

// ---------- data ----------
const data = await fetch('directory.json').then((r) => r.json());
const groups = data.groups;
const byId = new Map(groups.map((g, i) => [g.id, i]));
const fold = (s) => s.toLowerCase().replaceAll('-', ' ');
const skills = data.skills.map(([name, scope, rest, g, checked, network = []], order) => ({
  name, scope, rest, g, checked, network, order,
  n: fold(name), d: fold(`${scope} ${rest}`), c: fold(`${groups[g].title} ${groups[g].repo}`),
}));

// ---------- search ----------
// Every word has to appear somewhere. A word in the name counts most, then the description, then the collection.
function score(s, words, phrase) {
  let total = s.n === phrase ? 1000 : s.n.startsWith(phrase) ? 300 : s.n.includes(phrase) && words.length > 1 ? 200 : 0;
  for (const w of words) {
    const stem = w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w;
    let best = 0;
    if (s.n.includes(stem)) best = (` ${s.n}`.includes(` ${stem}`) ? 100 : 60);
    else if (s.d.includes(stem)) best = (s.d.indexOf(stem) < s.scope.length ? 14 : 10);
    else if (s.c.includes(stem)) best = 4;
    else return 0;
    total += best;
  }
  return total;
}

const state = { q: '', cat: '', sort: 'best' };
let results = [];
let shown = 0;

function run() {
  const phrase = fold(state.q).trim().replace(/\s+/g, ' ');
  const words = phrase.split(' ').filter(Boolean);
  const gi = state.cat ? byId.get(state.cat) : undefined;
  let list = gi === undefined ? skills : skills.filter((s) => s.g === gi);
  if (words.length) {
    list = list.map((s) => ({ s, r: score(s, words, phrase) })).filter((x) => x.r > 0);
    if (state.sort === 'best') list.sort((a, b) => b.r - a.r || a.s.order - b.s.order);
    list = list.map((x) => x.s);
  } else list = [...list];
  if (state.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  if (state.sort === 'collection') list.sort((a, b) => a.order - b.order);
  results = list;
  shown = 0;
  grid.textContent = '';
  more();
  const n = results.length;
  const where = gi === undefined ? '' : ` in ${groups[gi].title}`;
  count.textContent = n
    ? `${n.toLocaleString('en-US')} ${n === 1 ? 'skill' : 'skills'}${words.length ? ` match "${state.q.trim()}"` : ''}${where}`
    : `No skill matches "${state.q.trim()}"${where}.`;
  if (!n) grid.innerHTML = `<div class="empty"><p>Try one word, such as "invoice" or "SEO"${gi === undefined ? '' : ', or search all categories'}.</p><button type="button" data-clear>Clear search</button></div>`;
}

const card = (s) => {
  const g = groups[s.g];
  const url = `${g.view}${s.name}/`;
  return `<article class="card"><h3><a href="${url}">${esc(s.name)}</a></h3><p class="desc">${esc(s.scope)}</p><p class="meta"><a class="coll" href="#${g.id}">${esc(g.title)}</a>${s.checked === 1 ? '<a class="ok" href="#checks">Checked</a>' : ''}${s.network.length ? '<span class="net">Uses network</span>' : ''}</p><div class="acts"><button type="button" class="install-btn" data-i="${s.order}" aria-haspopup="dialog">Copy install<span class="sr"> for ${esc(s.name)}</span></button><a class="view" href="${url}">View<span class="sr"> ${esc(s.name)}</span></a></div></article>`;
};
function more() {
  if (shown >= results.length) return;
  grid.insertAdjacentHTML('beforeend', results.slice(shown, shown + BATCH).map(card).join(''));
  shown += BATCH;
}
new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) more(); }, { rootMargin: '1200px 0px' }).observe($('#sentinel'));

// ---------- URL: ?q= and #category stay in sync, so a search can be shared ----------
function readUrl() {
  const p = new URLSearchParams(location.search);
  state.q = p.get('q') ?? '';
  state.sort = ['name', 'collection'].includes(p.get('sort')) ? p.get('sort') : 'best';
  const h = decodeURIComponent(location.hash.slice(1));
  state.cat = byId.has(h) ? h : '';
  input.value = state.q;
  sortBox.value = state.sort;
  markChip();
}
function writeUrl() {
  const p = new URLSearchParams();
  if (state.q.trim()) p.set('q', state.q.trim());
  if (state.sort !== 'best') p.set('sort', state.sort);
  const url = `${location.pathname}${p.toString() ? `?${p}` : ''}${state.cat ? `#${state.cat}` : ''}`;
  if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
}
function markChip() {
  let active;
  for (const a of chips.querySelectorAll('a')) {
    const on = a.getAttribute('href').slice(1) === state.cat;
    if (on) { a.setAttribute('aria-current', 'true'); active = a; } else a.removeAttribute('aria-current');
  }
  showChip(active);
}
// The chosen category must stay visible: open the folded list, or scroll the one-line list on phones.
function showChip(a) {
  if (!a) return;
  if (chips.classList.contains('fold') && !chips.classList.contains('open') && a.offsetTop - chips.offsetTop >= chips.clientHeight) moreBtn?.click();
  if (chips.scrollWidth > chips.clientWidth) chips.scrollTo({ left: a.offsetLeft - chips.offsetLeft - 16 });
}

let frame;
input.addEventListener('input', () => {
  state.q = input.value;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => { run(); writeUrl(); });
});
$('form.search').addEventListener('submit', (e) => { e.preventDefault(); input.blur(); grid.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
sortBox.addEventListener('change', () => { state.sort = sortBox.value; run(); writeUrl(); });

// Category links (chips and the collection name on a card) change the filter without jumping down the page.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || !(a.closest('#chips') || a.classList.contains('coll')) || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  e.preventDefault();
  const id = a.getAttribute('href').slice(1);
  state.cat = state.cat === id && a.classList.contains('coll') ? '' : id;
  markChip(); run(); writeUrl();
  if (a.classList.contains('coll')) $('.bar').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
window.addEventListener('hashchange', () => {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h && !byId.has(h)) return; // an ordinary page anchor, such as #checks
  readUrl(); run();
});
for (const a of document.querySelectorAll('.try a')) a.addEventListener('click', (e) => { e.preventDefault(); input.value = a.dataset.q; input.dispatchEvent(new Event('input')); input.focus(); });
grid.addEventListener('click', (e) => { if (e.target.closest('[data-clear]')) { input.value = ''; state.q = ''; state.cat = ''; markChip(); run(); writeUrl(); input.focus(); } });

// "/" focuses the search box; Esc clears it.
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable && !$('#install').open) {
    e.preventDefault(); input.focus(); input.select();
  }
});
input.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (input.value) { e.preventDefault(); input.value = ''; input.dispatchEvent(new Event('input')); } else input.blur();
});

// Placeholder examples change every few seconds while the box is empty and not focused.
const examples = [...document.querySelectorAll('.try a')].map((a) => a.dataset.q);
let ex = 0;
const narrow = matchMedia('(max-width: 34rem)');
const hint = () => {
  input.placeholder = narrow.matches ? `Search ${skills.length.toLocaleString('en-US')} skills` : `Search ${skills.length.toLocaleString('en-US')} skills, for example "${examples[ex]}"`;
};
if (examples.length) {
  hint();
  narrow.addEventListener('change', hint);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setInterval(() => {
      if (input.value || document.activeElement === input) return;
      ex = (ex + 1) % examples.length;
      hint();
    }, 3200);
  }
}

// Long category list: two rows, with a button to show them all.
const moreBtn = $('#more');
function fitChips() {
  chips.classList.remove('open');
  const wide = matchMedia('(min-width: 48rem)').matches;
  chips.classList.toggle('fold', wide);
  moreBtn.hidden = !wide || chips.scrollHeight <= chips.clientHeight + 2;
  moreBtn.setAttribute('aria-expanded', 'false');
}
moreBtn.addEventListener('click', () => {
  const open = chips.classList.toggle('open');
  moreBtn.setAttribute('aria-expanded', String(open));
  moreBtn.textContent = open ? 'Show fewer categories' : `Show all ${groups.length + 1} categories`;
});
addEventListener('resize', () => { if (!chips.classList.contains('open')) fitChips(); });

// ---------- install dialog ----------
const dialog = $('#install');
const tabsEl = $('.tabs', dialog);
const panelsEl = $('#install-panels');
const cmd = (code) => `<div class="cmd"><code>${esc(code)}</code><button type="button" class="copy">Copy</button></div>`;
const ghLink = (g, s) => `https://github.com/asimcreative/${g.repo}/tree/main/${g.path}/${s.name}`;

function methods(s) {
  const g = groups[s.g];
  const list = [];
  if (g.plugin) list.push({ id: 'claude', label: 'Claude Code', html: `<p>Add the marketplace once, then install the plugin. The plugin holds ${g.plugin === g.repo ? `the whole ${esc(g.title)} collection` : `the ${esc(g.title.replace(/^Web dev: /, ''))} category of ${g.repo}`} (${g.count} skills); Claude Code uses a skill when your request matches it.</p>${cmd(`/plugin marketplace add asimcreative/${g.repo}`)}${cmd(`/plugin install ${g.plugin}@${g.repo}`)}<p class="small">Type these in Claude Code, one at a time. For only this one skill, use the Any agent tab and pick Claude Code from the list.</p>` });
  if (g.npx) list.push({ id: 'npx', label: 'Any agent', html: `<p>For Codex, Cursor, GitHub Copilot, Claude Code and other agents that read SKILL.md files. The installer asks which of your agents to add it to${g.node ? ` (needs Node.js ${g.node} or newer)` : ''}.</p>${cmd(`npx skills add asimcreative/${g.repo} --skill ${s.name}`)}` });
  list.push({ id: 'hand', label: 'By hand', html: `<p>Download the collection, then copy this skill's folder into your agent's skills folder. <code>.claude/skills/</code> is the Claude Code folder for one project; other agents have their own skills folder.</p>${cmd(`git clone --depth 1 https://github.com/asimcreative/${g.repo}.git`)}${cmd(`mkdir -p .claude/skills && cp -r ${g.repo}/${g.path}/${s.name} .claude/skills/`)}<p class="small">Commands for macOS, Linux and Git Bash on Windows. <a href="${ghLink(g, s)}">Read the files on GitHub first</a>.</p>` });
  return list;
}
let pick = (() => { try { return localStorage.getItem('install-tab') || 'claude'; } catch { return 'claude'; } })();
let tabs = [];
function select(id, focus) {
  const t = tabs.find((x) => x.id === id) ?? tabs[0];
  for (const b of tabsEl.children) {
    const on = b.dataset.id === t.id;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  }
  for (const p of panelsEl.children) p.hidden = p.dataset.id !== t.id;
  return t.id;
}
function openInstall(s, opener) {
  const g = groups[s.g];
  tabs = methods(s);
  $('#install-title').innerHTML = `Install <code>${esc(s.name)}</code>`;
  tabsEl.innerHTML = tabs.map((t) => `<button type="button" role="tab" id="tab-${t.id}" data-id="${t.id}" aria-controls="panel-${t.id}">${t.label}</button>`).join('');
  panelsEl.innerHTML = tabs.map((t) => `<div role="tabpanel" id="panel-${t.id}" data-id="${t.id}" aria-labelledby="tab-${t.id}" tabindex="0">${t.html}</div>`).join('');
  const net = s.network.length
    ? `<span class="net-note"><span class="net">Uses network</span> A script that SKILL.md names reaches the network when you run it: ${s.network.map((n) => esc(n)).join('. ')}.</span>`
    : '';
  $('#install-check').innerHTML = s.checked === 1
    ? `<span class="ok">Checked</span> This skill passed the <a href="#checks">static file check</a>. From ${esc(g.title)}. <a href="${g.view}${s.name}/">View the skill</a>.${net}`
    : `Not marked Checked: ${esc((s.checked || []).join('; '))}. <a href="#checks">What the check means</a>. <a href="${g.view}${s.name}/">View the skill</a>.`;
  select(pick);
  dialog.from = opener;
  dialog.showModal();
  tabsEl.querySelector('[aria-selected="true"]').focus();
}
grid.addEventListener('click', (e) => {
  const b = e.target.closest('.install-btn');
  if (b) openInstall(skills[+b.dataset.i], b);
});
tabsEl.addEventListener('click', (e) => {
  const b = e.target.closest('[role="tab"]');
  if (!b) return;
  pick = select(b.dataset.id);
  try { localStorage.setItem('install-tab', pick); } catch { /* private mode */ }
});
tabsEl.addEventListener('keydown', (e) => {
  const i = tabs.findIndex((t) => t.id === document.activeElement?.dataset.id);
  if (i < 0) return;
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (j === undefined) return;
  e.preventDefault();
  pick = select(tabs[(j + tabs.length) % tabs.length].id, true);
});
panelsEl.addEventListener('click', (e) => {
  const b = e.target.closest('button.copy');
  if (b) copy(b.parentElement.querySelector('code').textContent, b);
});
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close();
  if (e.target.closest('a[href="#checks"]')) dialog.close();
});
dialog.addEventListener('close', () => dialog.from?.focus());

// The full A to Z list is open in the HTML so every link is visible without JavaScript; on phones it starts folded.
if (matchMedia('(max-width: 48rem)').matches) $('.az details')?.removeAttribute('open');

// ---------- start ----------
fitChips();
readUrl();
run();
if (state.cat) $('.bar').scrollIntoView({ block: 'start' });
