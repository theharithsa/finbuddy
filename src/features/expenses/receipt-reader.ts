// All four worker/model assets are served by the same FinBuddy deployment.
import { receiptDate } from './receipt-date';
import { merchantHeader } from './receipt-suggestions';
import { receiptRows, type ReceiptFragment } from './receipt-layout';
import { normalizeScannedPrices, receiptLines, receiptTotal } from './receipt-total';
import type { Worker as OcrWorker } from 'tesseract.js';
import workerUrl from 'tesseract.js/dist/worker.min.js?url';
import coreUrl from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Terminating Tesseract stops its worker but does not settle an in-flight recognition promise.
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const cancelled = () => reject(signal.reason);
    signal.addEventListener('abort', cancelled, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancelled));
  });
}

function canvasFor(width: number, height: number, maxScale = 1) {
  if (!(width > 0 && height > 0)) throw new Error('Empty image');
  const scale = Math.min(maxScale, 2800 / Math.max(width, height), Math.sqrt(4_000_000 / (width * height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return { canvas, scale };
}

function needsTotal(text: string): boolean {
  return receiptTotal(receiptLines(text)).kind === 'missing';
}

function needsHeader(text: string): boolean {
  const lines = receiptLines(text);
  const dateLabel = /\b(?:date|paid on|ordered on|transaction time|order placed)\b/i;
  return !merchantHeader(lines) || (receiptDate(lines).kind === 'missing' && lines.slice(0, 26).some(line => dateLabel.test(line)));
}

export async function readReceipt(file: File, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  let ocr: OcrWorker | undefined;
  let retriedLayout = false;
  let retriedHeader = false;
  const stop = () => { if (ocr) { void ocr.terminate(); ocr = undefined; } };
  signal.addEventListener('abort', stop, { once: true });
  const recognize = async (canvas: HTMLCanvasElement) => {
    signal.throwIfAborted();
    if (!ocr) {
      const { createWorker, OEM } = await import('tesseract.js');
      signal.throwIfAborted();
      const starting = createWorker('eng', OEM.LSTM_ONLY, {
        langPath: new URL(import.meta.env.BASE_URL + 'receipt-ocr/eng-v1/', location.origin).href,
        workerPath: workerUrl, corePath: coreUrl, workerBlobURL: false, cacheMethod: 'none',
        errorHandler: () => { /* The job promise also receives the worker error. */ },
      });
      ocr = await abortable(starting.then((worker) => {
        if (signal.aborted) { void worker.terminate(); signal.throwIfAborted(); }
        return worker;
      }), signal);
    }
    if (!ocr) throw new Error('Receipt reader is unavailable');
    const worker = ocr;
    const readWords = async (rectangle?: { left: number; top: number; width: number; height: number }) => {
      const { data } = await abortable(worker.recognize(canvas, rectangle ? { rectangle } : {}, { text: true, blocks: true }), signal);
      const fragments = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) =>
        paragraph.lines.flatMap((line) => line.words.map(({ text, bbox }) => ({
          text, left: bbox.x0, right: bbox.x1, top: bbox.y0, bottom: bbox.y1,
        })))));
      const rows = normalizeScannedPrices(receiptRows(fragments));
      if (!rows) return normalizeScannedPrices(data.text);
      // Preserve visual rows across separate OCR columns. Also consult plain text if a total is still missing.
      return needsTotal(rows) && rows !== data.text ? rows + '\n---\n' + normalizeScannedPrices(data.text) : rows;
    };
    const first = await readWords();
    const recoverTotal = needsTotal(first) && !retriedLayout;
    const recoverHeader = !recoverTotal && !retriedHeader && needsHeader(first);
    if (!recoverTotal && !recoverHeader) return first;
    if (recoverTotal) retriedLayout = true;
    if (recoverHeader) retriedHeader = true;
    const { PSM } = await import('tesseract.js');
    await abortable(ocr.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT }), signal);
    try {
      const sparse = await readWords(recoverHeader ? { left: 0, top: 0, width: canvas.width, height: Math.ceil(canvas.height * 0.45) } : undefined);
      if (recoverHeader) {
        const header = receiptLines(sparse);
        const date = receiptDate(header);
        const shop = !merchantHeader(receiptLines(first)) ? merchantHeader(header) : undefined;
        const printedDates = date.kind === 'found' ? [date.choice] : date.kind === 'ambiguous' ? date.choices : [];
        return [...(shop ? ['Merchant: ' + shop] : []), first, ...printedDates.map(choice => choice.source + ' date ' + choice.date)].join('\n');
      }
      return sparse ? first + '\n---\n' + sparse : first;
    } finally {
      if (!signal.aborted) await abortable(ocr.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK }), signal);
    }
  };
  try {
    if (file.type !== 'application/pdf') {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        signal.throwIfAborted();
        if (img.naturalWidth < 24 || img.naturalHeight < 12) return '';
        const { canvas } = canvasFor(img.naturalWidth, img.naturalHeight, img.naturalWidth < 800 ? 2 : 1);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Image reading unavailable');
        try {
          ctx.fillStyle = 'white';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return await recognize(canvas);
        } finally { canvas.width = canvas.height = 0; }
      } finally { URL.revokeObjectURL(url); }
    }
    const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
    GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const bytes = await file.arrayBuffer();
    signal.throwIfAborted();
    const task = getDocument({ data: bytes, useWasm: false, useWorkerFetch: false, maxImageSize: 24_000_000 });
    const cancelPdf = () => { void task.destroy().catch(() => undefined); };
    signal.addEventListener('abort', cancelPdf, { once: true });
    try {
      const pdf = await task.promise;
      const pages = [...new Set([1, Math.min(2, pdf.numPages), pdf.numPages])];
      const parts: string[] = [];
      for (const number of pages) {
        signal.throwIfAborted();
        const page = await pdf.getPage(number);
        try {
          const content = await page.getTextContent();
          const viewport = page.getViewport({ scale: 1 });
          const fragments: ReceiptFragment[] = [];
          for (const item of content.items) {
            if (!('str' in item)) continue;
            const [left, baseline] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
            const height = item.height || Math.hypot(item.transform[2], item.transform[3]) || 1;
            fragments.push({ text: item.str, left, right: left + item.width, top: baseline - height, bottom: baseline });
          }
          let text = receiptRows(fragments);
          const lastPageNeedsTotal = number === pdf.numPages && needsTotal([...parts, text].join('\n---\n'));
          if (text.replace(/\s/g, '').length < 24 || lastPageNeedsTotal || (number === 1 && needsHeader(text))) {
            const { canvas, scale } = canvasFor(viewport.width, viewport.height, 2.5);
            try {
              await page.render({ canvas, viewport: page.getViewport({ scale }) }).promise;
              const scanned = await recognize(canvas);
              if (scanned) text = text ? text + '\n---\n' + scanned : scanned;
            } finally { canvas.width = canvas.height = 0; }
          }
          parts.push(text.slice(0, 16000));
        } finally { page.cleanup(); }
      }
      return parts.join('\n---\n');
    } finally {
      signal.removeEventListener('abort', cancelPdf);
      if (!signal.aborted) await task.destroy();
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}
