import { defineConfig } from 'astro/config';
import writer from './scripts/writer.mjs';

// configure-pages returns the correct URL both before and after connecting a domain.
const url = new URL(process.env.PAGES_URL || 'https://xghdsgsdh.cn');
export default defineConfig({
  site: url.origin,
  base: url.pathname,
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  server: { host: '127.0.0.1', port: 4321 },
  vite: { plugins: [writer] },
});
