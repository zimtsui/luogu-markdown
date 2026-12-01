import { directive } from 'micromark-extension-directive';
import { directiveFromMarkdown, type ContainerDirective } from 'mdast-util-directive';
import type { Data, Nodes, Parent, Root } from 'mdast';
import type { Properties } from 'hast';
import type { Processor, Transformer } from 'unified';
import { visit } from 'unist-util-visit';

function markDirectiveLabels(node: ContainerDirective) {
    if (!node.children?.length) return;
    const first = node.children[0]!;
    if (first.data?.directiveLabel) return;
    if (
        first.type === 'paragraph' &&
        first.data?.directiveLabel === undefined &&
        first.position?.start?.line === node.position?.start?.line
    ) {
        first.data = { ...(first.data || {}), directiveLabel: true };
    }
}

function setData(node: Nodes, data: Data) {
    node.data = {
        ...(node.data || {}),
        ...data,
    };
}

function setH(node: Nodes, hName: string, hProperties: Properties = {}) {
    setData(node, {
        hName,
        hProperties: {
            ...(node.data?.hProperties || {}),
            ...hProperties,
        },
    });
}

function bilibiliIframeSrc(src: string) {
    const rest = String(src).slice('bilibili:'.length);
    const queryStart = rest.indexOf('?');
    const id = decodeURIComponent(
        queryStart === -1 ? rest : rest.slice(0, queryStart),
    );
    const query = queryStart === -1 ? '' : rest.slice(queryStart + 1);
    const inputParams = new URLSearchParams(query);
    const params = new URLSearchParams();

    if (/^(av)?\d+$/i.test(id)) {
        params.set('aid', id.replace(/^av/i, ''));
    } else {
        params.set('bvid', id.replace(/^bv/i, 'BV'));
    }
    for (const key of ['page', 't']) {
        const value = inputParams.get(key);
        if (value) params.set(key, value);
    }
    params.set('danmaku', '0');
    params.set('autoplay', '0');
    params.set('playlist', '0');
    params.set('muted', '0');

    return `https://player.bilibili.com/player.html?${params.toString()}`;
}

export function bilibiliVideoTransform(): Transformer<Root> {
    return (tree) => {
        visit(tree, 'image', (node, index, parent) => {
            if (!parent || index === null || index === undefined) return;
            const src = String(node.url || '');
            if (!src.startsWith('bilibili:')) return;

            parent.children[index] = {
                type: 'luoguBilibiliVideo',
                data: {
                    hName: 'iframe',
                    hProperties: {
                        src: bilibiliIframeSrc(src),
                        allow: 'fullscreen',
                    },
                },
                children: [],
                position: node.position,
            };
        });
    };
}

export function luoguDirective(this: Processor): void {
    const syntax = directive();
    delete syntax.text;
    const data = this.data();
    (data.micromarkExtensions ||= []).push(syntax);
    (data.fromMarkdownExtensions ||= []).push(directiveFromMarkdown());
}

export function alignTransform(): Transformer<Root> {
    return (tree) => {
        function transformChildren(parent: Parent) {
            for (let i = 0; i < parent.children.length; i += 1) {
                const node = parent.children[i]!;
                if (
                    node.type === 'containerDirective' &&
                    node.name === 'align'
                ) {
                    const attributes = node.attributes || {};
                    const align = ['center', 'right'].find(
                        (key) => key in attributes,
                    );
                    if (align) {
                        for (const child of node.children) {
                            if (!['heading', 'paragraph'].includes(child.type))
                                continue;
                            child.data ||= {};
                            const properties = child.data.hProperties ||= {};
                            const style = properties.style || '';
                            properties.style = `${style}${style ? '; ' : ''}text-align: ${align};`;
                        }
                    }
                    transformChildren(node);
                    parent.children.splice(i, 1, ...node.children);
                    i += node.children.length - 1;
                    continue;
                }

                if ('children' in node) transformChildren(node);
            }
        }

        transformChildren(tree);
    };
}

export function luoguDirectiveTransform(): Transformer<Root> {
    return (tree) => {
        function transformChildren(parent: Parent) {
            let pendingCute: ContainerDirective['attributes'] = null;

            for (let i = 0; i < parent.children.length; i += 1) {
                const node = parent.children[i]!;
                if ('children' in node) transformChildren(node);

                if (
                    node.type === 'leafDirective' &&
                    node.name === 'cute-table'
                ) {
                    pendingCute = node.attributes || {};
                    parent.children.splice(i, 1);
                    i -= 1;
                    continue;
                }

                if (pendingCute && node.type === 'table') {
                    const attributes = Object.entries(pendingCute).filter(([name]) => !/^on/i.test(name));
                    setH(node, 'table', Object.fromEntries(attributes));
                    pendingCute = null;
                    continue;
                }

                if (node.type === 'leafDirective' && node.name === 'anti-ai') {
                    setH(node, 'p', { hidden: true });
                    node.children ||= [];
                    continue;
                }

                if (node.type !== 'containerDirective') continue;
                markDirectiveLabels(node);

                if (node.name === 'epigraph') {
                    const first = node.children?.[0];
                    if (first?.data?.directiveLabel) {
                        setH(first, 'footer');
                        node.children.push(node.children.shift()!);
                    }
                    setH(node, 'blockquote', { className: ['epigraph'] });
                    continue;
                }

                if (
                    ['info', 'success', 'warning', 'error'].includes(node.name)
                ) {
                    const attributes = node.attributes || {};
                    const defaults: Record<string, string> = {
                        info: '提示',
                        success: '成功',
                        warning: '警告',
                        error: '错误',
                    };
                    const first = node.children?.[0];
                    if (first?.data?.directiveLabel) {
                        setH(first, 'summary');
                    } else {
                        node.children ||= [];
                        node.children.unshift({
                            type: 'paragraph',
                            children: [
                                { type: 'text', value: defaults[node.name]! },
                            ],
                            data: { hName: 'summary' },
                        });
                    }

                    setH(node, 'details', {
                        className: [node.name],
                        ...('open' in attributes ? { open: true } : {}),
                    });
                }
            }
        }

        transformChildren(tree);
    };
}

interface LuoguBilibiliVideo extends Parent {
    type: 'luoguBilibiliVideo';
    children: [];
}

declare module 'mdast' {
    interface Data {
        directiveLabel?: boolean | null;
    }
    interface RootContentMap {
        luoguBilibiliVideo: LuoguBilibiliVideo;
    }
    interface PhrasingContentMap {
        luoguBilibiliVideo: LuoguBilibiliVideo;
    }
}
