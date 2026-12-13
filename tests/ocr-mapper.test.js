import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatearNumeroComprobanteOcr,
  normalizarFechaOcr,
  normalizarRespuestaOcr
} from '../src/utils/ocrMapper.js';
import {
  FAST_ANALYZE_TIMEOUT_MS,
  FAST_UPLOAD_TIMEOUT_MS,
  analyzeReceipt,
  obtenerFastAnalyzeUrl,
  obtenerFastUploadUrl,
  uploadReceipt
} from '../src/services/api.js';
import {
  desactivarSesionDemoSessionStorage,
  simularLecturaOcrDemo
} from '../src/lib/demoMockData.ts';

test('normalizarFechaOcr convierte formatos DD/MM/YYYY, YYYYMMDD y ISO a YYYY-MM-DD', () => {
  assert.equal(normalizarFechaOcr('09/12/2026'), '2026-12-09');
  assert.equal(normalizarFechaOcr('9-2-2026'), '2026-02-09');
  assert.equal(normalizarFechaOcr('20261209'), '2026-12-09');
  assert.equal(normalizarFechaOcr('2026-12-09T14:30:00Z'), '2026-12-09');
  assert.equal(normalizarFechaOcr('15/11/26'), '2026-11-15');
});

test('formatearNumeroComprobanteOcr formatea puntoVenta + numero en 0000-00000000', () => {
  assert.equal(
    formatearNumeroComprobanteOcr({ puntoVenta: 12, numero: 458912 }),
    '0012-00458912'
  );
  assert.equal(
    formatearNumeroComprobanteOcr({ comprobante: '2-418' }),
    '0002-00000418'
  );
  assert.equal(
    formatearNumeroComprobanteOcr({ punto_venta: 12345, cbteNro: 4 }),
    '12345-00000004'
  );
});

test('normalizarRespuestaOcr tolera variantes de nombres de campos y marca datos fiscales', () => {
  const norm = normalizarRespuestaOcr({
    ok: true,
    data: {
      fechaEmision: '11/12/2026',
      total: '125.450,50',
      razonSocial: 'EDESA S.A.',
      puntoVenta: 12,
      numero: 458912,
      cuit: '30-68912345-6',
      CAE: '76491234567890',
      iva: 21772.4,
      tipoComp: 'Factura A'
    }
  });

  assert.ok(norm);
  assert.equal(norm.fecha, '2026-12-11');
  assert.equal(norm.importe, '125450.5');
  assert.equal(norm.proveedor, 'EDESA S.A.');
  assert.equal(norm.numeroComprobante, '0012-00458912');
  assert.equal(norm.cuitEmisor, '30-68912345-6');
  assert.equal(norm.cae, '76491234567890');
  assert.equal(norm.iva21, '21772.4');
  assert.equal(norm.tipoComprobante, 'Factura A');
  assert.equal(norm.tieneDatosFiscales, true);
});

test('normalizarRespuestaOcr detecta categorías VEP, Resumen Bancario y Ticket', () => {
  const vep = normalizarRespuestaOcr({
    datos: { tipoComprobante: 'VEP Monotributo', monto: 80520, emisor: 'ARCA' }
  });
  assert.equal(vep.clasificacion, 'Pago VEP / Monotributo');

  const banco = normalizarRespuestaOcr({
    datos: { categoria: 'Resumen Bancario', entidad: 'Banco Macro' }
  });
  assert.equal(banco.clasificacion, 'Resumen Bancario / Mercado Pago');
  assert.equal(banco.esConciliacion, true);

  const ticket = normalizarRespuestaOcr({
    datos: { tipoComprobante: 'Ticket Factura B', total: 15000, comercio: 'Kiosco Centro' }
  });
  assert.equal(ticket.clasificacion, 'Ticket / Otro');
});

test('simularLecturaOcrDemo precarga correctamente en Modo Demo (Factura, VEP, Ticket, Extracto)', () => {
  const demoFactura = normalizarRespuestaOcr(
    simularLecturaOcrDemo({ archivoNombre: 'factura_telecom.jpg', archivoTipo: 'image/jpeg' })
  );
  assert.equal(demoFactura.proveedor, 'TELECOM ARGENTINA S.A.');
  assert.equal(demoFactura.importe, '78650');
  assert.equal(demoFactura.tieneDatosFiscales, true);

  const demoVep = normalizarRespuestaOcr(
    simularLecturaOcrDemo({ archivoNombre: 'vep_monotributo.pdf', archivoTipo: 'application/pdf' })
  );
  assert.equal(demoVep.clasificacion, 'Pago VEP / Monotributo');

  const demoTicket = normalizarRespuestaOcr(
    simularLecturaOcrDemo({ archivoNombre: 'ticket_ypf.jpg', archivoTipo: 'image/jpeg' })
  );
  assert.equal(demoTicket.clasificacion, 'Ticket / Otro');
  assert.equal(demoTicket.numeroComprobante, '0004-00018492');

  const demoMp = normalizarRespuestaOcr(
    simularLecturaOcrDemo({ archivoNombre: 'resumen_mercadopago.csv', archivoTipo: 'text/csv' })
  );
  assert.equal(demoMp.esConciliacion, true);
  assert.equal(demoMp.clasificacion, 'Resumen Bancario / Mercado Pago');
});

test('analyzeReceipt limpia prefijo Base64, envía mimeType image/jpeg, normaliza raíz/anidado y propaga error cuando ok:false', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;

  const store = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    }
  };

  try {
    desactivarSesionDemoSessionStorage();

    // 1. Verifica limpieza de data:image/...;base64,, mimeType y lectura en raíz (res.fecha, res.importe)
    let bodyEnviado = null;
    globalThis.fetch = async (_url, opts) => {
      bodyEnviado = JSON.parse(opts.body);
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            ok: true,
            fecha: '11/12/2026',
            importe: 54200,
            proveedor: 'EDESA S.A.',
            numeroComprobante: '0012-00001234'
          })
      };
    };

    const resRaiz = await analyzeReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: {
        archivoBase64: 'data:image/png;base64,QUJDREVGRw==\n',
        archivoTipo: 'image/png',
        archivoNombre: 'foto_camara.png'
      }
    });

    assert.equal(bodyEnviado.payload.archivoBase64, 'QUJDREVGRw==');
    assert.equal(bodyEnviado.payload.mimeType, 'image/jpeg');
    assert.equal(resRaiz.ok, true);
    assert.equal(resRaiz.datosNormalizados.fecha, '2026-12-11');
    assert.equal(resRaiz.datosNormalizados.importe, '54200');
    assert.equal(resRaiz.datosNormalizados.proveedor, 'EDESA S.A.');

    // 2. Verifica bloques anidados comprobante y resultado
    const desdeComprobante = normalizarRespuestaOcr({
      ok: true,
      comprobante: { fecha: '2026-12-10', monto: 9800, emisor: 'YPF' }
    });
    assert.equal(desdeComprobante.fecha, '2026-12-10');
    assert.equal(desdeComprobante.importe, '9800');
    assert.equal(desdeComprobante.proveedor, 'YPF');

    const desdeResultado = normalizarRespuestaOcr({
      ok: true,
      resultado: { fecha: '2026-12-09', total: 12000, razonSocial: 'TELECOM' }
    });
    assert.equal(desdeResultado.importe, '12000');
    assert.equal(desdeResultado.proveedor, 'TELECOM');

    // 3. Verifica propagación del detalle de error cuando ok: false
    globalThis.fetch = async () => ({
      ok: true,
      text: async () =>
        JSON.stringify({
          ok: false,
          error: 'Cuota diaria de Gemini excedida'
        })
    });

    const resErr = await analyzeReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: {
        archivoBase64: 'QUJD',
        archivoTipo: 'image/jpeg',
        archivoNombre: 'ticket.jpg'
      }
    });
    assert.equal(resErr.ok, false);
    assert.equal(resErr.error, 'Cuota diaria de Gemini excedida');
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('normalizarRespuestaOcr, Modo Demo y uploadReceipt manejan percepcionIIBB, percepcionIVA y retencionesDetectadas (SIRCREB/SIRCUPA)', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;

  const store = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    }
  };

  try {
    desactivarSesionDemoSessionStorage();

    // 1. Variantes en raíz y dentro de datos
    const normPerc = normalizarRespuestaOcr({
      ok: true,
      percepcion_iva: 1850.5,
      datos: {
        fecha: '2026-12-11',
        importe: 120000,
        proveedor: 'PROVEEDOR NORTE S.A.',
        percepcionIIBB: 3600,
        jurisdiccionIIBB: '917 - Salta'
      }
    });
    assert.equal(normPerc.percepcionIIBB, '3600');
    assert.equal(normPerc.percepcionIVA, '1850.5');
    assert.equal(normPerc.jurisdiccionIIBB, '917 - Salta');
    assert.equal(normPerc.tienePercepcionesORetenciones, true);
    assert.equal(normPerc.tieneDatosFiscales, true);

    // 2. Retenciones SIRCREB / SIRCUPA en resumen bancario
    const normRet = normalizarRespuestaOcr({
      ok: true,
      datos: {
        clasificacion: 'Resumen Bancario / Mercado Pago',
        tipoOperacion: 'CONCILIACION',
        entidad: 'Mercado Pago',
        retencionesDetectadas: [
          { tipo: 'SIRCUPA', jurisdiccion: '917 - Salta', fecha: '10/12/2026', importe: 2100 },
          { tipo: 'SIRCUPA', jurisdiccion: '917 - Salta', fecha: '11/12/2026', importe: 1400.5 }
        ]
      }
    });
    assert.equal(normRet.retencionesDetectadas.length, 2);
    assert.equal(normRet.totalRetencionesDetectadas, 3500.5);
    assert.equal(normRet.tienePercepcionesORetenciones, true);

    // 3. Modo Demo simula percepción IIBB en Factura A y SIRCREB/SIRCUPA en extracto
    const demoFac = normalizarRespuestaOcr(
      simularLecturaOcrDemo({ archivoNombre: 'factura_a.jpg', archivoTipo: 'image/jpeg' })
    );
    assert.equal(Number(demoFac.percepcionIIBB) > 0, true);
    assert.equal(demoFac.jurisdiccionIIBB, '917 - Salta');
    assert.equal(demoFac.tienePercepcionesORetenciones, true);

    const demoExt = normalizarRespuestaOcr(
      simularLecturaOcrDemo({ archivoNombre: 'extracto_macro.pdf', archivoTipo: 'application/pdf' })
    );
    assert.equal(demoExt.retencionesDetectadas.length >= 1, true);
    assert.equal(demoExt.totalRetencionesDetectadas > 0, true);

    // 4. uploadReceipt envía percepcionIIBB, percepcionIVA, jurisdiccionIIBB y retencionesDetectadas en producción
    let bodyUpload = null;
    globalThis.fetch = async (_url, opts) => {
      bodyUpload = JSON.parse(opts.body);
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            ok: true,
            filasRetPercSircreb: 2,
            mensaje: 'Comprobante guardado'
          })
      };
    };

    const resUp = await uploadReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: {
        clasificacion: 'Gasto operativo',
        importe: 120000,
        percepcionIIBB: 3600,
        percepcionIVA: 1850.5,
        jurisdiccionIIBB: '917 - Salta',
        retencionesDetectadas: [{ tipo: 'SIRCREB', importe: 1500, jurisdiccion: '917 - Salta' }]
      }
    });

    assert.equal(resUp.filasRetPercSircreb, 2);
    assert.equal(bodyUpload.payload.percepcionIIBB, 3600);
    assert.equal(bodyUpload.payload.percepcionIVA, 1850.5);
    assert.equal(bodyUpload.payload.jurisdiccionIIBB, '917 - Salta');
    assert.equal(bodyUpload.payload.retencionesDetectadas.length, 1);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('uploadReceipt prioriza VITE_FAST_UPLOAD_URL, limpia Base64 y hace fallback automático a Bot 1 PROD', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;

  const store = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    }
  };

  try {
    desactivarSesionDemoSessionStorage();

    // 1. URL por defecto de VITE_FAST_UPLOAD_URL
    assert.equal(
      obtenerFastUploadUrl(),
      'https://centro-contro-lgr.vercel.app/api/portal/upload-receipt'
    );

    // 2. Éxito en endpoint rápido: hace 1 sola llamada y devuelve fastUpload: true
    const llamadasExito = [];
    globalThis.fetch = async (url, opts) => {
      llamadasExito.push({ url, body: JSON.parse(opts.body) });
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            ok: true,
            mensaje: 'Comprobante guardado en modo rápido'
          })
      };
    };

    const resFast = await uploadReceipt({
      cuit: '27-30111222-3',
      pin: '7788',
      payload: {
        clasificacion: 'Gasto operativo',
        tipoComprobante: 'Factura A',
        fecha: '2026-12-12',
        importe: 45000,
        proveedor: 'PROVEEDOR RAPIDO S.A.',
        cuitEmisor: '30-70999888-1',
        numeroComprobante: '0001-00001234',
        cae: '76501234567890',
        netoGravado: 37190.08,
        iva21: 7809.92,
        percepcionIIBB: 1120,
        percepcionIVA: 450,
        jurisdiccionIIBB: '917 - Salta',
        retencionesDetectadas: [{ tipo: 'SIRCREB', importe: 300, jurisdiccion: '917 - Salta' }],
        archivoBase64: 'data:image/jpeg;base64,QUJDREVGRw==\n',
        archivoPreview: 'data:image/jpeg;base64,QUJDREVGRw==',
        archivoTipo: 'image/jpeg',
        archivoNombre: 'ticket.jpg'
      }
    });

    assert.equal(llamadasExito.length, 1);
    assert.equal(
      llamadasExito[0].url,
      'https://centro-contro-lgr.vercel.app/api/portal/upload-receipt'
    );
    assert.equal(llamadasExito[0].body.cuit, '27301112223');
    assert.equal(llamadasExito[0].body.pin, '7788');
    assert.equal(llamadasExito[0].body.percepcionIIBB, 1120);
    assert.equal(llamadasExito[0].body.percepcionIVA, 450);
    assert.equal(llamadasExito[0].body.jurisdiccionIIBB, '917 - Salta');
    assert.equal(llamadasExito[0].body.retencionesDetectadas.length, 1);
    assert.equal(llamadasExito[0].body.archivoBase64, 'QUJDREVGRw==');
    assert.equal(llamadasExito[0].body.archivoPreview, undefined);
    assert.equal(resFast.ok, true);
    assert.equal(resFast.fastUpload, true);

    // 3. Fallback automático ante error de red en el endpoint rápido
    const llamadasRed = [];
    globalThis.fetch = async (url, opts) => {
      llamadasRed.push({ url, body: JSON.parse(opts.body) });
      if (url.includes('/api/portal/upload-receipt')) {
        throw new Error('Failed to fetch');
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, mensaje: 'Guardado vía Bot 1 PROD' })
      };
    };

    const resRed = await uploadReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: {
        clasificacion: 'Gasto operativo',
        importe: 12000,
        archivoBase64: 'QUJD'
      }
    });

    assert.equal(llamadasRed.length, 2);
    assert.ok(llamadasRed[1].url.startsWith('https://script.google.com/'));
    assert.equal(llamadasRed[1].body.action, 'uploadReceipt');
    assert.equal(resRed.ok, true);
    assert.equal(resRed.fallbackAppsScript, true);

    // 4. Fallback automático ante timeout del endpoint rápido
    const llamadasTimeout = [];
    globalThis.fetch = async (url, opts) => {
      llamadasTimeout.push(url);
      if (url.includes('/api/portal/upload-receipt')) {
        return new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, mensaje: 'Guardado tras timeout' })
      };
    };

    const resTimeout = await uploadReceipt({
      cuit: '27301112223',
      pin: '7788',
      fastUploadTimeoutMs: 40,
      payload: {
        clasificacion: 'Gasto operativo',
        importe: 8500,
        archivoBase64: 'QUJD'
      }
    });

    assert.equal(llamadasTimeout.length, 2);
    assert.ok(llamadasTimeout[1].startsWith('https://script.google.com/'));
    assert.equal(resTimeout.ok, true);
    assert.equal(resTimeout.fallbackAppsScript, true);

    // 5. Fallback automático ante HTTP 500 o { ok: false } en el endpoint rápido
    const llamadasHttpErr = [];
    globalThis.fetch = async (url) => {
      llamadasHttpErr.push(url);
      if (url.includes('/api/portal/upload-receipt')) {
        return {
          ok: false,
          status: 500,
          text: async () => JSON.stringify({ ok: false, error: 'Error interno' })
        };
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, mensaje: 'Guardado tras HTTP 500' })
      };
    };

    const resHttp500 = await uploadReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: { clasificacion: 'Gasto operativo', importe: 5000, archivoBase64: 'QUJD' }
    });
    assert.equal(llamadasHttpErr.length, 2);
    assert.equal(resHttp500.fallbackAppsScript, true);

    const llamadasOkFalse = [];
    globalThis.fetch = async (url) => {
      llamadasOkFalse.push(url);
      if (url.includes('/api/portal/upload-receipt')) {
        return {
          ok: true,
          text: async () => JSON.stringify({ ok: false, error: 'Servicio ocupado' })
        };
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, mensaje: 'Guardado tras ok:false' })
      };
    };

    const resOkFalse = await uploadReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: { clasificacion: 'Gasto operativo', importe: 5000, archivoBase64: 'QUJD' }
    });
    assert.equal(llamadasOkFalse.length, 2);
    assert.equal(resOkFalse.fallbackAppsScript, true);

    // 6. Modo Demo (isDemo: true) no ejecuta ningún fetch
    let fetchEnDemo = 0;
    globalThis.fetch = async () => {
      fetchEnDemo += 1;
      throw new Error('No debe llamar fetch en Modo Demo');
    };
    const resDemo = await uploadReceipt({
      cuit: '20000000000',
      pin: '0000',
      isDemo: true,
      payload: {
        clasificacion: 'Gasto operativo',
        importe: 3000,
        archivoBase64: 'QUJD'
      }
    });
    assert.equal(fetchEnDemo, 0);
    assert.equal(resDemo.ok, true);
    assert.equal(resDemo.demo, true);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('analyzeReceipt prioriza VITE_FAST_ANALYZE_URL, valida timeouts y hace fallback automático a Apps Script', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;

  const store = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    }
  };

  try {
    desactivarSesionDemoSessionStorage();

    // 1. Validar URL y constantes de timeout
    assert.equal(
      obtenerFastAnalyzeUrl(),
      'https://centro-contro-lgr.vercel.app/api/portal/analyze-receipt'
    );
    assert.equal(FAST_ANALYZE_TIMEOUT_MS, 15000);
    assert.equal(FAST_UPLOAD_TIMEOUT_MS, 25000);

    // 2. Éxito en endpoint rápido: hace 1 sola llamada, limpia Base64 y devuelve fastAnalyze: true
    const llamadasExito = [];
    globalThis.fetch = async (url, opts) => {
      llamadasExito.push({ url, body: JSON.parse(opts.body) });
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            ok: true,
            datos: {
              fecha: '12/12/2026',
              importe: 19500,
              proveedor: 'ESTACION NORTE S.R.L.',
              numeroComprobante: '0003-00004421'
            }
          })
      };
    };

    const resFast = await analyzeReceipt({
      cuit: '27-30111222-3',
      pin: '7788',
      payload: {
        archivoBase64: 'data:image/jpeg;base64,QUJDREVGRw==\n',
        archivoTipo: 'image/jpeg',
        archivoNombre: 'ticket.jpg'
      }
    });

    assert.equal(llamadasExito.length, 1);
    assert.equal(
      llamadasExito[0].url,
      'https://centro-contro-lgr.vercel.app/api/portal/analyze-receipt'
    );
    assert.equal(llamadasExito[0].body.archivoBase64, 'QUJDREVGRw==');
    assert.equal(llamadasExito[0].body.mimeType, 'image/jpeg');
    assert.equal(resFast.ok, true);
    assert.equal(resFast.fastAnalyze, true);
    assert.equal(resFast.datosNormalizados.fecha, '2026-12-12');
    assert.equal(resFast.datosNormalizados.importe, '19500');
    assert.equal(resFast.datosNormalizados.proveedor, 'ESTACION NORTE S.R.L.');

    // 3. Fallback automático ante error de red en el endpoint rápido
    const llamadasRed = [];
    globalThis.fetch = async (url, opts) => {
      llamadasRed.push({ url, body: JSON.parse(opts.body) });
      if (url.includes('/api/portal/analyze-receipt')) {
        throw new Error('Failed to fetch');
      }
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            ok: true,
            fecha: '12/12/2026',
            importe: 10000,
            proveedor: 'RESPALDO GAS S.A.'
          })
      };
    };

    const resRed = await analyzeReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: { archivoBase64: 'QUJD', archivoTipo: 'image/jpeg', archivoNombre: 't1.jpg' }
    });
    assert.equal(llamadasRed.length, 2);
    assert.ok(llamadasRed[1].url.startsWith('https://script.google.com/'));
    assert.equal(llamadasRed[1].body.action, 'analyzeReceipt');
    assert.equal(resRed.ok, true);
    assert.equal(resRed.fallbackAppsScript, true);
    assert.equal(resRed.datosNormalizados.proveedor, 'RESPALDO GAS S.A.');

    // 4. Fallback automático ante timeout del endpoint rápido (40ms)
    const llamadasTimeout = [];
    globalThis.fetch = async (url, opts) => {
      llamadasTimeout.push(url);
      if (url.includes('/api/portal/analyze-receipt')) {
        return new Promise((_resolve, reject) => {
          opts.signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }
      return {
        ok: true,
        text: async () =>
          JSON.stringify({ ok: true, fecha: '12/12/2026', importe: 4200, proveedor: 'TIMEOUT OK' })
      };
    };

    const resTimeout = await analyzeReceipt({
      cuit: '27301112223',
      pin: '7788',
      fastAnalyzeTimeoutMs: 40,
      payload: { archivoBase64: 'QUJD', archivoTipo: 'image/jpeg', archivoNombre: 't2.jpg' }
    });
    assert.equal(llamadasTimeout.length, 2);
    assert.ok(llamadasTimeout[1].startsWith('https://script.google.com/'));
    assert.equal(resTimeout.ok, true);
    assert.equal(resTimeout.fallbackAppsScript, true);

    // 5. Fallback automático ante HTTP 500 y { ok: false }
    const llamadasHttp500 = [];
    globalThis.fetch = async (url) => {
      llamadasHttp500.push(url);
      if (url.includes('/api/portal/analyze-receipt')) {
        return {
          ok: false,
          status: 500,
          text: async () => JSON.stringify({ ok: false, error: 'Error 500 OCR' })
        };
      }
      return {
        ok: true,
        text: async () =>
          JSON.stringify({ ok: true, fecha: '12/12/2026', importe: 3100, proveedor: 'FALLBACK 500' })
      };
    };

    const resHttp500 = await analyzeReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: { archivoBase64: 'QUJD', archivoTipo: 'image/jpeg', archivoNombre: 't3.jpg' }
    });
    assert.equal(llamadasHttp500.length, 2);
    assert.equal(resHttp500.fallbackAppsScript, true);

    const llamadasOkFalse = [];
    globalThis.fetch = async (url) => {
      llamadasOkFalse.push(url);
      if (url.includes('/api/portal/analyze-receipt')) {
        return {
          ok: true,
          text: async () => JSON.stringify({ ok: false, error: 'No legible rápido' })
        };
      }
      return {
        ok: true,
        text: async () =>
          JSON.stringify({ ok: true, fecha: '12/12/2026', importe: 2900, proveedor: 'FALLBACK OKF' })
      };
    };

    const resOkFalse = await analyzeReceipt({
      cuit: '27301112223',
      pin: '7788',
      payload: { archivoBase64: 'QUJD', archivoTipo: 'image/jpeg', archivoNombre: 't4.jpg' }
    });
    assert.equal(llamadasOkFalse.length, 2);
    assert.equal(resOkFalse.fallbackAppsScript, true);

    // 6. Si el signal externo es abortado, NO ejecuta fallback y relanza AbortError
    const extController = new AbortController();
    const llamadasAbort = [];
    globalThis.fetch = async (url, opts) => {
      llamadasAbort.push(url);
      return new Promise((_resolve, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
        setTimeout(() => extController.abort(), 15);
      });
    };

    await assert.rejects(
      () =>
        analyzeReceipt({
          cuit: '27301112223',
          pin: '7788',
          payload: {
            archivoBase64: 'QUJD',
            archivoTipo: 'image/jpeg',
            archivoNombre: 't5.jpg',
            signal: extController.signal
          }
        }),
      (err) => err?.name === 'AbortError'
    );
    assert.equal(llamadasAbort.length, 1);

    // 7. Modo Demo (isDemo: true) no realiza ningún fetch
    let fetchEnDemo = 0;
    globalThis.fetch = async () => {
      fetchEnDemo += 1;
      throw new Error('No debe llamar fetch en Modo Demo');
    };
    const resDemo = await analyzeReceipt({
      cuit: '20000000000',
      pin: '0000',
      isDemo: true,
      payload: {
        archivoBase64: 'QUJD',
        archivoTipo: 'image/jpeg',
        archivoNombre: 'factura_a.jpg'
      }
    });
    assert.equal(fetchEnDemo, 0);
    assert.equal(resDemo.ok, true);
    assert.equal(resDemo.demo, true);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});
