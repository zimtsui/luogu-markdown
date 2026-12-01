# Luogu Markdown 编译器

[![NPM Version](https://img.shields.io/npm/v/@zimtsui/luogu-markdown?style=flat-square)](https://www.npmjs.com/package/@zimtsui/luogu-markdown)

## 快速开始

```ts
import { compile } from '@zimtsui/luogu-markdown';
const html = await compile('# Hello');
```

```html
<article class="luogu-markdown">
    <!-- compile 返回的 HTML -->
</article>
```

## 保留 Markdown 中的原始 HTML

```ts
const markdown = '<b>文字</b>';
const html = await compile(markdown, { allowRawHtml: true });
```

## 深层嵌套

```ts
const markdown = '>   '.repeat(100) + 'Hello';
const html = await compile(markdown, { maxNestingDepth: 100 });
```
