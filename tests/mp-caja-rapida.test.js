import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  construirMovimientoCuadernoDesdeCobroMp,
  construirPrefillFacturaDesdeCobroMp,
  crearCobrosDemoMercadoPago,
  filtrarCobrosMpSeleccionablesRapido,
  normalizarCobroMpFrontend,
  resolverFacturaDeCobroMp,
  yaExisteCobroMpEnMovimientos
} from '../src/utils/mercadoPagoBridge.js';
import {
  construirTextoResumenWhatsApp,
  construirUrlWhatsAppComprobante
} from '../src/utils/facturaPdfActions.js';
import {
  disconnectMp,
  fetchMpPayments,
  getMpStatus,
  requestInvoice,
  startMpOAuth,
  updateMpPaymentState
} from '../src/services/api.js';

const require = createRequire(import.meta.url);

test('Mercado Pago bridge usa siempre el monto BRUTO para facturar y conserva neto informativo', () => {
  const cobro = normalizarCobroMpFrontend({
    id: '551122',
    transaction_amount: 15000,
    transaction_details: { net_received_amount: 14100 },
    point_of_interaction: { type: 'INSTORE' },
    description: 'Venta mostrador'
  });

  assert.equal(cobro.montoFacturable, 15000);
  assert.equal(cobro.montoNetoAcreditado, 14100);
  assert.equal(cobro.comisionesMp, 900);
  assert.equal(cobro.origenMercadoLibre, false);

  const prefill = construirPrefillFacturaDesdeCobroMp(cobro);
  assert.equal(prefill.importe, 15000);
  assert.equal(prefill.items[0].precioUnitario, 15000);
  assert.equal(prefill.mpPaymentId, '551122');
});

test('Mercado Pago bridge excluye cobros de Mercado Libre por defecto e incluye demo facturado', () => {
  const demoPayments = crearCobrosDemoMercadoPago();
  assert.equal(demoPayments.length, 3);
  assert.equal(demoPayments[0].origenMercadoLibre, false);
  assert.equal(demoPayments[1].origenMercadoLibre, true);
  assert.equal(demoPayments[2].estado, 'FACTURADO');
  assert.ok(demoPayments[2].invoice?.cae);

  const seleccionables = filtrarCobrosMpSeleccionablesRapido(demoPayments);
  assert.equal(seleccionables.length, 1);
  assert.equal(seleccionables[0].id, 'demo-mp-1001');
});

test('resolverFacturaDeCobroMp hace fallback al historial de ventas si faltan metadatos en el cobro', () => {
  const cobroLegacy = {
    id: 'pay-legacy-1',
    estado: 'FACTURADO',
    montoFacturable: 12000,
    cae: '75001122334455',
    cbteNro: '00002-00000009'
  };
  const ventas = [
    {
      id: 'V-9',
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      puntoVenta: 2,
      numeroComprobante: '00002-00000009',
      cae: '75001122334455',
      vtoCae: '2027-01-03',
      fecha: '2026-12-24',
      importe: 12000,
      receptorNombre: 'Cliente Respaldo',
      unidadExplotacion: 'Servicios / Taller'
    }
  ];

  const resuelto = resolverFacturaDeCobroMp(cobroLegacy, ventas, '20000000000');
  assert.equal(resuelto.puedeVer, true);
  assert.equal(resuelto.puedeDescargarPdf, true);
  assert.equal(resuelto.puedeAnular, true);
  assert.equal(resuelto.puedeDevolverAPendientes, false);
  assert.equal(resuelto.factura.receptorNombre, 'Cliente Respaldo');
  assert.equal(resuelto.factura.puntoVenta, 2);

  // Sin metadatos ni match en historial => deshabilita acciones incompatibles sin romper
  const cobroSinDatos = {
    id: 'pay-empty-1',
    estado: 'FACTURADO',
    montoFacturable: 5000,
    cbteNro: 'Solicitada'
  };
  const sinDatos = resolverFacturaDeCobroMp(cobroSinDatos, [], '20000000000');
  assert.equal(sinDatos.puedeAnular, false);
  assert.equal(sinDatos.puedeDescargarPdf, false);
  assert.equal(sinDatos.puedeDevolverAPendientes, false);
  assert.ok(sinDatos.motivoNoAnular.length > 0);
});

test('WhatsApp fallback arma enlace wa.me con tipo, número, monto y CAE', () => {
  const item = {
    tipoComprobante: 'Factura C',
    numeroComprobante: '00002-00000018',
    fecha: '2026-12-24',
    importe: 29500,
    cae: '76251224001842'
  };
  const texto = construirTextoResumenWhatsApp(item, { Cliente: 'Estudio Test' });
  assert.match(texto, /Factura C 00002-00000018/);
  assert.match(texto, /76251224001842/);
  const waUrl = construirUrlWhatsAppComprobante(item, { Cliente: 'Estudio Test' });
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
});

test('Mercado Pago bridge impide duplicar el mismo mpPaymentId en Caja Rápida', () => {
  const cobro = crearCobrosDemoMercadoPago()[0];
  const payloadMov = construirMovimientoCuadernoDesdeCobroMp(cobro, {
    id: 'U-2',
    nombreComercial: 'Local Centro',
    tipo: 'COMERCIO',
    puntoVentaArca: 2
  });

  assert.equal(payloadMov.importe, 18500);
  assert.equal(payloadMov.mpPaymentId, 'demo-mp-1001');
  assert.equal(yaExisteCobroMpEnMovimientos([payloadMov], 'demo-mp-1001'), true);
  assert.equal(yaExisteCobroMpEnMovimientos([payloadMov], 'otro-id'), false);
  assert.equal(
    yaExisteCobroMpEnMovimientos([{ detalle: 'Venta [MP#demo-mp-1001]' }], 'demo-mp-1001'),
    true
  );
});

test('Modo Demo Mercado Pago realiza 0 fetches HTTP y simula el ciclo completo con NC C y reapertura', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const mem = new Map();
  const localMem = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k)
    },
    localStorage: {
      getItem: (k) => (localMem.has(k) ? localMem.get(k) : null),
      setItem: (k, v) => localMem.set(k, String(v)),
      removeItem: (k) => localMem.delete(k)
    }
  };
  mem.set(
    'gr_portal_demo_session_v1',
    JSON.stringify({ isDemo: true, cuit: '20000000000', pin: '0000', startedAt: new Date().toISOString() })
  );
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('No debe llamarse fetch en Modo Demo');
  };

  try {
    const startRes = await startMpOAuth({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(startRes.ok, true);

    const statusRes = await getMpStatus({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(statusRes.ok, true);

    // No permite devolver a pendientes sin NC C
    const blockedReopen = await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: 'demo-mp-1003',
      action: 'REOPEN_TO_PENDING',
      isDemo: true
    });
    assert.equal(blockedReopen.ok, false);
    assert.equal(blockedReopen.errorCode, 'REOPEN_REQUIRES_CREDIT_NOTE');

    // Registrar NC C sobre demo-mp-1003
    const ncRes = await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: 'demo-mp-1003',
      action: 'REGISTER_CREDIT_NOTE',
      creditNote: {
        cbteTipo: 13,
        ptoVta: 2,
        cbteNro: '00002-00000019',
        cae: '76251224001900',
        estado: 'EMITIDA'
      },
      isDemo: true
    });
    assert.equal(ncRes.ok, true);

    // Bloquea segunda NC C distinta
    const dupNc = await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: 'demo-mp-1003',
      action: 'REGISTER_CREDIT_NOTE',
      creditNote: {
        cbteTipo: 13,
        ptoVta: 2,
        cbteNro: '00002-00000020',
        cae: '76251224002000',
        estado: 'EMITIDA'
      },
      isDemo: true
    });
    assert.equal(dupNc.ok, false);
    assert.equal(dupNc.errorCode, 'ALREADY_ANNULLED');

    // Devolver a pendientes y verificar trazabilidad
    const reopenRes = await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: 'demo-mp-1003',
      action: 'REOPEN_TO_PENDING',
      isDemo: true
    });
    assert.equal(reopenRes.ok, true);
    assert.equal(reopenRes.paymentState.state, 'PENDIENTE');
    assert.equal(reopenRes.paymentState.previousInvoices.length, 1);

    // Refacturar y verificar que queda en FACTURADO con historial previo
    const reinvoiceRes = await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: 'demo-mp-1003',
      state: 'FACTURADO',
      cae: '76251224002100',
      cbteNro: '00002-00000021',
      invoice: { cbteTipo: 11, ptoVta: 2, cbteNro: '00002-00000021', cae: '76251224002100' },
      isDemo: true
    });
    assert.equal(reinvoiceRes.ok, true);

    const listRes = await fetchMpPayments({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(listRes.ok, true);
    const refac = listRes.payments.find((p) => p.id === 'demo-mp-1003');
    assert.equal(refac.estado, 'FACTURADO');
    assert.equal(refac.invoice.cbteNro, '00002-00000021');
    assert.equal(refac.previousInvoices.length, 1);

    // Regresión: requestInvoice en Demo con mpPaymentId emite Factura C con CAE aunque arcaDirectMode sea false
    const demoPayId = 'demo-mp-1001';
    const inv1 = await requestInvoice({
      cuit: '20000000000',
      pin: '0000',
      payload: {
        tipoComprobante: 'Factura C',
        cbteTipo: 11,
        puntoVenta: 2,
        concepto: 'Productos',
        receptorTipo: 'Consumidor Final',
        importe: 18500,
        descripcion: 'Venta mostrador QR',
        arcaDirectMode: false,
        mpPaymentId: demoPayId
      }
    });
    assert.equal(inv1.ok, true);
    assert.ok(inv1.cae, 'Debe generar CAE simulado al facturar cobro MP en Demo');
    assert.ok(inv1.nroFormateado, 'Debe generar número formateado al facturar cobro MP en Demo');

    await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: demoPayId,
      state: 'FACTURADO',
      cae: inv1.cae,
      cbteNro: inv1.nroFormateado,
      invoice: {
        cbteTipo: 11,
        ptoVta: 2,
        cbteNro: inv1.nroFormateado,
        cae: inv1.cae,
        importe: 18500
      },
      isDemo: true
    });

    const nc1 = await requestInvoice({
      cuit: '20000000000',
      pin: '0000',
      payload: {
        tipoComprobante: 'Nota de Crédito C',
        cbteTipo: 13,
        puntoVenta: 2,
        facturaAsociada: inv1.nroFormateado,
        importe: 18500,
        arcaDirectMode: true
      }
    });
    assert.ok(nc1.cae);
    await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: demoPayId,
      action: 'REGISTER_CREDIT_NOTE',
      creditNote: {
        cbteTipo: 13,
        ptoVta: 2,
        cbteNro: nc1.ncFormateada,
        cae: nc1.cae,
        estado: 'EMITIDA',
        facturaAsociada: inv1.nroFormateado
      },
      isDemo: true
    });
    await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: demoPayId,
      action: 'REOPEN_TO_PENDING',
      isDemo: true
    });

    const inv2 = await requestInvoice({
      cuit: '20000000000',
      pin: '0000',
      payload: {
        tipoComprobante: 'Factura C',
        cbteTipo: 11,
        puntoVenta: 2,
        concepto: 'Productos',
        receptorTipo: 'Consumidor Final',
        importe: 18500,
        descripcion: 'Refacturación QR',
        arcaDirectMode: false,
        mpPaymentId: demoPayId
      }
    });
    assert.ok(inv2.cae);
    assert.notEqual(inv2.nroFormateado, inv1.nroFormateado);
    const setRe = await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: demoPayId,
      state: 'FACTURADO',
      cae: inv2.cae,
      cbteNro: inv2.nroFormateado,
      invoice: {
        cbteTipo: 11,
        ptoVta: 2,
        cbteNro: inv2.nroFormateado,
        cae: inv2.cae,
        importe: 18500
      },
      isDemo: true
    });
    assert.equal(setRe.ok, true);

    const listFinal = await fetchMpPayments({ cuit: '20000000000', pin: '0000', isDemo: true });
    const payFinal = listFinal.payments.find((p) => p.id === demoPayId);
    assert.equal(payFinal.estado, 'FACTURADO');
    assert.equal(payFinal.invoice.cbteNro, inv2.nroFormateado);
    assert.equal(payFinal.previousInvoices.length, 1);
    const resFinal = resolverFacturaDeCobroMp(payFinal, [], '20000000000');
    assert.equal(resFinal.puedeVer, true);
    assert.equal(resFinal.puedeDescargarPdf, true);
    assert.equal(resFinal.puedeCompartir, true);
    assert.equal(resFinal.puedeAnular, true);

    const discRes = await disconnectMp({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(discRes.ok, true);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
  }
});

test('Todos los íconos lucide-react importados en componentes MP y menú unificado existen', () => {
  const lucide = require('lucide-react');
  const files = [
    'src/components/MercadoPagoCajaCard.jsx',
    'src/components/ComprobanteActionMenu.jsx',
    'src/components/ComprobantePreviewModal.jsx'
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const match = src.match(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/);
    assert.ok(match, `Debe importar íconos desde lucide-react en ${rel}`);
    const icons = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const iconName of icons) {
      assert.ok(lucide[iconName], `Ícono faltante en lucide-react (${rel}): ${iconName}`);
    }
  }
});
