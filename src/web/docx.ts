import { AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { toDataUrl } from './charts.tsx';
import { FILL, type Block } from './report.ts';

const W = 9360, MAX = 610; // text width of a Letter page with 1-inch margins, in twips and pixels
const line = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
const runs = (t: string, o: object = {}) => t.split(/(\[TO FILL IN\])/).filter(Boolean).map((x) => new TextRun({ text: x, ...o, ...(x === FILL ? { highlight: 'yellow' as const, bold: true } : {}) }));
const bytes = (url: string) => Uint8Array.from(atob(url.split(',')[1]), (x) => x.charCodeAt(0));

function table(b: Extract<Block, { k: 'table' }>) {
  const sum = b.w.reduce((a, x) => a + x, 0), w = b.w.map((x) => Math.round((x / sum) * W)), size = (b.pt ?? 10) * 2;
  const cell = (t: string, i: number, top: boolean) => new TableCell({ width: { size: w[i], type: WidthType.DXA }, margins: { top: 40, bottom: 40, left: 70, right: 70 }, shading: top ? { type: ShadingType.CLEAR, fill: 'E2EFDA' } : undefined, children: (t || ' ').split('\n').map((x) => new Paragraph({ alignment: top ? AlignmentType.CENTER : AlignmentType.LEFT, children: runs(x, { size, bold: top }) })) });
  return new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: w, borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: [new TableRow({ tableHeader: true, cantSplit: true, children: b.head.map((t, i) => cell(t, i, true)) }), ...b.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t ?? '', i, false)) }))] });
}
const picture = (url: string, w: number, h: number, title: string) => {
  const k = Math.min(MAX / w, 720 / h, 1);
  return new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: [new ImageRun({ type: url.startsWith('data:image/jpeg') ? 'jpg' : 'png', data: bytes(url), transformation: { width: Math.round(w * k), height: Math.round(h * k) }, altText: { name: title, title, description: title } })] });
};
function draw(b: Block): (Paragraph | Table)[] {
  switch (b.k) {
    case 'h1': case 'h2': return [new Paragraph({ text: b.t, heading: b.k === 'h1' ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2, keepNext: true })];
    case 'center': return [new Paragraph({ alignment: AlignmentType.CENTER, children: runs(b.t, { size: b.pt * 2, bold: b.bold }) })];
    case 'cap': return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 200 }, children: [new TextRun({ text: b.t, italics: true, size: 20 })] })];
    case 'p': return b.t.split('\n').filter((x) => x.trim()).map((x) => new Paragraph({ children: runs(x), alignment: AlignmentType.JUSTIFIED, spacing: { after: 120 } }));
    case 'table': return [table(b), new Paragraph({ text: '', spacing: { after: 80 } })];
    case 'chart': return [picture(toDataUrl(b.make, b.w, b.h), b.w, b.h, b.title)];
    case 'image': return [picture(b.url, b.w, b.h, b.title)];
  }
}
export function makeDocx(blocks: Block[], title: string): Promise<Blob> {
  const head = (size: number) => ({ run: { size, bold: true, color: '000000', font: 'Times New Roman' }, paragraph: { spacing: { before: 280, after: 120 } } });
  return Packer.toBlob(new Document({
    title, styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } }, heading1: head(26), heading2: head(24) } },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ size: 18, children: [`${title}, page `, PageNumber.CURRENT] })] })] }) }, children: blocks.flatMap(draw) }],
  }));
}
