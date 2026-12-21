import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_PLANES_COMPARATIVA,
  findMinPlanForFeature,
  isFeatureEnabled,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../src/utils/planFeatures.js';
import { normalizarCliente, normalizarPlanInfo } from '../src/utils/fiscalCalculations.js';
import { normalizarRespuestaPortal, getPortalData, requestInvoice, obtenerPendientesCliente, registrarCancelacionComprobante } from '../src/services/api.js';
import { desactivarSesionDemoSessionStorage } from '../src/lib/demoMockData.ts';
import { generarComprobantePDF } from '../src/utils/pdfComprobante.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const BOT1_DIR = path.resolve(ROOT, '..', 'apps-script-prod');

function setupMockLocalStorage() {
  const mk = () => {
    const store = new Map();
    return {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear()
    };
  };
  const ls = mk();
  const ss = mk();
  globalThis.localStorage = ls;
  globalThis.sessionStorage = ss;
  globalThis.window = { localStorage: ls, sessionStorage: ss };
  return ls;
}

// ----------------------------------------------------------------------------
// 1. Sincronización real de Planes (Plan Plus sin textos viejos ni bloqueos)
// ----------------------------------------------------------------------------
test('1. normalizarCliente y normalizarPlanInfo preservan planConfig y planesComparativa de Bot 1', () => {
  const planConfigVivo = {
    codigoPlan: 'PLUS',
    nombreVisible: 'Plan Plus',
    honorarioMensualArs: 95000,
    maxUnidadesExplotacion: 2,
    maxFacturasMes: 40,
    maxGastosMes: 60,
    maxExtractosMes: 4,
    habilitaPresupuestosPdf: true,
    habilitaCuadernoCaja: true,
    habilitaSimuladorFacturacion: true,
    habilitaDictadoVoz: true,
    etiquetaPrioridad: 'Prioritaria · Menos de 24 hs hábiles',
    slaHorasHabiles: 24,
    canalesConsulta: ['WhatsApp', 'Asistente GR', 'Email']
  };
  const planesVivo = [
    {
      codigo: 'BASICO',
      nombre: 'Plan Básico',
      honorarioMensualArs: 65000,
      maxFacturasMes: 10,
      maxGastosMes: 15,
      maxExtractosMes: 1,
      maxUnidadesExplotacion: 1,
      habilitaPresupuestosPdf: false,
      habilitaCuadernoCaja: false,
      etiquetaPrioridad: 'Estándar · 24–48 hs hábiles',
      slaHorasHabiles: 48
    },
    {
      codigo: 'PLUS',
      nombre: 'Plan Plus',
      honorarioMensualArs: 95000,
      maxFacturasMes: 40,
      maxGastosMes: 60,
      maxExtractosMes: 4,
      maxUnidadesExplotacion: 2,
      habilitaPresupuestosPdf: true,
      habilitaCuadernoCaja: true,
      habilitaSimuladorFacturacion: true,
      habilitaDictadoVoz: true,
      etiquetaPrioridad: 'Prioritaria · Menos de 24 hs hábiles',
      slaHorasHabiles: 24
    },
    {
      codigo: 'ELITE',
      nombre: 'Plan Elite',
      honorarioMensualArs: 135000,
      maxFacturasMes: null,
      maxGastosMes: null,
      maxExtractosMes: null,
      maxUnidadesExplotacion: 3,
      habilitaPresupuestosPdf: true,
      habilitaCuadernoCaja: true,
      etiquetaPrioridad: 'Preferencial · Atención prioritaria en el día',
      slaHorasHabiles: 8
    }
  ];

  const cli = normalizarCliente({
    Cliente: 'PRUEBA SISTEMA SALTA',
    CUIT: '20900000015',
    planPortal: 'PLUS',
    planConfig: planConfigVivo,
    planesComparativa: planesVivo,
    planInfo: { codigo: 'PLUS', nombre: 'Plan Plus', limites: { maxFacturasMes: 40, maxGastosMes: 60 } }
  });

  assert.ok(cli.planConfig);
  assert.equal(cli.planConfig.maxFacturasMes, 40);
  assert.equal(cli.planConfig.maxExtractosMes, 4);
  assert.equal(cli.planesComparativa.length, 3);

  const planInfo = normalizarPlanInfo(cli.planInfo, cli);
  assert.ok(planInfo.planConfig);
  assert.equal(planInfo.features.presupuestosMarca, true);
  assert.equal(planInfo.features.disenoFactura, true);

  const cfg = resolvePlanConfig(cli);
  assert.equal(isFeatureEnabled(cfg, 'habilitaPresupuestosPdf'), true);
  assert.equal(isFeatureEnabled(cfg, 'habilitaDisenoFactura'), true);
  assert.equal(isFeatureEnabled(cfg, 'habilitaCuadernoCaja'), true);

  const comparativa = resolvePlanesComparativa(cli);
  assert.equal(comparativa[1].nombreVisible, 'Plan Plus');
  assert.equal(comparativa[1].bullets, undefined); // sin bullets viejos hardcodeados
  assert.equal(comparativa[1].maxFacturasMes, 40);
  assert.equal(comparativa[1].maxExtractosMes, 4);
  assert.equal(comparativa[1].habilitaDisenoFactura, true);
  assert.equal(
    findMinPlanForFeature(comparativa, 'habilitaDisenoFactura').label,
    'Disponible desde Plan Plus'
  );

  // Verificar que los fallbacks locales no tengan los textos viejos
  const defaultSrc = JSON.stringify(DEFAULT_PLANES_COMPARATIVA);
  assert.equal(defaultSrc.includes('Facturas y gastos ilimitados · 3 extractos/mes'), false);
  assert.equal(defaultSrc.includes('Atención Preferencial (4h)'), false);

  // Verificar normalizarRespuestaPortal también conserva planConfig y planesComparativa
  const resp = normalizarRespuestaPortal(
    {
      cliente: {
        Cliente: 'PRUEBA SISTEMA SALTA',
        CUIT: '20900000015',
        planPortal: 'PLUS',
        planConfig: planConfigVivo,
        planesComparativa: planesVivo
      },
      ventas: [],
      comprasGastos: []
    },
    '20900000015'
  );
  assert.equal(resp.planConfig.maxFacturasMes, 40);
  assert.equal(resp.planesComparativa.length, 3);
});

test('1b. UpgradePlanModal no contiene textos viejos hardcodeados y genera bullets dinámicos', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/UpgradePlanModal.jsx'), 'utf8');
  assert.equal(src.includes('Facturas y gastos ilimitados · 3 extractos/mes'), false);
  assert.equal(src.includes('Atención Preferencial (4h)'), false);
  assert.match(src, /Presupuestos PDF y diseño/);
  assert.match(src, /habilitaDisenoFactura/);
});

// ----------------------------------------------------------------------------
// 2. Diferenciación visual de los 3 estilos (Clásico, Moderno, Minimalista)
// ----------------------------------------------------------------------------
test('2. MarcaDisenoModal renderiza los 3 estilos diferenciados y mantiene blindaje legal', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/MarcaDisenoModal.jsx'), 'utf8');
  assert.match(src, /data-estilo="moderno"/);
  assert.match(src, /data-estilo="minimalista"/);
  assert.match(src, /data-estilo="clasico"/);
  assert.match(src, /COD\. 011/);
  assert.match(src, /NO FISCAL/);
  assert.match(src, /Documento no válido como factura/);
  assert.match(src, /obtenerTextoContrasteHex/);
});

test('2b. pdfComprobante.js genera PDFs distintos para clasico, moderno y minimalista en Factura C, NC C y Presupuesto', async () => {
  const baseCliente = { Cliente: 'Taller Norte', CUIT: '20900000015', Localidad: 'Salta', Punto_Venta: 2 };
  const baseReceptor = { nombre: 'Cliente Ejemplo', documento: '30712345678', condicionIva: 'Responsable Monotributo' };
  const baseItems = [{ descripcion: 'Servicio técnico mensual', cantidad: 1, precioUnitario: 30000 }];

  const resultadosFac = {};
  for (const estilo of ['clasico', 'moderno', 'minimalista']) {
    const res = await generarComprobantePDF({
      tipo: 'FACTURA',
      cliente: baseCliente,
      receptor: baseReceptor,
      items: baseItems,
      observaciones: 'Pago por transferencia',
      arcaData: {
        tipoComprobante: 'Factura C',
        cbteTipo: 11,
        numeroComprobante: '00002-00000010',
        puntoVenta: 2,
        fecha: '2026-12-21',
        cae: '76123456789012',
        vtoCae: '2026-12-31'
      },
      diseno: { estilo, colorPrincipal: '#0F4C5C' }
    });
    assert.ok(res.blob.size > 500);
    assert.equal(res.total, 30000);
    resultadosFac[estilo] = await res.blob.text();
  }

  // Verificar que los 3 estilos efectivamente producen PDFs estructuralmente diferentes
  assert.notEqual(resultadosFac.clasico, resultadosFac.moderno);
  assert.notEqual(resultadosFac.moderno, resultadosFac.minimalista);
  assert.notEqual(resultadosFac.clasico, resultadosFac.minimalista);

  // Blindaje legal en Nota de Crédito C y Presupuesto
  const ncPdf = await generarComprobantePDF({
    tipo: 'FACTURA',
    cliente: baseCliente,
    receptor: baseReceptor,
    items: baseItems,
    arcaData: {
      tipoComprobante: 'Nota de Crédito C',
      cbteTipo: 13,
      numeroComprobante: '00002-00000001',
      facturaAsociada: '00002-00000010',
      puntoVenta: 2,
      fecha: '2026-12-21',
      cae: '76123456789099',
      vtoCae: '2026-12-31'
    },
    diseno: { estilo: 'moderno', colorPrincipal: '#E36414' }
  });
  assert.match(ncPdf.filename, /Nota_de_Credito_C/);

  const presPdf = await generarComprobantePDF({
    tipo: 'PRESUPUESTO',
    cliente: baseCliente,
    receptor: baseReceptor,
    items: baseItems,
    arcaData: { numeroComprobante: 'P-0001-00000005', fecha: '2026-12-21' },
    diseno: { estilo: 'minimalista', colorPrincipal: '#0F4C5C' }
  });
  assert.match(presPdf.filename, /^Presupuesto_/);
});

// ----------------------------------------------------------------------------
// 3. Circuito de Seña / Pago parcial 100% claro y registrado en Cobros
// ----------------------------------------------------------------------------
test('3. FacturarTab muestra resumen en tiempo real de seña y Ver en Cobros en ambas confirmaciones', () => {
  const factSrc = fs.readFileSync(path.join(ROOT, 'src/components/FacturarTab.jsx'), 'utf8');
  assert.match(factSrc, /data-testid="resumen-sena-realtime"/);
  assert.match(factSrc, /Total factura/);
  assert.match(factSrc, /Cobrado hoy \(seña\)/);
  assert.match(factSrc, /Saldo pendiente a cobrar/);
  assert.match(factSrc, /quedará en Ventas › Cobros/);
  assert.match(factSrc, /onIrACobros/);
  const matchesVerEnCobros = factSrc.match(/Ver en Cobros/g) || [];
  assert.ok(matchesVerEnCobros.length >= 2, 'Debe aparecer Ver en Cobros en ambas confirmaciones');
});

test('3b. Modo Demo registra factura con seña en Ventas › Cobros (automático y manual) y permite cancelarla', async () => {
  const prevWindow = globalThis.window;
  setupMockLocalStorage();
  try {
    await getPortalData({ cuit: '20000000000', pin: '0000' });

    const resAuto = await requestInvoice({
      cuit: '20000000000',
      pin: '0000',
      payload: {
        tipoComprobante: 'Factura C',
        cbteTipo: 11,
        puntoVenta: 1,
        concepto: 'Servicios',
        fecha: '2026-12-21',
        receptorTipo: 'Consumidor Final',
        receptorNombre: 'Juan Perez',
        condicionVenta: 'Contado',
        medioCobro: 'Efectivo',
        descripcion: 'Servicio con seña auto',
        importe: 30000,
        estadoPago: 'Pago Parcial',
        montoCancelado: 15000,
        arcaDirectMode: true
      }
    });
    assert.equal(resAuto.ok, true);

    const resManual = await requestInvoice({
      cuit: '20000000000',
      pin: '0000',
      payload: {
        tipoComprobante: 'Factura C',
        cbteTipo: 11,
        puntoVenta: 1,
        concepto: 'Servicios',
        fecha: '2026-12-21',
        receptorTipo: 'Consumidor Final',
        receptorNombre: 'Maria Gomez',
        condicionVenta: 'Contado',
        medioCobro: 'Efectivo',
        descripcion: 'Servicio con seña manual',
        importe: 40000,
        estadoPago: 'Pago Parcial',
        montoCancelado: 10000,
        arcaDirectMode: false,
        forzarColaManual: true
      }
    });
    assert.equal(resManual.ok, true);

    const pendientes = await obtenerPendientesCliente({ cuit: '20000000000', pin: '0000' });
    const itemAuto = pendientes.pendientes.find((p) => p.razonSocial === 'Juan Perez');
    const itemManual = pendientes.pendientes.find((p) => p.razonSocial === 'Maria Gomez');
    assert.ok(itemAuto, 'Factura automática con seña debe aparecer en Cobros');
    assert.equal(itemAuto.importeTotal, 30000);
    assert.equal(itemAuto.importeCancelado, 15000);
    assert.equal(itemAuto.saldoPendiente, 15000);
    assert.equal(itemAuto.origen, 'MOVIMIENTO_CLIENTE');

    assert.ok(itemManual, 'Pedido manual con seña debe aparecer en Cobros');
    assert.equal(itemManual.importeTotal, 40000);
    assert.equal(itemManual.importeCancelado, 10000);
    assert.equal(itemManual.saldoPendiente, 30000);
    assert.equal(itemManual.origen, 'PEDIDO_PENDIENTE');

    // Cobrar el saldo del pedido manual
    const canc = await registrarCancelacionComprobante({
      cuit: '20000000000',
      pin: '0000',
      fila: itemManual.fila,
      origen: itemManual.origen,
      nuevoImporteCancelado: 30000,
      sumar: true
    });
    assert.equal(canc.ok, true);

    const pendientesDesp = await obtenerPendientesCliente({ cuit: '20000000000', pin: '0000' });
    assert.equal(pendientesDesp.pendientes.find((p) => p.razonSocial === 'Maria Gomez'), undefined);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
  }
});

test('3c. Backend PortalPWA.perfil-fiscal.js expone y cancela PEDIDO_PENDIENTE con seña', () => {
  const code = fs.readFileSync(path.join(BOT1_DIR, 'PortalPWA.perfil-fiscal.js'), 'utf8');
  const ctxSandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    RegExp,
    JSON,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    SpreadsheetApp: { flush: () => {} },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) }
  };
  vm.createContext(ctxSandbox);
  vm.runInContext(code, ctxSandbox);

  // Mock sheet de Pedidos de Facturación
  const pedidosRows = [
    ['Fecha', 'Cliente', 'ChatId', 'Tipo', 'Concepto', 'CondIva', 'Doc', 'RazonSocial', 'Periodo', 'CondVenta', 'Detalle', 'Importe', 'Estado', 'Observaciones'],
    [new Date('2026-12-21T12:00:00Z'), 'PRUEBA SISTEMA SALTA', '4829', 'Factura C', 'Servicios', 'Consumidor Final', 'S/D', 'Cliente Seña', '2026-12', 'Contado', 'Trabajo', 30000, 'Pendiente de Emisión (Estudio)', 'Solicitada desde App PWA | EstadoPago: Pago Parcial | Cancelado: 15000 | MedioCobro: Efectivo']
  ];
  const mockSheetPed = {
    getLastRow: () => pedidosRows.length,
    getLastColumn: () => 14,
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => pedidosRows.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
      setValue: (v) => { pedidosRows[r - 1][c - 1] = v; }
    })
  };
  const mockSheetMov = {
    getLastRow: () => 4,
    getLastColumn: () => 19,
    getRange: () => ({ getValues: () => [], getFormulas: () => [], getRichTextValues: () => [], getNotes: () => [] })
  };
  const mockSs = {
    getSheetByName: (name) => (name === 'Pedidos de Facturación' ? mockSheetPed : null)
  };
  ctxSandbox.pwaFinResolverClienteYLegajo_ = () => ({
    ok: true,
    cliente: { cuit: '20900000015', nombre: 'PRUEBA SISTEMA SALTA' },
    legajoId: 'legajo-1',
    ssLegajo: {},
    sheetMov: mockSheetMov
  });

  const resPend = ctxSandbox.pwaObtenerPendientesCliente_('20900000015', { ss: mockSs });
  assert.equal(resPend.ok, true);
  assert.equal(resPend.pendientes.length, 1);
  assert.equal(resPend.pendientes[0].origen, 'PEDIDO_PENDIENTE');
  assert.equal(resPend.pendientes[0].importeTotal, 30000);
  assert.equal(resPend.pendientes[0].importeCancelado, 15000);
  assert.equal(resPend.pendientes[0].saldoPendiente, 15000);
  assert.equal(resPend.pendientes[0].medioCobro, 'Efectivo');
  assert.equal(resPend.resumen.totalACobrar, 15000);

  const resCanc = ctxSandbox.pwaRegistrarCancelacionComprobante_(
    { cuit: '20900000015', fila: 2, origen: 'PEDIDO_PENDIENTE', nuevoImporteCancelado: 15000, sumar: true, fechaCancelacion: '21/12/2026' },
    { ss: mockSs }
  );
  assert.equal(resCanc.ok, true);
  assert.equal(resCanc.estadoPago, 'Cobrado');
  assert.equal(resCanc.importeCancelado, 30000);
  assert.equal(resCanc.saldoPendiente, 0);
  assert.match(pedidosRows[1][13], /EstadoPago: Cobrado/);
  assert.match(pedidosRows[1][13], /Cancelado: 30000/);
});

// ----------------------------------------------------------------------------
// 4. Caja Rápida visible para Servicios cuando habilitaCuadernoCaja es true
// ----------------------------------------------------------------------------
test('4. VentasTab muestra Caja Rápida para clientes Servicios con habilitaCuadernoCaja activo', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/VentasTab.jsx'), 'utf8');
  // Mantiene Factura C como vista inicial para Servicios y Caja Rápida para Comercio
  assert.match(src, /unidad\?\.tipo === 'COMERCIO' \? 'caja' : 'factura'/);
  // No restringe la pestaña ni el render de Caja Rápida únicamente a esComercio
  assert.equal(src.includes("vista === 'caja' && (!esComercio || !permiteCuadernoCaja)"), false);
  assert.equal(src.includes("{esComercio && vistaEfectiva === 'caja' && ("), false);
  assert.match(src, /vista === 'caja' && !permiteCuadernoCaja \? 'factura' : vista/);
  assert.match(src, /permiteCuadernoCaja \|\| esComercio/);
  assert.match(src, /\{permiteCuadernoCaja && vistaEfectiva === 'caja' && \(/);
  // Conecta Ver en Cobros desde FacturarTab
  assert.match(src, /onIrACobros=\{\(\) => setVista\('pendientes'\)\}/);
});
