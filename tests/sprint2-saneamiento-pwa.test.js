import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calcularReglasCruzadasMixtas } from '../src/utils/unidadesExplotacion.js';
import { calcularFacturacionNetaVentas } from '../src/utils/flujoComercial.js';
import { calcularResumenFinancieroInicio } from '../src/utils/resumenFinancieroInicio.js';
import { perteneceAUnidad } from '../src/utils/cuadernoVentas.js';
import {
  findMinPlanForFeature,
  getMaxUnidadesPlan,
  isFeatureEnabled,
  resolvePlanConfig
} from '../src/utils/planFeatures.js';
import { aplicarEstadoCoreAPortalData } from '../src/utils/coreEstadoMerge.js';
import {
  normalizarConsentimientoBackend,
  normalizarVersionConsentimiento
} from '../src/utils/consentimiento.js';
import {
  registrarConsentimiento,
  revocarConsentimiento
} from '../src/services/api.js';
import { construirPortalDataDesdeBootstrapCore } from '../src/utils/coreOperativoClient.js';

const PWA_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Sprint 2 PWA (1): Radar Mixto y Facturación Neta excluyen RECHAZADA, PENDIENTE y Caja sin facturar', () => {
  const unidades = [
    { id: 'u-srv', tipo: 'SERVICIOS', nombreComercial: 'Estudio', puntoVentaArca: 1, esPrincipal: true },
    { id: 'u-com', tipo: 'COMERCIO', nombreComercial: 'Kiosco', puntoVentaArca: 2, esPrincipal: false }
  ];

  const ventas = [
    { id: 'v1', fecha: '2026-12-20', importe: 100000, tipoComprobante: 'Factura C', estado: 'Emitida', estadoCore: 'EMITIDA', unidadId: 'u-srv', tipoUnidad: 'SERVICIOS' },
    { id: 'v2', fecha: '2026-12-21', importe: 900000, tipoComprobante: 'Factura C', estado: 'Rechazada', estadoCore: 'RECHAZADA', unidadId: 'u-com', tipoUnidad: 'COMERCIO' },
    { id: 'v3', fecha: '2026-12-22', importe: 500000, tipoComprobante: 'Factura C', estado: 'Solicitada', estadoCore: 'PENDIENTE', unidadId: 'u-com', tipoUnidad: 'COMERCIO' }
  ];

  const movimientosCuaderno = [
    { id: 'c1', fecha: '2026-12-23', importe: 400000, unidadId: 'u-com', estadoFiscal: 'ANOTADO_CUADERNO' }
  ];

  const neta = calcularFacturacionNetaVentas(ventas);
  assert.equal(neta.neto, 100000);

  const radar = calcularReglasCruzadasMixtas({
    cliente: { Categoria_Actual: 'C', Actividad: 'Servicios' },
    unidades,
    ventas,
    movimientosCuaderno,
    ahora: new Date('2027-01-02T15:00:00Z')
  });

  // Solo debe sumar la factura EMITIDA ($100.000 de SERVICIOS), jamás la RECHAZADA, PENDIENTE ni Caja sin facturar
  assert.equal(radar.facturacion12mOficial, 100000);
  assert.equal(radar.ingresosComercio, 0);
  assert.equal(radar.ingresosServicios, 100000);
});

test('Sprint 2 PWA (2): InicioTab reconcilia efectivoOperativo con ventas directas en efectivo fuera de Caja', () => {
  const res = calcularResumenFinancieroInicio({
    cliente: { Categoria_Actual: 'C', Importe_Cuota: 66000 },
    hasComercio: true,
    now: new Date('2027-01-15T15:00:00Z'),
    ventas: [
      // Factura C directa en efectivo (NO cargada en cuaderno)
      {
        id: 'v-ef-1',
        fecha: '2027-01-10',
        importe: 50000,
        tipoComprobante: 'Factura C',
        estado: 'Emitida',
        estadoCore: 'EMITIDA',
        medioCobro: 'Contado',
        condicionVenta: 'Contado'
      },
      // Pedido rechazado (no debe sumar nada)
      {
        id: 'v-rej-1',
        fecha: '2027-01-11',
        importe: 99999,
        tipoComprobante: 'Factura C',
        estado: 'Rechazada',
        estadoCore: 'RECHAZADA',
        medioCobro: 'Contado'
      }
    ],
    movimientosCuaderno: [
      // Venta en efectivo anotada en Caja Rápida
      {
        id: 'c-ef-1',
        fecha: '2027-01-12',
        importe: 20000,
        medioCobro: 'Efectivo',
        estadoFiscal: 'ANOTADO_CUADERNO'
      }
    ],
    comprasGastos: []
  });

  // Total cobrado mes: 50.000 (factura directa) + 20.000 (caja sin facturar) = 70.000
  // Efectivo en caja debe incluir ambos (70.000) y excluir la rechazada
  assert.equal(res.totalCobradoMes, 70000);
  assert.equal(res.efectivoEnCaja, 70000);
});

test('Sprint 2 PWA (3): Cero referencias a 00001-00000001 ni bypass _Diseñada.pdf en generadores y modales', () => {
  const filesToCheck = [
    'src/components/ComprobantePreviewModal.jsx',
    'src/components/AnularFacturaModal.jsx',
    'src/components/FacturarTab.jsx',
    'src/utils/comprobanteTicket.js',
    'src/utils/pdfComprobante.js'
  ];

  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.join(PWA_ROOT, rel), 'utf8');
    assert.equal(
      content.includes('00001-00000001'),
      false,
      `${rel} no debe contener el literal 00001-00000001`
    );
    assert.equal(
      content.includes('_Diseñada.pdf'),
      false,
      `${rel} no debe generar archivos _Diseñada.pdf`
    );
  }
});

test('Sprint 2 PWA (4): perteneceAUnidad asigna unidadId vacío a la unidad esPrincipal y no a U-1 hardcodeado', () => {
  const movSinUnidad = { id: 'm1', unidadId: '' };
  assert.equal(perteneceAUnidad(movSinUnidad, 'uuid-real-principal', '', true), true);
  assert.equal(perteneceAUnidad(movSinUnidad, 'uuid-secundaria', '', false), false);
});

test('Sprint 2 PWA (5): Anti-destrabe F5 (_pendienteValidacionCore), unificación usoMes/usoActual y SIN_PLAN maxUnidades = 0', () => {
  const snapshotSimulado = {
    _pendienteValidacionCore: true,
    cliente: {
      CUIT: '20111111112',
      _pendienteValidacionCore: true,
      planInfo: {
        codigo: 'PLUS',
        _pendienteValidacionCore: true,
        config: {
          codigoPlan: 'PLUS',
          habilitaSemaforoTopes: true,
          habilitaLecturaIaGastos: true,
          _pendienteValidacionCore: true
        }
      }
    }
  };

  const planCfgPendiente = resolvePlanConfig({
    ...(snapshotSimulado.cliente.planInfo || {}),
    planInfo: snapshotSimulado.cliente.planInfo,
    cliente: snapshotSimulado.cliente
  });
  assert.equal(planCfgPendiente._pendienteValidacionCore, true);
  assert.equal(isFeatureEnabled(planCfgPendiente, 'habilitaSemaforoTopes'), false);
  assert.equal(isFeatureEnabled(planCfgPendiente, 'habilitaLecturaIaGastos'), false);

  // Al llegar respuesta viva de Core, se limpia _pendienteValidacionCore y se unifican usoMes y usoActual
  const hydrated = aplicarEstadoCoreAPortalData(snapshotSimulado, {
    ok: true,
    cliente: {
      cuit: '20111111112',
      razon_social: 'EDGAR BARRIONUEVO',
      categoria_monotributo: 'C',
      plan_codigo: 'PLUS',
      plan_nombre: 'Plan Plus',
      tarifa_vigente: 45000,
      dia_vto_honorarios: 10,
      prorroga_vto: null,
      medio_pago_cuota: 'VEP_MANUAL',
      debito_rechazado_mes: false,
      acceso_pwa_suspendido: false,
      max_unidades: 2,
      max_gastos_ocr: 60
    },
    modulos: {
      habilita_facturacion: true,
      habilita_semaforo: true,
      habilita_lectura_ia_gastos: true
    },
    modulos_pwa: {
      habilitaSemaforoTopes: true,
      habilitaLecturaIaGastos: true
    },
    honorarios: {
      periodo_actual: '01/2027',
      periodo_iso: '2027-01',
      estado: 'PAGADO',
      importe: 45000,
      periodos_impagos: [],
      mora_estado: 'AL_DIA',
      solo_lectura_mora: false,
      fecha_ar: '2027-01-02'
    },
    unidades: [],
    gastos_honorarios: [],
    uso_mes: {
      periodo_iso: '2027-01',
      gastos_ocr_activos: 17,
      facturas_emitidas_mes: 5
    }
  });

  assert.equal(hydrated._pendienteValidacionCore, false);
  assert.equal(hydrated.planInfo.usoMes.gastosMes, 17);
  assert.equal(hydrated.planInfo.usoActual.gastosMes, 17);
  assert.equal(isFeatureEnabled(hydrated.planConfig, 'habilitaSemaforoTopes'), true);

  // SIN_PLAN debe devolver 0 unidades permitidas (jamás clamped a 1)
  assert.equal(
    getMaxUnidadesPlan({ codigoPlan: 'SIN_PLAN', maxUnidadesExplotacion: 0 }),
    0
  );
});

test('Sprint 2 PWA (6): construirPortalDataDesdeBootstrapCore hidrata toda la sesión 100% desde Core (sin GAS)', () => {
  const portal = construirPortalDataDesdeBootstrapCore({
    ok: true,
    source: 'gr-estudio-core',
    fetched_at: '2027-01-02T15:00:00Z',
    estado: {
      ok: true,
      cliente: {
        cuit: '20111111112',
        razon_social: 'EDGAR BARRIONUEVO',
        categoria_monotributo: 'C',
        plan_codigo: 'PLUS',
        plan_nombre: 'Plan Plus',
        tarifa_vigente: 45000,
        dia_vto_honorarios: 10,
        prorroga_vto: null,
        medio_pago_cuota: 'VEP_MANUAL',
        debito_rechazado_mes: false,
        acceso_pwa_suspendido: false,
        max_unidades: 2,
        max_gastos_ocr: 60
      },
      modulos: {
        habilita_facturacion: true,
        habilita_semaforo: true,
        habilita_constancias: true,
        habilita_asistente_ia: true
      },
      modulos_pwa: {},
      honorarios: {
        periodo_actual: '01/2027',
        periodo_iso: '2027-01',
        estado: 'PAGADO',
        importe: 45000,
        periodos_impagos: [],
        mora_estado: 'AL_DIA',
        solo_lectura_mora: false,
        fecha_ar: '2027-01-02'
      },
      unidades: [],
      gastos_honorarios: [],
      uso_mes: { periodo_iso: '2027-01', gastos_ocr_activos: 9, facturas_emitidas_mes: 3 }
    },
    cliente_perfil: {
      cuit: '20111111112',
      razon_social: 'EDGAR BARRIONUEVO',
      categoria_monotributo: 'C',
      actividad_principal: 'Servicios',
      es_monotributo_unificado_salta: true
    },
    unidades: [
      {
        id: 'u-alq',
        tipo: 'ALQUILER',
        nombre: 'Depto Centro',
        punto_venta_arca: 3,
        es_principal: true,
        superficie_m2: 99,
        energia_kwh: 999,
        alquiler_anual: 999,
        locador_exclusivo_reli: true,
        activa: true
      }
    ],
    unidades_meta: { usadas: 1, max_unidades: 2, puede_agregar: true, plan_sugerido: null },
    pedidos: [],
    gastos: [],
    caja: [
      {
        id: 'caja-1',
        unidad_id: 'u-alq',
        fecha_hora: '2027-01-02T15:00:00Z',
        tipo: 'INGRESO_CAMBIO',
        descripcion: 'Cambio apertura',
        importe: 10000,
        medio_cobro: 'EFECTIVO',
        estado_facturacion: 'SIN_FACTURAR',
        anulado: false
      }
    ],
    consentimiento: {
      requerido: false,
      aceptado: true,
      estado: 'ACEPTADO',
      versionVigente: 'v2.1',
      versionAceptada: 'v2.1'
    },
    planes_comparativa: []
  });

  assert.ok(portal);
  assert.equal(portal.bootstrapCore, true);
  assert.equal(portal._pendienteValidacionCore, false);
  assert.equal(portal.cliente.CUIT, '20111111112');
  assert.equal(portal.consentimiento.aceptado, true);
  assert.equal(portal.unidadesCore[0].tipo, 'ALQUILER');
  assert.equal(portal.unidadesCore[0].superficieM2, 0);
  assert.equal(portal.unidadesCore[0].locadorExclusivoReli, true);
  assert.equal(portal.cajaCoreMovimientos[0].descripcion, 'Cambio apertura');
  assert.equal(portal.cajaCoreMovimientos[0].detalle, 'Cambio apertura');
  assert.equal(portal.planInfo.usoActual.gastosMes, 9);
});

test('Hotfix 2.1 PWA (7): registrarConsentimiento + bootstrap desbloquean gate con 2.1 y v2.1, persisten tras F5 y revocan limpio', async () => {
  assert.equal(normalizarVersionConsentimiento('2.1'), '2.1');
  assert.equal(normalizarVersionConsentimiento('v2.1'), '2.1');
  assert.equal(normalizarVersionConsentimiento('V2.1'), '2.1');

  const origFetch = globalThis.fetch;
  let lastConsentPostBody = null;
  let consentState = {
    requerido: true,
    aceptado: false,
    vigente: false,
    estado: 'PENDIENTE',
    version: null,
    versionVigente: '2.1',
    versionAceptada: null,
    fecha: null,
    fechaAceptacion: null,
    fechaRevocacion: null,
    pdfUrl: null
  };

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/api/portal/core/consentimiento')) {
      lastConsentPostBody = JSON.parse(String(init?.body || '{}'));
      const esRev = String(lastConsentPostBody.estado || '').toUpperCase() === 'REVOCADO';
      consentState = esRev
        ? {
            requerido: true,
            aceptado: false,
            vigente: false,
            estado: 'REVOCADO',
            version: null,
            versionVigente: '2.1',
            versionAceptada: null,
            fecha: '2027-01-02T14:40:00Z',
            fechaAceptacion: null,
            fechaRevocacion: '2027-01-02T14:40:00Z',
            pdfUrl: null
          }
        : {
            requerido: false,
            aceptado: true,
            vigente: true,
            estado: 'ACEPTADO',
            version: '2.1',
            versionVigente: '2.1',
            versionAceptada: '2.1',
            fecha: '2027-01-02T14:35:00Z',
            fechaAceptacion: '2027-01-02T14:35:00Z',
            fechaRevocacion: null,
            pdfUrl: null
          };
      return new Response(
        JSON.stringify({
          ok: true,
          vigente: consentState.vigente,
          estado: consentState.estado,
          version: consentState.version,
          fecha: consentState.fecha,
          consentimiento: consentState
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Fetch inesperado en test Hotfix 2.1: ${u}`);
  };

  try {
    const resAceptar = await registrarConsentimiento({
      cuit: '20111111112',
      pin: '1234',
      nombre: 'EDGAR BARRIONUEVO',
      canal: 'Portal PWA',
      userAgent: 'TestAgent',
      aceptoTerminos: true,
      aceptoPrivacidad: true,
      aceptoAutorizacion: true
    });

    assert.equal(resAceptar.ok, true);
    const normPost = normalizarConsentimientoBackend(resAceptar.consentimiento);
    assert.equal(normPost.requerido, false);
    assert.equal(normPost.aceptado, true);
    assert.equal(normPost.vigente, true);
    assert.equal(normPost.estado, 'ACEPTADO');
    assert.equal(normPost.versionAceptada, '2.1');

    // Simular F5 hidratando desde bootstrap Core con la respuesta guardada (incluso si viniera con 'v2.1')
    const portalTrasF5 = construirPortalDataDesdeBootstrapCore({
      ok: true,
      source: 'gr-estudio-core',
      fetched_at: '2027-01-02T14:36:00Z',
      estado: {
        ok: true,
        cliente: {
          cuit: '20111111112',
          razon_social: 'EDGAR BARRIONUEVO',
          categoria_monotributo: 'C',
          plan_codigo: 'PLUS',
          plan_nombre: 'Plan Plus',
          tarifa_vigente: 45000,
          dia_vto_honorarios: 10,
          prorroga_vto: null,
          medio_pago_cuota: 'VEP_MANUAL',
          debito_rechazado_mes: false,
          acceso_pwa_suspendido: false,
          max_unidades: 2,
          max_gastos_ocr: 60
        },
        modulos: { habilita_facturacion: true },
        modulos_pwa: {},
        honorarios: {
          periodo_actual: '01/2027',
          periodo_iso: '2027-01',
          estado: 'PAGADO',
          importe: 45000,
          periodos_impagos: [],
          mora_estado: 'AL_DIA',
          solo_lectura_mora: false,
          fecha_ar: '2027-01-02'
        },
        unidades: [],
        gastos_honorarios: [],
        uso_mes: { periodo_iso: '2027-01', gastos_ocr_activos: 0, facturas_emitidas_mes: 0 }
      },
      cliente_perfil: { cuit: '20111111112', razon_social: 'EDGAR BARRIONUEVO' },
      unidades: [],
      pedidos: [],
      gastos: [],
      caja: [],
      consentimiento: {
        ...consentState,
        versionVigente: 'v2.1',
        versionAceptada: 'v2.1'
      },
      planes_comparativa: []
    });

    assert.equal(portalTrasF5.consentimiento.requerido, false);
    assert.equal(portalTrasF5.consentimiento.aceptado, true);
    assert.equal(portalTrasF5.consentimiento.vigente, true);
    assert.equal(portalTrasF5.consentimiento.versionAceptada, '2.1');

    // Verificar flujo de revocación limpio
    const resRevocar = await revocarConsentimiento({
      cuit: '20111111112',
      pin: '1234',
      motivo: 'Test revocación'
    });
    assert.equal(resRevocar.ok, true);
    assert.equal(resRevocar.consentimiento.requerido, true);
    assert.equal(resRevocar.consentimiento.estado, 'REVOCADO');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Hotfix 2.2 PWA (8): Paridad 18+1 módulos desde /bootstrap -> planFeatures (MP activo en Esencial/Plus/Integral) y 0 CTA de downgrade', () => {
  const planesComparativa = [
    {
      codigoPlan: 'BASICO',
      nombreVisible: 'Plan Esencial',
      ordenVisual: 1,
      habilitaFacturacion: true,
      habilitaMercadoPago: true,
      habilitaDictadoVoz: true,
      habilitaDisenoFactura: true,
      habilitaPresupuestosPdf: true,
      habilitaCuadernoCaja: true,
      habilitaAgruparVentasDia: true,
      habilitaModoPc: true,
      habilitaGastosFijos: true,
      habilitaAsistenteGrIa: true,
      habilitaWhatsappContador: false,
      habilitaSemaforoTopes: false,
      habilitaSimuladorFacturacion: false,
      habilitaEvaluadorPrestamos: false,
      habilitaInformeMensual: false,
      habilitaConstanciasEstudio: false,
      habilitaSubidaExtractos: false,
      habilitaAlertasDfe: false,
      habilitaLecturaIaGastos: false,
      habilitaGestionIntegralDgr: false
    },
    {
      codigoPlan: 'PLUS',
      nombreVisible: 'Plan Plus',
      ordenVisual: 2,
      habilitaFacturacion: true,
      habilitaMercadoPago: true,
      habilitaDictadoVoz: true,
      habilitaDisenoFactura: true,
      habilitaPresupuestosPdf: true,
      habilitaCuadernoCaja: true,
      habilitaAgruparVentasDia: true,
      habilitaModoPc: true,
      habilitaGastosFijos: true,
      habilitaAsistenteGrIa: true,
      habilitaWhatsappContador: true,
      habilitaSemaforoTopes: true,
      habilitaSimuladorFacturacion: true,
      habilitaEvaluadorPrestamos: true,
      habilitaInformeMensual: true,
      habilitaConstanciasEstudio: true,
      habilitaSubidaExtractos: false,
      habilitaAlertasDfe: false,
      habilitaLecturaIaGastos: true,
      habilitaGestionIntegralDgr: false
    },
    {
      codigoPlan: 'ELITE',
      nombreVisible: 'Plan Integral',
      ordenVisual: 3,
      habilitaFacturacion: true,
      habilitaMercadoPago: true,
      habilitaDictadoVoz: true,
      habilitaDisenoFactura: true,
      habilitaPresupuestosPdf: true,
      habilitaCuadernoCaja: true,
      habilitaAgruparVentasDia: true,
      habilitaModoPc: true,
      habilitaGastosFijos: true,
      habilitaAsistenteGrIa: true,
      habilitaWhatsappContador: true,
      habilitaSemaforoTopes: true,
      habilitaSimuladorFacturacion: true,
      habilitaEvaluadorPrestamos: true,
      habilitaInformeMensual: true,
      habilitaConstanciasEstudio: true,
      habilitaSubidaExtractos: true,
      habilitaAlertasDfe: true,
      habilitaLecturaIaGastos: true,
      habilitaGestionIntegralDgr: true
    }
  ];

  const ALL_19_FLAGS = [
    'habilitaSemaforoTopes',
    'habilitaConstanciasEstudio',
    'habilitaAlertasDfe',
    'habilitaWhatsappContador',
    'habilitaGestionIntegralDgr',
    'habilitaSimuladorFacturacion',
    'habilitaCuadernoCaja',
    'habilitaAgruparVentasDia',
    'habilitaPresupuestosPdf',
    'habilitaDisenoFactura',
    'habilitaMercadoPago',
    'habilitaLecturaIaGastos',
    'habilitaEvaluadorPrestamos',
    'habilitaGastosFijos',
    'habilitaSubidaExtractos',
    'habilitaDictadoVoz',
    'habilitaAsistenteGrIa',
    'habilitaModoPc',
    'habilitaInformeMensual'
  ];

  const casos = [
    { coreCode: 'ESENCIAL', pwaCode: 'BASICO', maxOcr: 0, maxUnid: 1, expected: planesComparativa[0] },
    { coreCode: 'PLUS', pwaCode: 'PLUS', maxOcr: 60, maxUnid: 2, expected: planesComparativa[1] },
    { coreCode: 'INTEGRAL', pwaCode: 'ELITE', maxOcr: 9999, maxUnid: 3, expected: planesComparativa[2] }
  ];

  for (const c of casos) {
    const portal = construirPortalDataDesdeBootstrapCore({
      ok: true,
      source: 'gr-estudio-core',
      fetched_at: '2027-01-02T15:00:00Z',
      estado: {
        ok: true,
        cliente: {
          cuit: '20111111112',
          razon_social: 'EDGAR BARRIONUEVO',
          categoria_monotributo: 'C',
          plan_codigo: c.coreCode,
          plan_nombre: c.expected.nombreVisible,
          tarifa_vigente: 45000,
          dia_vto_honorarios: 10,
          prorroga_vto: null,
          medio_pago_cuota: 'VEP_MANUAL',
          debito_rechazado_mes: false,
          acceso_pwa_suspendido: false,
          max_unidades: c.maxUnid,
          max_gastos_ocr: c.maxOcr
        },
        modulos: {
          habilita_facturacion: true,
          habilita_mp_lectura: c.expected.habilitaMercadoPago,
          habilita_voz: c.expected.habilitaDictadoVoz,
          habilita_marca_ticket: c.expected.habilitaDisenoFactura,
          habilita_gastos_fijos: c.expected.habilitaGastosFijos,
          habilita_asistente_ia: c.expected.habilitaAsistenteGrIa,
          habilita_whatsapp_estudio: c.expected.habilitaWhatsappContador,
          habilita_semaforo: c.expected.habilitaSemaforoTopes,
          habilita_constancias: c.expected.habilitaConstanciasEstudio,
          habilita_extractos_banco: c.expected.habilitaSubidaExtractos,
          habilita_alertas_dfe: c.expected.habilitaAlertasDfe,
          habilita_lectura_ia_gastos: c.expected.habilitaLecturaIaGastos,
          habilita_gestion_integral_dgr: c.expected.habilitaGestionIntegralDgr
        },
        modulos_pwa: c.expected,
        honorarios: {
          periodo_actual: '01/2027',
          periodo_iso: '2027-01',
          estado: 'PAGADO',
          importe: 45000,
          periodos_impagos: [],
          mora_estado: 'AL_DIA',
          solo_lectura_mora: false,
          fecha_ar: '2027-01-02'
        },
        unidades: [],
        gastos_honorarios: [],
        uso_mes: { periodo_iso: '2027-01', gastos_ocr_activos: 0, facturas_emitidas_mes: 0 }
      },
      cliente_perfil: { cuit: '20111111112', razon_social: 'EDGAR BARRIONUEVO' },
      unidades: [],
      pedidos: [],
      gastos: [],
      caja: [],
      consentimiento: { requerido: false, aceptado: true, vigente: true, estado: 'ACEPTADO', version: '2.1', versionAceptada: '2.1' },
      planes_comparativa: planesComparativa
    });

    // Exactamente como invoca CajaRapidaPanel / VentasTab / InicioTab:
    const planCfg = resolvePlanConfig({
      ...(portal.planInfo || {}),
      planInfo: portal.planInfo,
      cliente: portal.cliente
    });

    for (const flag of ALL_19_FLAGS) {
      assert.equal(
        isFeatureEnabled(planCfg, flag),
        Boolean(c.expected[flag]),
        `Paridad fallida en ${c.coreCode} para ${flag}`
      );
    }
    assert.equal(isFeatureEnabled(planCfg, 'habilitaMercadoPago'), true);
  }

  // Blindaje anti-downgrade: cliente PLUS con override individual desactivando MP JAMÁS ve "Mejorar a Plan Esencial"
  const ctaPlusOverride = findMinPlanForFeature(planesComparativa, 'habilitaMercadoPago', {
    codigoPlan: 'PLUS'
  });
  assert.equal(ctaPlusOverride.esOverrideDesactivado, true);
  assert.equal(ctaPlusOverride.puedeMejorarPlan, false);
  assert.equal(/Plan Esencial/i.test(ctaPlusOverride.label), false);
  assert.equal(/Mejorar a Plan Esencial/i.test(ctaPlusOverride.ctaLabel), false);

  // Cliente ELITE con override tampoco ve CTA de downgrade
  const ctaEliteOverride = findMinPlanForFeature(planesComparativa, 'habilitaSubidaExtractos', {
    codigoPlan: 'ELITE'
  });
  assert.equal(ctaEliteOverride.esOverrideDesactivado, true);
  assert.equal(ctaEliteOverride.puedeMejorarPlan, false);

  // Cliente BASICO pidiendo un módulo de PLUS sí ve "Disponible desde Plan Plus" / "Mejorar a Plan Plus"
  const ctaUpgradeValido = findMinPlanForFeature(planesComparativa, 'habilitaSemaforoTopes', {
    codigoPlan: 'BASICO'
  });
  assert.equal(ctaUpgradeValido.esOverrideDesactivado, false);
  assert.equal(ctaUpgradeValido.puedeMejorarPlan, true);
  assert.equal(ctaUpgradeValido.label, 'Disponible desde Plan Plus');
  assert.equal(ctaUpgradeValido.ctaLabel, 'Mejorar a Plan Plus');
});
