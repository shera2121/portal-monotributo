import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { normalizarRespuestaPortal } from '../src/services/api.js';
import {
  guardarSnapshotPortal,
  leerSnapshotPortal
} from '../src/utils/portalSnapshotCache.js';
import {
  CLASIFICACIONES_COMPROBANTE,
  CLASIFICACIONES_GASTOS_COMUNES,
  obtenerEtiquetaVisibleClasificacion
} from '../src/utils/ocrMapper.js';
import {
  MEDIOS_PAGO_MONO,
  esDebitoRechazadoMes,
  normalizarMedioPagoMono,
  resolverEstadoVisualCuota
} from '../src/utils/medioPagoMono.js';
import {
  BURBUJA_AUTO_HIDE_MOBILE_MS,
  debeMostrarBurbujaAsistente,
  responderConsultaAsistente
} from '../src/utils/asistenteContableGR.js';
import { construirContextoAsistenteApp } from '../src/utils/contextoAsistenteApp.js';

test('Gastos excluye Pago VEP y Pago Honorarios de 2. Clasificación y enlaza a Mi Monotributo', () => {
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Pago VEP / Monotributo'), false);
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Pago Honorarios'), false);
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Compra / Proveedor'), true);
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Gasto operativo'), true);

  // Compatibilidad OCR/tests históricos intacta
  assert.equal(CLASIFICACIONES_COMPROBANTE.includes('Pago VEP / Monotributo'), true);
  assert.equal(CLASIFICACIONES_COMPROBANTE.includes('Pago Honorarios'), true);

  const cargarSrc = fs.readFileSync(path.resolve('src/components/CargarComprobanteTab.jsx'), 'utf8');
  assert.match(cargarSrc, /CLASIFICACIONES_GASTOS_COMUNES/);
  assert.match(cargarSrc, /Informalo en Mi Monotributo/);
});

test('Burbuja móvil de Asistente GR soporta auto-ocultado en 5-6s', () => {
  assert.ok(BURBUJA_AUTO_HIDE_MOBILE_MS >= 5000 && BURBUJA_AUTO_HIDE_MOBILE_MS <= 6000);
  assert.equal(debeMostrarBurbujaAsistente({ abierto: false, ocultarBoton: false, burbujaCerrada: false, burbujaAutoOculta: false }), true);
  assert.equal(debeMostrarBurbujaAsistente({ abierto: false, ocultarBoton: false, burbujaCerrada: false, burbujaAutoOculta: true }), false);
});

test('medioPagoMono: resuelve VEP por defecto, Débito CBU/Tarjeta activo, Rechazado y Pagado', () => {
  assert.equal(normalizarMedioPagoMono({}), MEDIOS_PAGO_MONO.VEP);
  assert.equal(normalizarMedioPagoMono({ Medio_Pago_Mono: 'DEBITO_AUTOMATICO_CBU' }), MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_CBU);
  assert.equal(normalizarMedioPagoMono({ medioPagoMono: 'DEBITO_AUTOMATICO_TARJETA' }), MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_TARJETA);

  const vepPend = resolverEstadoVisualCuota({ Estado_Pago: 'PENDIENTE' });
  assert.equal(vepPend.label, 'Pendiente / No pagado');
  assert.equal(vepPend.esDebitoActivo, false);

  const debCbu = resolverEstadoVisualCuota({
    Estado_Pago: 'PENDIENTE',
    medioPagoMono: 'DEBITO_AUTOMATICO_CBU'
  });
  assert.equal(debCbu.esDebitoActivo, true);
  assert.match(debCbu.label, /Débito automático activo \(CBU\)/);

  const debRech = resolverEstadoVisualCuota({
    Estado_Pago: 'PENDIENTE',
    medioPagoMono: 'DEBITO_AUTOMATICO_TARJETA',
    debitoRechazadoMes: true
  });
  assert.equal(esDebitoRechazadoMes({ debitoRechazadoMes: true }), true);
  assert.equal(debRech.debitoRechazado, true);
  assert.equal(debRech.esDebitoActivo, false);
  assert.match(debRech.label, /Débito rechazado/);

  const debPagado = resolverEstadoVisualCuota({
    Estado_Pago: 'PAGADO',
    medioPagoMono: 'DEBITO_AUTOMATICO_CBU',
    debitoRechazadoMes: true
  });
  assert.equal(debPagado.pagado, true);
  assert.equal(debPagado.debitoRechazado, false);
});

test('contextoAsistenteApp y Asistente GR reflejan Débito Automático y rescate', () => {
  const ctxDebito = construirContextoAsistenteApp({
    cliente: {
      Cliente: 'Cliente Debito',
      Categoria_Actual: 'C',
      Importe_Cuota: 80520,
      Dia_Vencimiento: 20,
      Estado_Pago: 'PENDIENTE',
      medioPagoMono: 'DEBITO_AUTOMATICO_CBU',
      debitoRechazadoMes: false
    }
  });
  assert.equal(ctxDebito.cuotaMonotributo.medioPagoMono, 'DEBITO_AUTOMATICO_CBU');
  assert.equal(ctxDebito.cuotaMonotributo.esDebitoAutomatico, true);
  assert.equal(ctxDebito.cuotaMonotributo.debitoRechazadoMes, false);

  const r1 = responderConsultaAsistente('tengo debito automatico tengo que generar VEP?', {
    contextoApp: ctxDebito
  });
  assert.match(r1.texto, /Débito automático activo/i);
  assert.match(r1.texto, /No generes un VEP manual/i);

  const ctxRech = construirContextoAsistenteApp({
    cliente: {
      Cliente: 'Cliente Debito',
      Categoria_Actual: 'C',
      Importe_Cuota: 80520,
      Dia_Vencimiento: 20,
      Estado_Pago: 'PENDIENTE',
      medioPagoMono: 'DEBITO_AUTOMATICO_TARJETA',
      debitoRechazadoMes: true
    }
  });
  const r2 = responderConsultaAsistente('mi debito automatico fue rechazado que hago', {
    contextoApp: ctxRech
  });
  assert.match(r2.texto, /Débito rechazado/i);
  assert.match(r2.texto, /VEP de rescate/i);
});

test('Integración tramo completo Directorio Clientes (col Y vacía, col Z DEBITO_AUTOMATICO_CBU) -> normalizarRespuestaPortal -> snapshot -> MiMonotributoTab', () => {
  const prevWindow = globalThis.window;
  const store = new Map();
  globalThis.window = {
    localStorage: {
      get length() {
        return store.size;
      },
      key(i) {
        return Array.from(store.keys())[i] ?? null;
      },
      getItem(k) {
        return store.has(k) ? store.get(k) : null;
      },
      setItem(k, v) {
        store.set(k, String(v));
      },
      removeItem(k) {
        store.delete(k);
      }
    }
  };

  try {
    const cuit = '20900000015';
    // Snapshot viejo guardado previamente en modo VEP
    guardarSnapshotPortal(cuit, {
      ok: true,
      cliente: {
        Cliente: 'PRUEBA SISTEMA SALTA',
        CUIT: cuit,
        Categoria_Actual: 'C',
        Estado_Pago: 'PENDIENTE',
        medioPagoMono: 'VEP',
        debitoRechazadoMes: false
      }
    });
    assert.equal(leerSnapshotPortal(cuit).cliente.medioPagoMono, 'VEP');

    // Respuesta real de Bot 1 PROD para fila con col Y (Unidades_Explotacion) vacía y col Z (Medio_Pago_Mono) = DEBITO_AUTOMATICO_CBU
    const bot1Resp = {
      ok: true,
      medioPagoMono: 'DEBITO_AUTOMATICO_CBU',
      debitoRechazadoMes: false,
      cliente: {
        Cliente: 'PRUEBA SISTEMA SALTA',
        CUIT: cuit,
        Chat_ID: '4829',
        PIN: '4829',
        Categoria_Actual: 'C',
        Actividad: 'Servicios',
        Importe_Cuota: 80520.12,
        Dia_Vencimiento: 20,
        Estado_Pago: 'PENDIENTE',
        Unidades_Explotacion: null,
        Medio_Pago_Mono: 'DEBITO_AUTOMATICO_CBU',
        medioPagoMono: 'DEBITO_AUTOMATICO_CBU',
        Debito_Rechazado_Mes: false,
        debitoRechazadoMes: false,
        planPortal: 'PLUS',
        planInfo: { codigo: 'PLUS', nombre: 'Plan Plus', estadoCuenta: 'Activo' }
      },
      ventas: [],
      comprasGastos: [],
      alertasArca: []
    };

    const portalNorm = normalizarRespuestaPortal(bot1Resp, cuit, '4829');
    assert.ok(portalNorm);
    assert.equal(portalNorm.medioPagoMono, 'DEBITO_AUTOMATICO_CBU');
    assert.equal(portalNorm.debitoRechazadoMes, false);
    assert.equal(portalNorm.cliente.Medio_Pago_Mono, 'DEBITO_AUTOMATICO_CBU');
    assert.equal(portalNorm.cliente.medioPagoMono, 'DEBITO_AUTOMATICO_CBU');
    assert.equal(portalNorm.cliente.debitoRechazadoMes, false);
    assert.equal(portalNorm.cliente.unidadesExplotacion, null);

    // Simula el refresco / guardado de snapshot que pisa la caché anterior en VEP
    guardarSnapshotPortal(cuit, portalNorm);
    const snapActualizado = leerSnapshotPortal(cuit);
    assert.equal(snapActualizado.cliente.medioPagoMono, 'DEBITO_AUTOMATICO_CBU');
    assert.equal(snapActualizado.cliente.debitoRechazadoMes, false);

    // Verifica que MiMonotributoTab (via resolverEstadoVisualCuota) renderiza Débito automático activo (CBU)
    const estadoVisual = resolverEstadoVisualCuota(snapActualizado.cliente);
    assert.equal(estadoVisual.esDebitoActivo, true);
    assert.equal(estadoVisual.debitoRechazado, false);
    assert.equal(estadoVisual.label, 'Débito automático activo (CBU)');
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});

test('UX: Gastos del negocio visible manteniendo valor interno, banner unificado y tarjetas separadas en MiMonotributoTab', () => {
  assert.equal(obtenerEtiquetaVisibleClasificacion('Gasto operativo'), 'Gastos del negocio');
  assert.equal(obtenerEtiquetaVisibleClasificacion('Compra / Proveedor'), 'Compra de mercadería');
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Gasto operativo'), true);

  const cargarSrc = fs.readFileSync(path.resolve('src/components/CargarComprobanteTab.jsx'), 'utf8');
  assert.match(cargarSrc, /obtenerEtiquetaVisibleClasificacion/);
  assert.match(cargarSrc, /Luz, internet, alquiler, insumos/);
  assert.match(cargarSrc, /Lectura automática con IA y dictado por voz disponibles desde/);

  const gastosSrc = fs.readFileSync(path.resolve('src/components/GastosTab.jsx'), 'utf8');
  assert.match(gastosSrc, /Gastos del negocio/);

  const monoSrc = fs.readFileSync(path.resolve('src/components/MiMonotributoTab.jsx'), 'utf8');
  assert.match(monoSrc, /grid grid-cols-1 sm:grid-cols-2 gap-3/);
  assert.match(monoSrc, /Tope alquiler permitido/);
  assert.match(monoSrc, /whitespace-nowrap/);
  assert.match(monoSrc, /kWh\/año/);
});
