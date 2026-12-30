import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { desactivarSesionDemoSessionStorage } from '../src/lib/demoMockData.ts';
import { consultarReceptorArca, updateMpPaymentState } from '../src/services/api.js';
import {
  getHoyArgentinaISO,
  getRangoMesActualArgentina
} from '../src/utils/fiscalCalculations.js';
import {
  calcularResumen12MesesUnificado,
  construirClaveCanonicaVenta,
  esDentroUltimos12Meses,
  fusionarVentasConHistorialArca
} from '../src/utils/historialArca.js';
import { calcularReglasCruzadasMixtas } from '../src/utils/unidadesExplotacion.js';

function installCleanSessionStorage() {
  const map = new Map();
  const ss = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
  globalThis.window = { sessionStorage: ss };
  globalThis.sessionStorage = ss;
  desactivarSesionDemoSessionStorage();
  return ss;
}

test('AUD-01: updateMpPaymentState en modo real (isDemo: false) sin ReferenceError para FACTURADO, YA_FACTURADO, DESCARTADO, REGISTER_CREDIT_NOTE y REOPEN_TO_PENDING', async () => {
  installCleanSessionStorage();
  const origFetch = globalThis.fetch;
  const sentPayloads = [];

  globalThis.fetch = async (_url, init) => {
    const parsed = JSON.parse(String(init?.body || '{}'));
    sentPayloads.push(parsed);
    return new Response(
      JSON.stringify({
        ok: true,
        count: Array.isArray(parsed.paymentIds) ? parsed.paymentIds.length : 1,
        paymentState: {
          paymentId: parsed.paymentId,
          state: parsed.state || 'PENDIENTE'
        }
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    // 1. FACTURADO
    const rFac = await updateMpPaymentState({
      cuit: '20-90000001-5',
      pin: '4829',
      paymentId: 'mp-101',
      state: 'FACTURADO',
      cae: '76111122223333',
      cbteNro: '00002-00000015',
      isDemo: false
    });
    assert.equal(rFac.ok, true);
    assert.equal(sentPayloads[0].paymentId, 'mp-101');
    assert.equal(sentPayloads[0].state, 'FACTURADO');

    // 2. YA_FACTURADO
    const rYa = await updateMpPaymentState({
      cuit: '20900000015',
      pin: '4829',
      paymentId: 'mp-102',
      state: 'YA_FACTURADO',
      referenciaComprobante: '0001-00000050',
      isDemo: false
    });
    assert.equal(rYa.ok, true);
    assert.equal(sentPayloads[1].state, 'YA_FACTURADO');
    assert.equal(sentPayloads[1].referenciaComprobante, '0001-00000050');

    // 3. DESCARTADO
    const rDesc = await updateMpPaymentState({
      cuit: '20900000015',
      pin: '4829',
      paymentId: 'mp-103',
      state: 'DESCARTADO',
      motivo: 'Transferencia personal',
      isDemo: false
    });
    assert.equal(rDesc.ok, true);
    assert.equal(sentPayloads[2].state, 'DESCARTADO');

    // 4. REGISTER_CREDIT_NOTE (incluso por índice inverso con facturaAsociada y sin paymentIds)
    const rNc = await updateMpPaymentState({
      cuit: '20900000015',
      pin: '4829',
      action: 'REGISTER_CREDIT_NOTE',
      facturaAsociada: '00002-00000015',
      caeFactura: '76111122223333',
      reopenOnCreditNote: true,
      creditNote: { cbteTipo: 13, cbteNro: '00002-00000004', cae: '76999988887777', estado: 'EMITIDA' },
      isDemo: false
    });
    assert.equal(rNc.ok, true);
    assert.equal(sentPayloads[3].action, 'REGISTER_CREDIT_NOTE');
    assert.equal(sentPayloads[3].facturaAsociada, '00002-00000015');
    assert.equal(sentPayloads[3].caeFactura, '76111122223333');

    // 5. REOPEN_TO_PENDING
    const rReopen = await updateMpPaymentState({
      cuit: '20900000015',
      pin: '4829',
      paymentIds: ['mp-101', 'mp-104'],
      action: 'REOPEN_TO_PENDING',
      isDemo: false
    });
    assert.equal(rReopen.ok, true);
    assert.equal(sentPayloads[4].action, 'REOPEN_TO_PENDING');
    assert.equal(sentPayloads[4].paymentId, 'mp-101');
    assert.deepEqual(sentPayloads[4].paymentIds, ['mp-101', 'mp-104']);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AUD-09: consultarReceptorArca envía headers X-Portal-Cuit y X-Portal-Pin al endpoint autenticado', async () => {
  installCleanSessionStorage();
  const origFetch = globalThis.fetch;
  let capturedHeaders = null;

  globalThis.fetch = async (_url, init) => {
    capturedHeaders = init?.headers || {};
    return new Response(
      JSON.stringify({
        ok: true,
        cuit: '30703088534',
        razonSocial: 'MERCADOLIBRE S.R.L.',
        condicionIvaReceptorId: 1,
        condicionIvaDescripcion: 'IVA Responsable Inscripto'
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const res = await consultarReceptorArca('30-70308853-4', {
      cuit: '20-90000001-5',
      pin: '4829'
    });
    assert.equal(res.ok, true);
    assert.equal(capturedHeaders['X-Portal-Cuit'], '20900000015');
    assert.equal(capturedHeaders['X-Portal-Pin'], '4829');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('AUD-11/12: Semáforo 12m sin doble resta en FC Anulada + NC C emitida, dedup por CAE 14 dígitos y ventana 12m en unidadesExplotacion', () => {
  const now = new Date('2026-12-30T15:00:00-03:00');
  const cuit = '20900000015';

  // Prefijo numérico y separador '/'
  assert.equal(
    construirClaveCanonicaVenta(cuit, {
      tipoComprobante: '15 - Recibo C',
      numeroComprobante: '00002/00000008'
    }),
    `${cuit}|15|2|8`
  );

  // Dedup secundaria por CAE 14 dígitos
  const merged = fusionarVentasConHistorialArca(
    [
      {
        id: 'app-1',
        tipoComprobante: 'Factura C',
        numeroComprobante: '00002-00000010',
        fecha: '2026-12-10',
        importe: 50000,
        cae: '76123456789012',
        estado: 'Emitida'
      }
    ],
    [
      {
        claveCanonica: `${cuit}|11|9|10`,
        cuit,
        cbteTipo: 11,
        ptoVta: 9,
        cbteNro: 10,
        numeroFormateado: '00009-00000010',
        fechaEmision: '2026-12-10',
        importePesos: 50000,
        cae: '76123456789012',
        origen: 'ARCA_CSV'
      }
    ],
    cuit
  );
  assert.equal(merged.length, 1);

  // Regla exacta sin doble resta: FC #1 ($100k, marcada Anulada) + NC #1 (-$100k, Emitida con CAE) + FC #2 ($80k) = $80k (nunca -$20k ni $0)
  const ventasSinDobleResta = [
    {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      numeroComprobante: '00002-00000001',
      fecha: '2026-11-10',
      importe: 100000,
      cae: '76000000000001',
      estado: 'Anulada'
    },
    {
      tipoComprobante: 'Nota de Crédito C',
      cbteTipo: 13,
      numeroComprobante: '00002-00000001',
      facturaAsociada: '00002-00000001',
      fecha: '2026-11-11',
      importe: 100000,
      cae: '76000000000002',
      estado: 'Emitida'
    },
    {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      numeroComprobante: '00002-00000002',
      fecha: '2026-12-01',
      importe: 80000,
      cae: '76000000000003',
      estado: 'Emitida'
    },
    // Factura vieja fuera de ventana 12m (> 1 año atrás) -> excluida
    {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      numeroComprobante: '00002-00000000',
      fecha: '2024-01-10',
      importe: 999999,
      cae: '74000000000001',
      estado: 'Emitida'
    }
  ];

  const resumen = calcularResumen12MesesUnificado(ventasSinDobleResta, now);
  assert.equal(resumen.total12Meses, 80000);
  assert.equal(esDentroUltimos12Meses('2024-01-10', now), false);
  assert.equal(esDentroUltimos12Meses('2026-12-01', now), true);

  // unidadesExplotacion aplica esDentroUltimos12Meses y no incluye factura de 2024
  const mix = calcularReglasCruzadasMixtas({
    cliente: { CUIT: cuit, Categoria: 'C', Tipo_Actividad: 'Servicios' },
    unidades: [{ id: 'U-1', tipo: 'SERVICIOS', esPrincipal: true, nombreComercial: 'Servicios' }],
    ventas: ventasSinDobleResta,
    comprasGastos: [],
    movimientosCuaderno: []
  });
  assert.equal(mix.totalIngresosUnificado, 80000);
});

test('AUD-19/21: App.jsx sin Math.max en clienteConHistorial12m y FacturarTab.jsx limpia contexto en handleRepetirFactura', () => {
  const hoy = getHoyArgentinaISO(new Date('2026-12-31T01:30:00.000Z')); // En Salta (UTC-3) todavía es 2026-12-30 22:30!
  assert.equal(hoy, '2026-12-30');
  const rango = getRangoMesActualArgentina(new Date('2026-12-31T01:30:00.000Z'));
  assert.deepEqual(rango, { inicio: '2026-12-01', fin: '2026-12-31' });

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
  assert.doesNotMatch(appSrc, /Math\.max\(baseSheet,\s*resumen12m\.total12Meses\)/);

  const facturarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/FacturarTab.jsx'), 'utf8');
  const repetirMatch = facturarSrc.match(/const handleRepetirFactura = \(fac\) => \{[\s\S]*?aplicarReceptorDesdeAgenda\(fac\);/);
  assert.ok(repetirMatch, 'Debe existir handleRepetirFactura');
  const body = repetirMatch[0];
  assert.match(body, /setMpPaymentIdsOrigen\(\[\]\)/);
  assert.match(body, /setMovimientosVinculadosIds\(\[\]\)/);
  assert.match(body, /setPresupuestoOrigen\(null\)/);
  assert.match(body, /setBorradorEditandoId\(''\)/);
  assert.match(body, /getHoyArgentinaISO\(\)/);
  assert.match(body, /getRangoMesActualArgentina\(\)/);
});
