import { createReadStream, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

// Tesseract asks for <langPath>/eng.traineddata.gz. Keep that layout on both dev and Hosting.
const resolvePackage = createRequire(import.meta.url).resolve;
const model = resolvePackage('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz');
export function receiptModel(): Plugin {
  const asset = 'receipt-ocr/eng-v1/eng.traineddata.gz';
  return {
    name: 'finbuddy-receipt-language',
    configureServer(server) {
      server.middlewares.use('/' + asset, (_request, response, next) => {
        response.setHeader('Content-Type', 'application/octet-stream');
        createReadStream(model).on('error', next).pipe(response);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: asset, source: readFileSync(model) });
      const notices = ['tesseract.js/LICENSE.md', 'tesseract.js/dist/worker.min.js.LICENSE.txt', 'tesseract.js-core/LICENSE', 'pdfjs-dist/LICENSE'];
      this.emitFile({ type: 'asset', fileName: 'receipt-ocr/licenses.txt', source: notices.map((name) => name + '\n' + readFileSync(resolvePackage(name), 'utf8')).join('\n\n') });
    },
  };
}
