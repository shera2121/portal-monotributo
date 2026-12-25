import test from 'node:test';
import assert from 'node:assert/strict';
import * as LucideIcons from 'lucide-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEMO_ARCA_HIST_KEY,
  desactivarSesionDemoSessionStorage
} from '../src/lib/demoMockData.ts';
import {
  calcularResumen12MesesUnificado,
  construirClaveCanonicaVenta,
  fusionarVentasConHistorialArca,
  leerHistorialArcaDemo,
  simularImportacionArcaDemo
} from '../src/utils/historialArca.js';
import { construirPrefillDesdeFacturaDuplicada } from '../src/utils/borradoresColaFacturas.js';
import { calcularEstadoMonotributo } from '../src/utils/fiscalCalculations.js';
import { calcularReglasCruzadasMixtas } from '../src/utils/unidadesExplotacion.js';

function installMemorySessionStorage() {
  const map = new Map();
  const ss = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
  globalThis.window = { sessionStorage: ss };
  globalThis.sessionStorage = ss;
  return ss;
}

test('fusiona ventas de app con historial ARCA deduplicando por claveCanonica sin pisar datos ricos', () => {
  installMemorySessionStorage();
  const cuit = '20304050607';
  const ventasApp = [
    {
      id: 'V-APP-1',
      tipoComprobante: 'Factura C',
      numeroComprobante: '00002-00000010',
      fecha: '2026-11-15',
      receptorNombre: 'Cliente Rico de la App',
      descripcion: 'Servicio mensual con detalle',
      importe: 50000,
      cae: '',
      estado: 'Emitida'
    }
  ];
  const historial = [
    {
      claveCanonica: `${cuit}|11|2|10`,
      cuit,
      cbteTipo: 11,
      ptoVta: 2,
      cbteNro: 10,
      numeroFormateado: '00002-00000010',
      fechaEmision: '2026-11-15',
      receptorDocTipo: 99,
      receptorDocNro: '0',
      receptorNombre: 'CF',
      importePesos: 50000,
      cae: '75111222333444',
      caeVto: '2026-11-25',
      origen: 'WSFE_SYNC'
    },
    {
      claveCanonica: `${cuit}|11|2|11`,
      cuit,
      cbteTipo: 11,
      ptoVta: 2,
      cbteNro: 11,
      numeroFormateado: '00002-00000011',
      fechaEmision: '2026-10-01',
      receptorDocTipo: 80,
      receptorDocNro: '30711122233',
      receptorNombre: 'Importado SA',
      importePesos: 120000,
      cae: '75999888777666',
      caeVto: '2026-10-11',
      origen: 'ARCA_CSV'
    }
  ];

  const merged = fusionarVentasConHistorialArca(ventasApp, historial, cuit);
  assert.equal(merged.length, 2);

  const appPreserved = merged.find((v) => v.id === 'V-APP-1');
  assert.equal(appPreserved.receptorNombre, 'Cliente Rico de la App');
  assert.equal(appPreserved.descripcion, 'Servicio mensual con detalle');
  assert.equal(appPreserved.cae, '75111222333444');

  const csvAdded = merged.find((v) => v.numeroComprobante === '00002-00000011');
  assert.equal(csvAdded.esImportadoArca, true);
  assert.equal(csvAdded.badgeOrigen, 'ARCA (CSV)');
  assert.equal(construirClaveCanonicaVenta(cuit, csvAdded), `${cuit}|11|2|11`);
});

test('recalcula 12m restando Nota de Crédito C y actualiza Semáforo Monotributo', () => {
  installMemorySessionStorage();
  const now = new Date('2026-12-25T12:00:00Z');
  const ventasUnificadas = [
    {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      numeroComprobante: '00002-00000001',
      fecha: '2026-11-10',
      importe: 1000000,
      cae: '111',
      estado: 'Emitida'
    },
    {
      tipoComprobante: 'Nota de Crédito C',
      cbteTipo: 13,
      numeroComprobante: '00002-00000001',
      fecha: '2026-11-12',
      importe: 250000,
      cae: '222',
      estado: 'Emitida'
    }
  ];

  const res12m = calcularResumen12MesesUnificado(ventasUnificadas, now);
  assert.equal(res12m.total12Meses, 750000);

  const cliente = {
    CUIT: '20304050607',
    Categoria: 'C',
    Tipo_Actividad: 'Servicios',
    Total_Ventas_Facturadas: res12m.total12Meses,
    Total_Compras_Gastos: 0
  };
  const est = calcularEstadoMonotributo(cliente, 0, 0);
  assert.equal(est.ventasTotales, 750000);

  const mixtas = calcularReglasCruzadasMixtas({
    cliente,
    unidades: [{ id: 'U-1', tipo: 'SERVICIOS', esPrincipal: true, nombreComercial: 'Servicios' }],
    ventas: ventasUnificadas,
    comprasGastos: [],
    movimientosCuaderno: []
  });
  assert.equal(mixtas.totalIngresosUnificado, 750000);
});

test('permite duplicar una Factura C importada con fecha de HOY y sin arrastrar mpPaymentId', () => {
  installMemorySessionStorage();
  const importada = {
    id: 'arca_20304050607|11|2|11',
    tipoComprobante: 'Factura C',
    cbteTipo: 11,
    numeroComprobante: '00002-00000011',
    fecha: '2026-08-05',
    concepto: 'Servicios',
    descripcion: 'Comprobante importado desde ARCA (CSV)',
    receptorNombre: 'Importado SA',
    receptorDocumento: '30711122233',
    importe: 120000,
    mpPaymentId: 'MP-SHOULD-NOT-COPY',
    esImportadoArca: true
  };
  const prefill = construirPrefillDesdeFacturaDuplicada(importada);
  assert.ok(prefill);
  assert.equal(prefill.importe, 120000);
  assert.equal(prefill.receptorNombre, 'Importado SA');
  assert.equal(prefill.mpPaymentId, '');
  assert.deepEqual(prefill.mpPaymentIds, []);
  assert.notEqual(prefill.fecha, '2026-08-05');
});

test('simula importación Demo con 0 fetches, persiste en sessionStorage y limpia al salir de Demo', () => {
  const ss = installMemorySessionStorage();
  const origFetch = globalThis.fetch;
  let fetchCalled = 0;
  globalThis.fetch = async () => {
    fetchCalled++;
    throw new Error('Demo NO debe llamar fetch');
  };

  try {
    const res = simularImportacionArcaDemo({
      modo: 'WSFE_SYNC',
      ventasApp: [],
      cuit: '20000000000',
      fechaRef: new Date('2026-12-25T12:00:00Z')
    });

    assert.equal(fetchCalled, 0);
    assert.equal(res.ok, true);
    assert.equal(res.resumen.totalLeidos, 5);
    assert.equal(res.resumen.nuevosAgregados, 4);
    assert.equal(res.resumen.duplicadosOmitidos, 1);
    assert.equal(res.resumen12Meses.total12Meses, 600000);
    assert.ok(ss.getItem(DEMO_ARCA_HIST_KEY));
    assert.equal(leerHistorialArcaDemo().comprobantes.length, 4);

    desactivarSesionDemoSessionStorage();
    assert.equal(ss.getItem(DEMO_ARCA_HIST_KEY), null);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('verifica que todos los íconos importados de lucide-react existan en el paquete instalado', () => {
  const files = [
    'src/components/ImportarHistorialArcaModal.jsx',
    'src/components/HistorialTab.jsx',
    'src/components/MiMonotributoTab.jsx',
    'src/components/ComprobantePreviewModal.jsx'
  ];
  for (const rel of files) {
    const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
    const m = src.match(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/);
    assert.ok(m, `Falta import lucide-react en ${rel}`);
    const names = m[1]
      .split(',')
      .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
      .filter(Boolean);
    for (const name of names) {
      assert.ok(LucideIcons[name], `Ícono inexistente ${name} en ${rel}`);
    }
  }
});
