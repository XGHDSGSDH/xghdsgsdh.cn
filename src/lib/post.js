import { parse, stringify } from 'yaml';

function normalize(meta, body, slug) {
  const fail = (message) => { throw new Error(`${slug}.md：${message}`); };
  const { title, date, category, description, tags, draft } = meta;
  if (typeof title !== 'string' || !title.trim()) fail('请填写文章标题');
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    fail('请填写有效日期，格式 YYYY-MM-DD');
  }
  if (draft != null && typeof draft !== 'boolean') fail('draft 必须为 true 或 false');
  if (tags != null && (!Array.isArray(tags) || tags.some(tag => typeof tag !== 'string'))) {
    fail('请将标签写成列表，例如 [生活, 阅读]');
  }
  if (typeof body !== 'string' || (!draft && !body.trim())) fail('正文不能为空');
  return {
    slug, title: title.trim(), date, category: category?.trim() || '随笔',
    description: description?.trim() || '',
    tags: [...new Set((tags ?? []).map(tag => tag.trim()).filter(Boolean))],
    draft: draft ?? false, body,
  };
}

export function parsePost(source, slug) {
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  if (!match) throw new Error(`${slug}.md：请在开头用 --- 分隔标题、日期等信息`);
  const meta = parse(match[1]);
  const body = source.slice(match[0].length).replace(/^\r?\n/, '');
  return normalize(meta, body, slug);
}

export function serializePost(post) {
  const { slug, body, ...meta } = normalize(post, post.body, post.slug || '新文章');
  if (!meta.draft) delete meta.draft;
  return `---\n${stringify(meta)}---\n\n${body}${body.endsWith('\n') ? '' : '\n'}`;
}
