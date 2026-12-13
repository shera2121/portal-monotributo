import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeReceipt, uploadReceipt } from '../src/services/api.js';

function withMockFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(() => fn())
    .finally(() => {
      globalThis.fetch = originalFetch;
    });
}

test('analyzeReceipt reporta viaOcr "Vercel" en fast-path exitoso', async () => {
  await withMockFetch(
    async () =>
      new Response(
        JSON.stringify({
          ok: true,
          fastAnalyze: true,
          modeloUsado: 'gemini-3.5-flash-lite',
          importeTotal: 1500,
          razonSocial: 'Proveedor Demo SA'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ),
    async () => {
      const res = await analyzeReceipt({
        cuit: '20900000015',
        pin: '4829',
        payload: {
          archivoBase64: '/9j/4AAQ',
          mimeType: 'image/jpeg',
          archivoNombre: 'ticket.jpg'
        }
      });
      assert.equal(res.ok, true);
      assert.equal(res.fastAnalyze, true);
      assert.equal(res.viaOcr, 'Vercel');
      assert.equal(res.fastAnalyzeFallbackReason, '');
      assert.equal(typeof res.ocrDuracionMs, 'number');
      assert.ok(res.ocrDuracionMs >= 0);
    }
  );
});

test('analyzeReceipt reporta viaOcr "Apps Script" y motivo HTTP 500 MISSING_API_KEY ante fallback', async () => {
  let callIndex = 0;
  await withMockFetch(
    async (url) => {
      callIndex += 1;
      if (String(url).includes('/api/portal/analyze-receipt')) {
        return new Response(
          JSON.stringify({
            ok: false,
            errorCode: 'MISSING_API_KEY',
            error: 'Falta configurar GEMINI_API_KEY en el servidor.'
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          importeTotal: 2500,
          razonSocial: 'Libreria Central'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
    async () => {
      const res = await analyzeReceipt({
        cuit: '20900000015',
        pin: '4829',
        payload: {
          archivoBase64: '/9j/4AAQ',
          mimeType: 'image/jpeg',
          archivoNombre: 'ticket.jpg'
        }
      });
      assert.equal(callIndex, 2);
      assert.equal(res.ok, true);
      assert.equal(res.fallbackAppsScript, true);
      assert.equal(res.viaOcr, 'Apps Script');
      assert.equal(res.fastAnalyzeFallbackReason, 'HTTP 500 MISSING_API_KEY');
      assert.equal(typeof res.ocrDuracionMs, 'number');
      assert.ok(res.ocrDuracionMs >= 0);
    }
  );
});

test('uploadReceipt reporta viaGuardado "⚡ Registro rápido" en fast-path exitoso', async () => {
  await withMockFetch(
    async () =>
      new Response(
        JSON.stringify({
          ok: true,
          fastTrack: true,
          mensaje: 'Comprobante registrado'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ),
    async () => {
      const res = await uploadReceipt({
        cuit: '20900000015',
        pin: '4829',
        payload: {
          importe: 1200,
          proveedor: 'EDESA SA',
          archivoBase64: '/9j/4AAQ'
        }
      });
      assert.equal(res.ok, true);
      assert.equal(res.fastUpload, true);
      assert.equal(res.viaGuardado, '⚡ Registro rápido');
      assert.equal(res.fastUploadFallbackReason, '');
      assert.equal(typeof res.uploadDuracionMs, 'number');
      assert.ok(res.uploadDuracionMs >= 0);
    }
  );
});

test('uploadReceipt reporta viaGuardado "Respaldo Apps Script" y motivo HTTP 400 EMPTY_RECEIPT_DATA ante fallback', async () => {
  let callIndex = 0;
  await withMockFetch(
    async (url) => {
      callIndex += 1;
      if (String(url).includes('/api/portal/upload-receipt')) {
        return new Response(
          JSON.stringify({
            ok: false,
            errorCode: 'EMPTY_RECEIPT_DATA',
            error: 'Faltan importe y proveedor.'
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          mensaje: 'Comprobante guardado por Apps Script'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
    async () => {
      const res = await uploadReceipt({
        cuit: '20900000015',
        pin: '4829',
        payload: {
          importe: 0,
          proveedor: '',
          archivoBase64: '/9j/4AAQ'
        }
      });
      assert.equal(callIndex, 2);
      assert.equal(res.ok, true);
      assert.equal(res.fallbackAppsScript, true);
      assert.equal(res.viaGuardado, 'Respaldo Apps Script');
      assert.equal(res.fastUploadFallbackReason, 'HTTP 400 EMPTY_RECEIPT_DATA');
      assert.equal(typeof res.uploadDuracionMs, 'number');
      assert.ok(res.uploadDuracionMs >= 0);
    }
  );
});
