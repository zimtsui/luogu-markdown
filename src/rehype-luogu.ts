import { h } from 'hastscript';
import type { Element, Nodes, Parent, Properties, Root } from 'hast';
import type { Position } from 'unist';
import type { Transformer } from 'unified';
import { visit } from 'unist-util-visit';
import { getText, text } from './util.ts';

function restrictUrl(properties: Properties, key: 'href' | 'src') {
    const value = properties[key];
    if (typeof value !== 'string') return;
    try {
        const { protocol } = new URL(value, 'https://example.invalid');
        if (protocol === 'javascript:' || protocol === 'vbscript:') delete properties[key];
    } catch {
        // Preserve the original attribute when the URL cannot be parsed.
    }
}

export function restrictResourceUrls(): Transformer<Root> {
    return tree => {
        visit(tree, 'element', node => {
            if (node.tagName === 'a') restrictUrl(node.properties, 'href');
            if (node.tagName === 'img') restrictUrl(node.properties, 'src');
        });
    };
}

function element(tagName: string, properties: Properties = {}, children: Element['children'] = [], position?: Position): Element {
    const node = h(tagName, properties, children);
    if (position) node.position = position;
    return node;
}

function replaceChild(parent: Parent | undefined, index: number | undefined, node: Element) {
    if (parent && index !== null && index !== undefined)
        parent.children[index] = node;
}

function classList(node: Element) {
    const value = node.properties?.className;
    if (!value) return [];
    return Array.isArray(value)
        ? value.map(String)
        : String(value).split(/\s+/);
}

function isElement(node: Nodes | null | undefined, tagName: string): node is Element {
    return node?.type === 'element' && node.tagName === tagName;
}

function isCell(node: Nodes | undefined): node is Element {
    return (
        node?.type === 'element' &&
        (node.tagName === 'td' || node.tagName === 'th')
    );
}

function isMarkerCell(node: Nodes | undefined, marker: string) {
    return (
        isCell(node) &&
        node.children?.length === 1 &&
        node.children[0]?.type === 'text' &&
        node.children[0].value.trim() === marker
    );
}

function tableSections(table: Element) {
    return (table.children || []).filter(
        (child) =>
            isElement(child, 'thead') ||
            isElement(child, 'tbody') ||
            isElement(child, 'tfoot'),
    );
}

function mergeSection(section: Element) {
    const rows = (section.children || []).filter((child) =>
        isElement(child, 'tr'),
    );
    if (!rows.length) return;
    const matrix = rows.map((row) => (row.children || []).filter(isCell));

    const upMarker = '^';
    const leftMarker = '<';

    for (let row = 0; row < rows.length; row += 1) {
        const cells = matrix[row]!;
        for (let col = 0; col < cells.length; col += 1) {
            const cell = cells[col];
            if (!isCell(cell) || cell.properties?._delete) continue;

            let rowspanExtra = 0;
            let colspanExtra = 0;

            while (
                row + rowspanExtra + 1 < rows.length &&
                isMarkerCell(matrix[row + rowspanExtra + 1]?.[col], upMarker)
            ) {
                rowspanExtra += 1;
            }

            while (
                col + colspanExtra + 1 < cells.length &&
                isMarkerCell(cells[col + colspanExtra + 1], leftMarker)
            ) {
                colspanExtra += 1;
            }

            for (let r = row; r <= row + rowspanExtra; r += 1) {
                for (let c = col; c <= col + colspanExtra; c += 1) {
                    if (r === row && c === col) continue;
                    const covered = matrix[r]?.[c];
                    if (!isCell(covered)) continue;
                    covered.properties ||= {};
                    covered.properties._delete = true;
                    covered.children = [];
                }
            }

            cell.properties ||= {};
            if (rowspanExtra) cell.properties.rowSpan = rowspanExtra + 1;
            if (colspanExtra) cell.properties.colSpan = colspanExtra + 1;
        }
    }

    for (const row of rows) {
        row.children = (row.children || []).filter(
            (cell) => !(cell.type === 'element' && cell.properties._delete),
        );
    }
}

function convertCellAlign(node: Element) {
    if (!isCell(node)) return;
    const align = String(node.properties?.align || '');
    if (!['left', 'center', 'right'].includes(align)) return;

    const style = String(node.properties.style || '');
    const separator = style && !style.endsWith(';') ? ';' : '';
    node.properties.style = `${style}${separator}text-align: ${align};`;
    delete node.properties.align;
}

export function tableSpanTransform(): Transformer<Root> {
    return (tree) => {
        visit(tree, (node) => {
            if (node.type !== 'element') return;
            convertCellAlign(node);
            if (
                ['table', 'thead', 'tfoot', 'tbody', 'tr'].includes(
                    node.tagName,
                )
            ) {
                node.children = (node.children || []).filter(
                    (child) => !(child.type === 'text' && child.value === '\n'),
                );
            }
            if (!isElement(node, 'table')) return;

            for (const section of tableSections(node)) mergeSection(section);
        });
    };
}

function codeBlock(
    codeText: string,
    lang: string,
    preProperties: Properties,
    highlightLines: string,
    showLineNumbers: boolean,
    firstSourceLine: number,
    prePosition?: Position,
    codePosition?: Position,
) {
    return element(
        'pre',
        preProperties,
        [
            element(
                'code',
                { className: [`language-${lang || 'cpp'}`] },
                wrapCodeLines(codeText, showLineNumbers, highlightLines, firstSourceLine),
                codePosition,
            ),
        ],
        prePosition,
    );
}

function parseHighlightedLines(spec: string, lineCount: number): Set<number> {
    // 只记录区间边界，避免重复遍历重叠区间。
    const changes = new Int32Array(lineCount + 1);
    for (const part of String(spec).split(',')) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const range = trimmed.match(/^(\d+)-(\d+)$/);
        const start = Math.max(
            1,
            Number(range ? range[1] : trimmed),
        );
        const end = Math.min(
            lineCount,
            Number(range ? range[2] : trimmed),
        );
        if (!Number.isInteger(start) || !Number.isInteger(end) || start > end)
            continue;
        changes[start - 1] = changes[start - 1]! + 1;
        changes[end] = changes[end]! - 1;
    }

    const lines = new Set<number>();
    let active = 0;
    for (let index = 0; index < lineCount; index += 1) {
        active += changes[index]!;
        if (active > 0) lines.add(index + 1);
    }
    return lines;
}

function wrapCodeLines(codeText: string, showLineNumbers: boolean, highlightLines: string, firstSourceLine: number): Element['children'] {
    codeText = codeText.replace(/\r\n?/g, '\n');
    if (!codeText) return [];
    const lines = codeText.split('\n');
    const trailingNewline = codeText.endsWith('\n');
    if (trailingNewline) lines.pop();
    const highlightedLines = parseHighlightedLines(highlightLines, lines.length);

    return lines.flatMap((line, index) => {
        const lineNumber = index + 1;
        const highlighted = highlightedLines.has(lineNumber);
        const properties = showLineNumbers
            ? { dataLineNumber: String(lineNumber) }
            : {};

        const node = element(
            highlighted ? 'mark' : 'span',
            properties,
            [text(line)],
        );
        node.data = { sourceLine: firstSourceLine + index };
        return index < lines.length - 1 || trailingNewline
            ? [node, text('\n')]
            : [node];
    });
}

export function codeBlockTransform(): Transformer<Root> {
    return (tree, file) => {
        const source = file.toString();
        visit(tree, (node, index, parent) => {
            if (!isElement(node, 'pre')) return;
            const code = node.children?.length === 1 ? node.children[0] : null;
            if (!isElement(code, 'code')) return;

            const position = code.position || node.position;
            if (!position || position.start.offset === undefined)
                throw new Error('Code block source position is missing.');
            const marker = source.slice(position.start.offset, position.start.offset + 3);
            const fenced = marker === '```' || marker === '~~~';
            const firstSourceLine = position.start.line + (fenced ? 1 : 0);

            const languageClass = classList(code).find((entry) =>
                entry.startsWith('language-'),
            );
            const lang = languageClass
                ? languageClass.slice('language-'.length)
                : 'cpp';
            const meta = String(
                code.data?.meta || code.properties?.dataMeta || '',
            );
            const metaParts = meta.split(/\s+/).filter(Boolean);
            const highlightLines =
                metaParts
                    .find((part) => part.startsWith('lines='))
                    ?.slice('lines='.length) || '';
            const lineNumbers = metaParts.includes('line-numbers');
            const codeText = getText(code);

            const preProperties = lineNumbers
                ? { className: ['line-numbers'] }
                : {};
            replaceChild(
                parent,
                index,
                codeBlock(
                    codeText,
                    lang,
                    preProperties,
                    highlightLines,
                    lineNumbers,
                    firstSourceLine,
                    node.position,
                    code.position || node.position,
                ),
            );
        });
    };
}

function sourceLine(node: Nodes) {
    const line = node.data?.sourceLine ?? node.position?.start?.line;
    return typeof line === 'number' && Number.isInteger(line) && line > 0 ? line : null;
}

export function sourceLineTransform(): Transformer<Root> {
    return (tree) => {
        function annotate(node: Nodes, inheritedLine: number | null = null) {
            const line = sourceLine(node) || inheritedLine;

            if (node.type === 'element' && line) {
                node.properties ||= {};
                node.properties.dataSrcLine = String(line);
            }

            if ('children' in node) {
                for (const child of node.children) annotate(child, line);
            }
        }

        annotate(tree);
    };
}

declare module 'hast' {
    interface Data {
        sourceLine?: number;
    }
}
