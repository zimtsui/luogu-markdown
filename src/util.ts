import type { Nodes, Text } from 'hast';

export function text(value: string): Text {
    return { type: 'text', value };
}

export function getText(node: Nodes | undefined): string {
    if (!node) return '';
    if (node.type === 'text') return node.value || '';
    if (!('children' in node)) return '';
    return node.children.map(getText).join('');
}
