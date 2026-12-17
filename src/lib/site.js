export const name = 'XGHDSGSDH';
export const tagline = '写点小文章，做点小工具，记录有意思的事。';
const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export const href = (path) => base + path;
export const articleUrl = (slug) => href(`/blog/${encodeURIComponent(slug)}/`);
export const filterUrl = (field, value) => href(`/blog/?${field}=${encodeURIComponent(value)}`);
