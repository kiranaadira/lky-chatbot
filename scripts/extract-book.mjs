import fs from 'node:fs';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const pdfPath = path.resolve('66594f3703f93.pdf');
const outPath = path.resolve('data/one_mans_view_of_the_world.txt');

if (!fs.existsSync(pdfPath)) {
  console.error(`PDF not found at: ${pdfPath}`);
  process.exit(1);
}

const data = new Uint8Array(fs.readFileSync(pdfPath));
const loadingTask = getDocument({ data });
const pdfDoc = await loadingTask.promise;

const pages = [];
for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
  const page = await pdfDoc.getPage(pageNum);
  const textContent = await page.getTextContent();

  let lastY = null;
  let line = '';
  const pageLines = [];

  for (const item of textContent.items) {
    if (!('str' in item)) continue;
    const y = Array.isArray(item.transform) ? item.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (line.trim()) pageLines.push(line.trim());
      line = item.str;
    } else {
      line += (line && !line.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
    }
    lastY = y;
  }

  if (line.trim()) pageLines.push(line.trim());
  pages.push(pageLines.join('\n'));
}

const fullText = pages.join('\n\n');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, fullText, 'utf-8');

console.log(`Extracted ${pdfDoc.numPages} pages to ${outPath}`);