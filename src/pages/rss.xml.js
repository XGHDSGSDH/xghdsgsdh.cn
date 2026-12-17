import rss from '@astrojs/rss';
import { name, tagline, articleUrl, href } from '../lib/site.js';
import { posts } from '../lib/posts.js';

export function GET({ site, url }) {
  const root = import.meta.env.DEV ? url.origin : site;
  return rss({
    title: name,
    description: tagline,
    site: new URL(href('/'), root),
    customData: '<language>zh-CN</language>',
    items: posts.map(post => ({
      title: post.title,
      link: new URL(articleUrl(post.slug), root).href,
      description: post.description || post.text.slice(0, 150),
      pubDate: new Date(post.date),
      categories: [post.category, ...post.tags],
    })),
  });
}
