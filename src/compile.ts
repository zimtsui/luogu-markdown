import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { limitNesting } from './nesting.ts';
import {
    alignTransform,
    bilibiliVideoTransform,
    luoguDirective,
    luoguDirectiveTransform,
} from './remark-luogu.ts';
import {
    codeBlockTransform,
    restrictResourceUrls,
    sourceLineTransform,
    tableSpanTransform,
} from './rehype-luogu.ts';

function createMarkdownProcessor(allowRawHtml: boolean, maxNestingDepth: number) {
    return unified()
        .use(remarkParse)
        .use(limitNesting, maxNestingDepth)
        .use(remarkMath)
        .use(remarkGfm)
        .use(luoguDirective)
        .use(alignTransform)
        .use(luoguDirectiveTransform)
        .use(bilibiliVideoTransform)
        .use(remarkRehype, { allowDangerousHtml: true })
        .use(restrictResourceUrls)
        .use(rehypeKatex, { macros: {}, output: 'mathml', strict: 'ignore' })
        .use(tableSpanTransform)
        .use(codeBlockTransform)
        .use(sourceLineTransform)
        .use(rehypeStringify, { allowDangerousHtml: allowRawHtml });
}

export async function compile(
    markdown: string,
    { allowRawHtml = false, maxNestingDepth = 10 }: compile.Options = {},
): Promise<string> {
    const file = await createMarkdownProcessor(allowRawHtml, maxNestingDepth).process(markdown);
    return String(file);
}

export namespace compile {
    export interface Options {
        /** Emit raw HTML for trusted input. Defaults to false. */
        allowRawHtml?: boolean;
        /** Maximum combined nesting of blockquotes, lists, and container directives. Defaults to 10. */
        maxNestingDepth?: number;
    }
}
