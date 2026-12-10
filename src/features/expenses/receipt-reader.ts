// All four worker/model assets are served by the same FinBuddy deployment.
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

export async function readReceipt(file: File, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  let ocr: OcrWorker | undefined;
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
    const { data } = await abortable(ocr.recognize(canvas), signal);
    return data.text;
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
        const { canvas } = canvasFor(img.naturalWidth, img.naturalHeight);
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
          let text = '';
          let lastY: number | undefined;
          for (const item of content.items) {
            if (!('str' in item)) continue;
            const y = item.transform[5];
            const newLine = lastY !== undefined && Math.abs(y - lastY) > Math.max(2, item.height * 0.5);
            text += (newLine ? '\n' : ' ') + item.str + (item.hasEOL ? '\n' : '');
            lastY = y;
          }
          if (text.replace(/\s/g, '').length < 24 || (text.trim().split(/\s+/).length < 18 && !/\b(?:total|paid|payable)\b/i.test(text))) {
            const viewport = page.getViewport({ scale: 1 });
            const { canvas, scale } = canvasFor(viewport.width, viewport.height, 2.5);
            try {
              await page.render({ canvas, viewport: page.getViewport({ scale }) }).promise;
              text = (await recognize(canvas)) || text;
            } finally { canvas.width = canvas.height = 0; }
          }
          parts.push(text.slice(0, 16000));
        } finally { page.cleanup(); }
      }
      return parts.join('\n');
    } finally {
      signal.removeEventListener('abort', cancelPdf);
      if (!signal.aborted) await task.destroy();
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}
