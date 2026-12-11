import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatearNumeroComprobanteOcr,
  normalizarFechaOcr,
  normalizarRespuestaOcr
} from '../src/utils/ocrMapper.js';
import { analyzeReceipt } from '../src/services/api.js';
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
