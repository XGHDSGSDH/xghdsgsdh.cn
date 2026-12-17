import { renderMarkdown } from '../lib/markdown.js';
import { parsePost, serializePost } from '../lib/post.js';
import { articleUrl, href } from '../lib/site.js';

const form = document.querySelector('#writer');
const fields = form.elements;
const lock = form.querySelector('fieldset');
const picker = fields.documents;
const drafts = form.querySelector('#drafts');
const articles = form.querySelector('#articles');
const status = form.querySelector('#storage-note');
const warning = form.querySelector('#writer-error');
const link = form.querySelector('#view-post');
const pad = form.querySelector('.writer-pad');
const preview = form.querySelector('#preview article');
const prefix = `${location.pathname}:draft:`;
const lastOpened = `${location.pathname}:active`;
const names = ['title', 'date', 'category', 'slug', 'tags', 'description', 'body'];
let active = '';
let stored = null;
let revision = null;
let fileDraft = false;
let changed = false;
let autosave, redraw;

function blank() {
  const now = new Date();
  const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return { post: { date, category: '随笔', tags: [] }, revision: null };
}

function values() {
  const post = Object.fromEntries(names.map(name => [name, fields[name].value]));
  post.draft = fileDraft;
  return post;
}

function article() {
  const post = values();
  post.tags = post.tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean);
  return post;
}

function error(message = '') {
  warning.textContent = message;
  warning.hidden = !message;
}

function render() {
  clearTimeout(redraw);
  const { html, text } = renderMarkdown(fields.body.value, href(''));
  preview.innerHTML = html;
  form.querySelector('#character-count').textContent = `${text.replace(/\s/g, '').length} 字`;
}

function pane(view) {
  pad.dataset.view = view;
  for (const button of pad.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.pane === view));
  }
}

async function request(query = '', payload) {
  const response = await fetch(href('/__writer/posts') + query, payload && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function busy(action) {
  lock.disabled = true;
  error();
  try {
    await action();
  } catch (err) {
    error(err.message);
    picker.value = active;
  } finally {
    lock.disabled = false;
  }
}

function addOption(group, key, post) {
  let item = Array.from(group.children).find(option => option.value === key);
  if (!item) {
    item = new Option('', key);
    group.append(item);
  }
  const title = post.title || '未命名';
  item.text = group === drafts ? `草稿 · ${title}` : `${post.draft ? '文件草稿' : post.date} · ${title} (${post.slug}.md)`;
}

function select(key) {
  active = picker.value = key;
  fields.discard.hidden = !key.startsWith(prefix);
  try {
    localStorage.setItem(lastOpened, key);
  } catch {
    status.textContent = '此浏览器无法记录上次打开的文章。';
  }
}

// Keep a separate snapshot per unfinished article, including its original disk revision.
function stash() {
  clearTimeout(autosave);
  if (!changed) return true;
  const post = values();
  try {
    let key = active;
    if (!key.startsWith(prefix) || localStorage.getItem(key) !== stored) key = prefix + crypto.randomUUID();
    const snapshot = JSON.stringify({ post, revision });
    localStorage.setItem(key, snapshot);
    stored = snapshot;
    addOption(drafts, key, post);
    select(key);
    changed = false;
    status.textContent = `草稿已自动保存到此浏览器${fileDraft ? ' · 保存到本地后仍为隐藏文章' : ''}`;
    return true;
  } catch {
    status.textContent = '浏览器无法保存草稿，请先保存到本地或导出。';
    return false;
  }
}

function removeDraft() {
  if (!active.startsWith(prefix)) return;
  if (localStorage.getItem(active) === stored) localStorage.removeItem(active);
  picker.selectedOptions[0].remove();
}

function display({ post, revision: version }, key = '', snapshot = null) {
  revision = version;
  stored = snapshot;
  fileDraft = post.draft ?? false;
  changed = false;
  for (const name of names) {
    const value = post[name];
    fields[name].value = Array.isArray(value) ? value.join('，') : value ?? '';
  }
  fields.slug.readOnly = !!revision;
  link.hidden = !revision || fileDraft || !!stored;
  if (!link.hidden) link.href = articleUrl(post.slug);
  status.textContent = stored ? '已恢复浏览器草稿' : revision ? `本地${fileDraft ? '草稿' : '文章'} · posts/${post.slug}.md` : '新文章 · 输入后自动保存草稿';
  pane('edit');
  render();
  select(key);
}

async function open(key) {
  if (!key) return display(blank());
  if (key.startsWith(prefix)) {
    const snapshot = localStorage.getItem(key);
    if (!snapshot) throw new Error('这份草稿已在另一个窗口移除，请刷新列表。');
    return display(JSON.parse(snapshot), key, snapshot);
  }
  display(await request(`?slug=${encodeURIComponent(key.slice(5))}`), key);
}

function switchTo(key) {
  if (!stash()) {
    picker.value = active;
    return;
  }
  return busy(() => open(key));
}

picker.addEventListener('change', () => switchTo(picker.value));
fields['new-post'].onclick = async () => {
  await switchTo('');
  fields.title.focus();
};
fields.discard.onclick = () => {
  if (!confirm('删除当前浏览器草稿？本地文章文件不会改动。')) return;
  clearTimeout(autosave);
  removeDraft();
  error();
  display(blank());
};
form.oninput = event => {
  if (!event.target.name) return;
  changed = true;
  link.hidden = true;
  error();
  status.textContent = '正在保存浏览器草稿…';
  clearTimeout(autosave);
  autosave = setTimeout(stash, 250);
  if (event.target === fields.body) {
    clearTimeout(redraw);
    redraw = setTimeout(render, 90);
  }
};
window.addEventListener('beforeunload', event => {
  if (!stash()) {
    event.preventDefault();
    event.returnValue = true;
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stash(); });

form.onsubmit = event => {
  event.preventDefault();
  stash();
  const editingBody = document.activeElement === fields.body;
  const { selectionStart, selectionEnd, scrollTop } = fields.body;
  busy(async () => {
    const result = await request('', { post: article(), revision });
    const key = `file:${result.post.slug}`;
    removeDraft();
    addOption(articles, key, result.post);
    display(result, key);
    status.textContent = `已保存到 posts/${result.post.slug}.md${fileDraft ? '（仍为草稿）' : ''}`;
  }).then(() => {
    if (editingBody) {
      fields.body.focus({ preventScroll: true });
      fields.body.setSelectionRange(selectionStart, selectionEnd);
      fields.body.scrollTop = scrollTop;
    }
  });
};
window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    if (!lock.disabled) form.requestSubmit();
  }
});
for (const button of pad.querySelectorAll('button')) button.onclick = () => pane(button.dataset.pane);
fields.body.oninvalid = () => pane('edit');

const fileInput = fields['markdown-file'];
fields['import-post'].onclick = () => fileInput.click();
fileInput.onchange = () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file || !stash()) return;
  busy(async () => {
    const body = await file.text();
    const title = file.name.replace(/\.m(?:d|arkdown)$/i, '');
    const post = /^\uFEFF?---[ \t]*\r?\n/.test(body) ? parsePost(body, '') : { ...blank().post, title, body };
    display({ post, revision: null });
    changed = true;
    stash();
  });
};
fields['export-post'].onclick = () => {
  if (!form.reportValidity()) return;
  const post = article();
  try {
    const source = serializePost(post);
    const download = document.createElement('a');
    download.download = `${post.slug || post.title}.md`;
    download.href = URL.createObjectURL(new Blob([source], { type: 'text/markdown' }));
    download.click();
    setTimeout(() => URL.revokeObjectURL(download.href), 1000);
  } catch (err) {
    error(err.message);
  }
};

busy(async () => {
  let key = '';
  try {
    for (const id of Object.keys(localStorage)) {
      if (id.startsWith(prefix)) addOption(drafts, id, JSON.parse(localStorage.getItem(id)).post);
    }
    key = localStorage.getItem(lastOpened) || '';
  } catch {
    error('无法读取浏览器草稿，请先检查浏览器存储设置。');
  }
  if (key.startsWith(prefix)) await open(key);
  else display(blank());
  for (const post of await request()) addOption(articles, `file:${post.slug}`, post);
  if (key.startsWith('file:')) await open(key);
});
