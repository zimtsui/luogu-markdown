import type { Parent, Root } from 'mdast';
import type { Transformer } from 'unified';

export class TooDeepNestingError extends Error {}

export function limitNesting(maxNestingDepth: number): Transformer<Root> {
    return (tree) => {
        const stack: {
            children: Parent['children'];
            index: number;
            depth: number;
        }[] = [{ children: tree.children, index: 0, depth: 0 }];

        while (stack.length) {
            const frame = stack[stack.length - 1]!;
            if (frame.index === frame.children.length) {
                stack.pop();
                continue;
            }

            const node = frame.children[frame.index++]!;
            const isContainer = node.type === 'blockquote' ||
                node.type === 'list' || node.type === 'containerDirective';
            const depth = frame.depth + (isContainer ? 1 : 0);
            if (depth > maxNestingDepth) throw new TooDeepNestingError('Too Deep Nesting');
            if ('children' in node)
                stack.push({ children: node.children, index: 0, depth });
        }
    };
}
