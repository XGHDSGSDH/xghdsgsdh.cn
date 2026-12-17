import { parsePost } from './post.js';
import { renderMarkdown } from './markdown.js';
import { href } from './site.js';

function index(files) {
  const posts = [];
  for (const [file, source] of Object.entries(files)) {
    const slug = file.split('/').pop().slice(0, -3);
    const post = parsePost(source, slug);
    if (post.draft) continue;
    const { text, headings, html } = renderMarkdown(post.body, href(''));
    const words = text.match(/\p{Script=Han}|[\p{Script=Latin}\p{N}]+/gu)?.length ?? 0;
    posts.push({ ...post, html, text, headings, minutes: Math.max(1, Math.ceil(words / 400)) });
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

const published = index(import.meta.glob(['/posts/*.md', '!/posts/*.draft.md', '!/posts/~$*'], {
  eager: true, query: '?raw', import: 'default',
}));
// Sample writing illustrates an empty site locally, never on GitHub Pages.
export const examples = import.meta.env.DEV && published.length === 0;
export const posts = examples
  ? index(import.meta.glob('/examples/*.md', { eager: true, query: '?raw', import: 'default' }))
  : published;
