import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, escapeHtml, safeUrl } from '../../src/lib/markdown.js';

test('escapa HTML vindo do modelo', () => {
  const html = renderMarkdown('<img src=x onerror=alert(1)> <script>alert(1)</script>');
  assert.ok(!/<img|<script/i.test(html));
  assert.match(html, /&lt;img/);
});

test('links só aceitam http(s)/mailto', () => {
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('data:text/html,hi'), null);
  assert.equal(safeUrl('https://exemplo.com/a?b=1'), 'https://exemplo.com/a?b=1');
  const html = renderMarkdown('[clique](javascript:alert(1)) e [site](https://ok.com)');
  assert.ok(!html.includes('javascript:'));
  assert.match(html, /<a href="https:\/\/ok\.com\/" target="_blank" rel="noopener noreferrer nofollow">site<\/a>/);
});

test('atributos não escapam das aspas', () => {
  const html = renderMarkdown('[x](https://a.com/"onmouseover="alert(1))');
  assert.ok(!/"onmouseover=/.test(html));
});

test('formatação básica', () => {
  const html = renderMarkdown('# Título\n\n**negrito** e *itálico* e `code`\n\n- a\n- b\n\n1. um\n2. dois\n\n> citação\n\n```js\nconst x = 1 < 2;\n```');
  assert.match(html, /<h3>Título<\/h3>/);
  assert.match(html, /<strong>negrito<\/strong>/);
  assert.match(html, /<em>itálico<\/em>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
  assert.match(html, /<ol><li>um<\/li><li>dois<\/li><\/ol>/);
  assert.match(html, /<blockquote>citação<\/blockquote>/);
  assert.match(html, /<pre><code data-lang="js">const x = 1 &lt; 2;<\/code><\/pre>/);
});

test('bloco de código aberto (streaming) não quebra', () => {
  assert.match(renderMarkdown('```\nparcial'), /<pre><code>parcial<\/code><\/pre>/);
});

test('escapeHtml cobre aspas simples e duplas', () => {
  assert.equal(escapeHtml(`"'<>&`), '&quot;&#39;&lt;&gt;&amp;');
});
