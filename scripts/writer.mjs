import { createHash, randomUUID } from 'node:crypto';
import {
  linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { parsePost, serializePost } from '../src/lib/post.js';

class WriterError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function checkOrigin(req) {
  const { host, origin } = req.headers;
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const expected = `${req.socket.encrypted ? 'https' : 'http'}://${host}`;
  if (!local || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i.test(host) ||
      ((req.method === 'POST' || origin) && origin !== expected)) {
    throw new WriterError(403, '请在本机通过 localhost 打开写作台。');
  }
}

async function readPayload(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new WriterError(415, '请使用 JSON 提交文章。');
  }
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2_000_000) throw new WriterError(413, '文章过长，请缩短后保存。');
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new WriterError(400, '文章数据格式有误。');
  }
}

function safeSlug(slug) {
  return typeof slug === 'string' && /^[\p{Script=Han}A-Za-z0-9_. -]+$/u.test(slug) &&
    !/^[. ]|[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d) *(?:\.|$)/i.test(slug) &&
    Buffer.byteLength(slug) <= 252;
}

function filePath(dir, slug) {
  if (!safeSlug(slug)) {
    throw new WriterError(400, '文章路径请用汉字、英文字母、数字、短横线或下划线，空格和点只能放在中间。');
  }
  return join(dir, `${slug}.md`);
}

function generateSlug(dir, title, date, suffix) {
  let stem = title.slice(0, 64).toLowerCase().replace(/[^\p{Script=Han}a-z0-9_]+/gu, '-').replace(/^-+|-+$/g, '');
  if (!safeSlug(stem)) stem = `post-${date}`;
  let slug = stem + suffix;
  for (let count = 2; lstatSync(filePath(dir, slug), { throwIfNoEntry: false }); count++) {
    slug = `${stem}-${count}${suffix}`;
  }
  return slug;
}

function digest(slug, source) {
  return createHash('sha256').update(slug).update('\0').update(source).digest('hex');
}

function readSource(dir, slug) {
  const path = filePath(dir, slug);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) throw new WriterError(404, '文章已移走或删除，请重新打开。');
  if (!stat.isFile() || stat.nlink !== 1) throw new WriterError(403, '只能编辑普通 Markdown 文件。');
  return readFileSync(path, 'utf8');
}

function readPost(dir, slug, summary = false) {
  const source = readSource(dir, slug);
  try {
    const post = parsePost(source, slug);
    if (slug.endsWith('.draft')) post.draft = true;
    if (summary) return { slug, title: post.title, date: post.date, draft: post.draft };
    return { post, revision: digest(slug, source) };
  } catch {
    throw new WriterError(422, `无法解析 ${slug}.md，请检查文章头部信息。`);
  }
}

function listPosts(dir) {
  const articles = [];
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    if (!file.isFile() || !file.name.endsWith('.md')) continue;
    const slug = file.name.slice(0, -3);
    if (!safeSlug(slug)) continue;
    try {
      articles.push(readPost(dir, slug, true));
    } catch (error) {
      if (!(error instanceof WriterError)) throw error;
      articles.push({ slug, title: `${file.name}（无法读取）`, date: '' });
    }
  }
  return articles.sort((a, b) => b.date.localeCompare(a.date));
}

function savePost(dir, payload) {
  const { post, revision } = payload ?? {};
  if (typeof post?.body !== 'string' || !post.body.trim()) throw new WriterError(400, '请填写正文。');
  if (typeof (post.slug ?? '') !== 'string' || typeof (post.description ?? '') !== 'string' ||
      typeof (post.category ?? '') !== 'string') throw new WriterError(400, '文章信息格式有误。');

  const editing = revision != null;
  if (editing && post.draft == null) post.draft = readPost(dir, post.slug).post.draft;
  let source;
  try {
    source = serializePost(post);
  } catch (error) {
    throw new WriterError(400, error.message);
  }
  let slug = post.slug;
  if (!editing) {
    const suffix = post.draft ? '.draft' : '';
    slug = slug ? slug.replace(/\.md$/i, '') : generateSlug(dir, post.title, post.date, suffix);
    if (post.draft && !slug.endsWith(suffix)) slug += suffix;
    if (!post.draft && slug.endsWith('.draft')) throw new WriterError(400, '请勿以 .draft 结尾，此路径仅用于草稿。');
  }
  const path = filePath(dir, slug);
  const temp = join(dir, `.${randomUUID()}.tmp`);
  writeFileSync(temp, source, { flag: 'wx' });
  try {
    if (editing) {
      // Check the current bytes immediately before the atomic replacement.
      if (digest(slug, readSource(dir, slug)) !== revision) {
        throw new WriterError(409, '本地文件已更改。请保留这份浏览器草稿，重新打开本地文章对照修改。');
      }
      renameSync(temp, path);
    } else {
      linkSync(temp, path); // Exclusive creation, including on case-insensitive filesystems.
    }
  } finally {
    if (!editing || lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
  }
  return { post: { ...post, slug }, revision: digest(slug, source) };
}

export default {
  name: 'local-writer',
  apply: 'serve',
  configureServer(server) {
    const dir = join(server.config.root, 'posts');
    const endpoint = `${server.config.base.replace(/\/$/, '')}/__writer/posts`;
    server.middlewares.use(async (req, res, next) => {
      const [path, query] = req.url.split('?');
      if (path !== endpoint && path !== `${endpoint}/`) return next();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      try {
        checkOrigin(req);
        const write = req.method === 'POST';
        if (!write && req.method !== 'GET') throw new WriterError(405, '请求方式有误。');
        const payload = write ? await readPayload(req) : null;
        const stat = lstatSync(dir, { throwIfNoEntry: false });
        if (stat && !stat.isDirectory()) throw new WriterError(403, 'posts 必须是普通目录。');
        const slug = new URLSearchParams(query).get('slug');
        if (write && !stat) mkdirSync(dir);
        const result = write ? savePost(dir, payload) : slug !== null ? readPost(dir, slug) : stat ? listPosts(dir) : [];
        res.end(JSON.stringify(result));
      } catch (error) {
        if (error.code === 'EEXIST') error = new WriterError(409, '文章路径已存在，请换一个路径或留空自动生成。');
        res.statusCode = error instanceof WriterError ? error.status : 500;
        res.end(JSON.stringify({ error: error instanceof WriterError ? error.message : '读写失败，请检查本地文件和目录权限。' }));
      }
    });
  },
};
