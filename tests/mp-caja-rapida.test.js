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
  yaExisteCobroMpEnMovimientos
} from '../src/utils/mercadoPagoBridge.js';
import {
  disconnectMp,
  fetchMpPayments,
  getMpStatus,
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

test('Mercado Pago bridge excluye cobros de Mercado Libre por defecto en selección rápida', () => {
  const demoPayments = crearCobrosDemoMercadoPago();
  assert.equal(demoPayments.length, 2);
  assert.equal(demoPayments[0].origenMercadoLibre, false);
  assert.equal(demoPayments[1].origenMercadoLibre, true);

  const seleccionables = filtrarCobrosMpSeleccionablesRapido(demoPayments);
  assert.equal(seleccionables.length, 1);
  assert.equal(seleccionables[0].id, 'demo-mp-1001');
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

test('Modo Demo Mercado Pago realiza 0 fetches HTTP y simula el ciclo completo', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('No debe llamarse fetch en Modo Demo');
  };

  try {
    const startRes = await startMpOAuth({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(startRes.ok, true);
    assert.equal(startRes.demo, true);

    const statusRes = await getMpStatus({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(statusRes.ok, true);
    assert.equal(statusRes.demo, true);

    const listRes = await fetchMpPayments({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(listRes.ok, true);
    assert.equal(listRes.demo, true);

    const stateRes = await updateMpPaymentState({
      cuit: '20000000000',
      pin: '0000',
      paymentId: 'demo-mp-1001',
      state: 'DESCARTADO',
      isDemo: true
    });
    assert.equal(stateRes.ok, true);

    const discRes = await disconnectMp({ cuit: '20000000000', pin: '0000', isDemo: true });
    assert.equal(discRes.ok, true);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Todos los íconos lucide-react importados en MercadoPagoCajaCard.jsx existen', () => {
  const cardPath = path.resolve(process.cwd(), 'src/components/MercadoPagoCajaCard.jsx');
  const src = fs.readFileSync(cardPath, 'utf8');
  const match = src.match(/import\s*\{([\s\S]*?)\}\s*from\s*['"]lucide-react['"]/);
  assert.ok(match, 'Debe importar íconos desde lucide-react');
  const icons = match[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const lucide = require('lucide-react');
  for (const iconName of icons) {
    assert.ok(lucide[iconName], `Ícono faltante en lucide-react: ${iconName}`);
  }
});
