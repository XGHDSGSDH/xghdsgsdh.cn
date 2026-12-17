import MarkdownIt from 'markdown-it';

// The writer preview and the public article use exactly the same HTML policy.
const md = new MarkdownIt({ html: false, linkify: true });

export function renderMarkdown(body, base = '') {
  const tokens = md.parse(body, {});
  const headings = [];
  const lines = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'inline') {
      let line = '';
      for (const part of token.children) {
        line += part.content;
        if (base && (part.type === 'image' || part.type === 'link_open')) {
          const attr = part.type === 'image' ? 'src' : 'href';
          const value = part.attrGet(attr);
          if (/^\/(?!\/)/.test(value)) part.attrSet(attr, base + value);
        }
      }
      const opener = tokens[index - 1];
      if (opener.type === 'heading_open' && ['h2', 'h3'].includes(opener.tag)) {
        const id = `section-${headings.length + 1}`;
        opener.attrSet('id', id);
        headings.push({ id, label: line, level: opener.tag });
      }
      lines.push(line);
    } else if (token.type === 'fence' || token.type === 'code_block') {
      lines.push(token.content);
    }
  }
  return { html: md.renderer.render(tokens, md.options, {}), headings, text: lines.join(' ') };
}
