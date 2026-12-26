// Reading the text out of an uploaded document.
//
// Two kinds of file are supported, and both are read offline on this machine:
//
//   * a PDF that already carries a text layer  ->  pdf.js (bundled with npm)
//   * a scanned image (PNG / JPG)              ->  Tesseract.js (bundled WASM
//                                                  + language data in vendor/)
//
// Nothing is sent to an outside service, which matters because the app has to
// run on a laptop with no internet.
//
// The result of every run is written to OCRResults: the text itself and a
// confidence percentage, so the employee can see how much to trust it.
const fs = require('fs');
const path = require('path');

// pdf.js looks for browser drawing objects while it loads. We never draw
// anything, so these empty stand-ins keep it quiet in Node.
if (!global.DOMMatrix) global.DOMMatrix = class DOMMatrix {};
if (!global.Path2D) global.Path2D = class Path2D {};

const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');

// ---------------------------------------------------------------------------
// Arabic repair
// ---------------------------------------------------------------------------
// A PDF stores Arabic as it looks on paper, not as it reads: the glyphs sit on
// the page in visual order and often as presentation forms (ﺣ instead of ح).
// Reading them back takes two steps:
//   1. put the glyphs of each line back into logical order (see buildLine)
//   2. fold the presentation forms back to ordinary letters (Unicode NFKC)
const ARABIC = /[\u0600-\u06FF\uFB50-\uFEFF]/;

// A line is read from the right edge of the page to the left, which is the
// order an Arabic row is written in. Each run of one script is flipped as a
// whole: Arabic because the glyphs sit right to left, Latin because we walked
// over it backwards. A visible gap between two fragments becomes a space,
// which is what separates table cells in the printed form.
function buildLine(items) {
    const sorted = [...items].sort((a, b) => a.x - b.x); // left to right, as drawn
    const words = [];     // one entry per printed word, in page order
    let word = '';
    let previous = null;

    const endWord = () => {
        if (word) words.push(word);
        word = '';
    };

    for (const item of sorted) {
        const text = item.text;

        if (text.trim() === '') { endWord(); previous = item; continue; }

        if (previous) {
            const gap = item.x - (previous.x + previous.width);
            const scriptChange = ARABIC.test(text) !== ARABIC.test(word || ' ');
            if (gap > 2.5 || (word && scriptChange)) endWord();
        }

        word += text;
        previous = item;
    }
    endWord();

    // The page is written left to right but an Arabic row reads right to left,
    // so the word order is flipped. Inside a word, Arabic letters are flipped
    // too; a Latin word is already in reading order and is left alone.
    const ordered = words.slice().reverse().map((entry) => (
        ARABIC.test(entry) ? [...entry].reverse().join('') : entry
    ));

    return movePunctuation(ordered.join(' ')).replace(/ +/g, ' ').trim();
}

// In a right-to-left line a full stop belongs at the left end, which is the
// start of the string once the line has been flipped. Put it back at the end.
function movePunctuation(line) {
    const match = line.match(/^([.،,؛;:]+)(.*)$/);
    if (!match || !ARABIC.test(line)) return line;
    return match[2] + match[1];
}

function repairText(text) {
    return text
        .normalize('NFKC')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

// ---------------------------------------------------------------------------
// PDF text layer
// ---------------------------------------------------------------------------
// pdf.js hands back one item per text fragment, each with a position. Items
// that share a vertical position belong to the same line; lines are read from
// the top of the page down.
async function readPdf(filePath) {
    const data = new Uint8Array(fs.readFileSync(filePath));
    const document = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
    const pages = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();

        const lines = new Map();
        for (const item of content.items) {
            if (!item.str) continue;
            const y = Math.round(item.transform[5] / 2) * 2; // 2pt buckets
            if (!lines.has(y)) lines.set(y, []);
            lines.get(y).push({ x: item.transform[4], width: item.width, text: item.str });
        }

        const pageText = [...lines.entries()]
            .sort((a, b) => b[0] - a[0])          // top of the page first
            .map(([, items]) => buildLine(items))
            .join('\n');

        pages.push(pageText);
        page.cleanup();
    }

    await document.destroy();

    const text = repairText(pages.join('\n\n'));
    return {
        text,
        // A PDF text layer is not recognised, it is read exactly: full marks.
        confidence: text ? 100 : 0,
        engine: 'pdfjs-text-layer',
        pages: pages.length,
        note: text ? 'نص مقروء من طبقة النص داخل ملف PDF' : 'الملف لا يحتوي على طبقة نص (يبدو صورة ممسوحة)',
    };
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------
// Tesseract is loaded lazily: a laptop that only ever uploads PDFs never pays
// for the WASM download or the language data.
let tesseractWorker = null;

async function readImage(filePath) {
    const { createWorker } = require('tesseract.js');
    const vendor = path.join(__dirname, '..', 'vendor', 'tessdata');

    if (!tesseractWorker) {
        tesseractWorker = await createWorker(['ara', 'eng'], 1, {
            langPath: vendor,
            cachePath: vendor,
            gzip: true,
            logger: () => {},
        });
    }

    const { data } = await tesseractWorker.recognize(filePath);
    return {
        text: repairText(data.text || ''),
        confidence: Math.round(Number(data.confidence || 0) * 100) / 100,
        engine: 'tesseract-ara+eng',
        pages: 1,
        note: 'نص مقروء من صورة بالتعرف الضوئي',
    };
}

// ---------------------------------------------------------------------------
// Entry point used by the claims route
// ---------------------------------------------------------------------------
const IMAGE_TYPES = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff'];

async function extractText(filePath, originalName = '') {
    const extension = path.extname(originalName || filePath).toLowerCase();
    const head = fs.readFileSync(filePath).subarray(0, 5).toString('latin1');

    if (extension === '.pdf' || head === '%PDF-') return readPdf(filePath);
    if (IMAGE_TYPES.includes(extension)) return readImage(filePath);

    throw new Error(`نوع الملف ${extension || 'غير معروف'} غير مدعوم للقراءة الآلية`);
}

module.exports = { extractText, repairText };
