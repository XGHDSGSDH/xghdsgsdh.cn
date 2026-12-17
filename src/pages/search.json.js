import { posts } from '../lib/posts.js';
import { articleUrl } from '../lib/site.js';

export function GET() {
  return Response.json(posts.map(({ title, category, tags, text, slug, date }) => ({
    title, labels: [category, ...tags].join(' · '), text, date, path: articleUrl(slug),
  })));
}
