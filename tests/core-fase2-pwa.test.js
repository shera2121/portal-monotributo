import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarEstadoCoreAPortalData,
  fetchEstadoCoreCliente
} from '../src/utils/coreEstadoMerge.js';
import { calcularResumenMensualGastos } from '../src/utils/gastosResumen.js';
import { resolveMoraStatus, resolvePlanConfig } from '../src/utils/planFeatures.js';

test('fetchEstadoCoreCliente envía cache: no-store y headers X-Portal-Cuit + X-Portal-Pin sin query string de credenciales', async () => {
  let capturedUrl = '';
  let capturedInit = null;

  const mockFetch = async (url, init) => {
    capturedUrl = String(url);
    capturedInit = init;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        cliente: { cuit: '20111111112', plan_codigo: 'PLUS', plan_nombre: 'Plan Plus' },
        modulos: {},
        honorarios: { periodo_actual: '12/2026', estado: 'PAGADO', solo_lectura_mora: false },
        unidades: [],
        gastos_honorarios: [],
        uso_mes: { gastos_ocr_activos: 0 }
      })
    };
  };

  const res = await fetchEstadoCoreCliente({
    cuit: '20-11111111-2',
    pin: '4321',
    coreApiUrl: 'https://centro-contro-lgr.vercel.app',
    fetchImpl: mockFetch
  });

  assert.equal(res.ok, true);
  assert.equal(capturedUrl, 'https://centro-contro-lgr.vercel.app/api/portal/core/estado');
  assert.equal(capturedInit.cache, 'no-store');
  assert.equal(capturedInit.headers['X-Portal-Cuit'], '20111111112');
  assert.equal(capturedInit.headers['X-Portal-Pin'], '4321');
});

test('Fase 2 PWA: hidrata módulos desde Core, suma HON-122026 en Resumen GASTOS DEL NEGOCIO y lo quita al revertir + activa SOLO_LECTURA_DIA_20', () => {
  const basePortalData = {
    cliente: {
      CUIT: '20111111112',
      Cliente: 'edgar barrionuevo',
      plan: 'PLUS',
      estadoHonorarios: 'PAGADO'
    },
    comprasGastos: [
      {
        id: 'stale-hon-sheet',
        fecha: '2026-12-31',
        periodo: '2026-12',
        tipoComprobante: 'Honorarios Profesionales',
        numeroComprobante: 'HON-122026',
        proveedor: 'GR Estudio',
        importe: 45000,
        estado: 'Registrado'
      },
      {
        id: 'merc-1',
        fecha: '2026-12-15',
        periodo: '2026-12',
        tipoComprobante: 'Factura C',
        categoriaGasto: 'Compra / Proveedor',
        clasificacion: 'Compra / Proveedor',
        proveedor: 'Mayorista Norte',
        importe: 10000,
        estado: 'Registrado'
      }
    ]
  };

  // Escenario 1: PAGADO en GR Estudio Core con Plan ESENCIAL (Gastos Fijos + Asistente IA activos, sin WhatsApp estudio)
  const corePagado = {
    ok: true,
    cliente: {
      cuit: '20111111112',
      razon_social: 'edgar barrionuevo',
      categoria_monotributo: 'B',
      plan_codigo: 'ESENCIAL',
      plan_nombre: 'Plan Esencial',
      tarifa_vigente: 15000,
      dia_vto_honorarios: 10,
      prorroga_vto: null,
      medio_pago_cuota: 'VEP_MANUAL',
      debito_rechazado_mes: false,
      acceso_pwa_suspendido: false,
      max_unidades: 1,
      max_gastos_ocr: 0
    },
    modulos: {
      habilita_facturacion: true,
      habilita_mp_lectura: true,
      habilita_voz: true,
      habilita_marca_ticket: true,
      habilita_gastos_fijos: true,
      habilita_asistente_ia: true,
      habilita_whatsapp_estudio: false,
      habilita_semaforo: false,
      habilita_constancias: false,
      habilita_extractos_banco: false,
      habilita_alertas_dfe: false,
      habilita_lectura_ia_gastos: false,
      habilita_gestion_integral_dgr: false
    },
    honorarios: {
      periodo_actual: '12/2026',
      periodo_iso: '2026-12',
      estado: 'PAGADO',
      importe: 15000,
      periodos_impagos: [],
      mora_estado: 'AL_DIA',
      solo_lectura_mora: false,
      fecha_ar: '2026-12-31'
    },
    unidades: [{ id: 'u1', tipo: 'SERVICIOS', nombre: 'Servicios', es_principal: true, activa: true }],
    gastos_honorarios: [
      {
        id: 'hon-1',
        origen: 'HONORARIO_AUTO',
        fecha: '2026-12-31',
        periodo: '2026-12',
        numero_comprobante: 'HON-122026',
        proveedor: 'GR Estudio Contable',
        categoria: 'Honorarios Profesionales',
        imputacion: 'GASTO_NEGOCIO',
        importe: 45000,
        consume_cuota_ocr: false,
        estado: 'ACTIVO',
        pdf_url: null
      }
    ],
    uso_mes: { periodo_iso: '2026-12', gastos_ocr_activos: 0, facturas_emitidas_mes: 2 }
  };

  const mergedPagado = aplicarEstadoCoreAPortalData(basePortalData, corePagado);
  const planCfg = resolvePlanConfig(mergedPagado);
  assert.equal(planCfg.codigoPlan, 'BASICO');
  assert.equal(planCfg.habilitaGastosFijos, true);
  assert.equal(planCfg.habilitaAsistenteGrIa, true);
  assert.equal(planCfg.habilitaWhatsappContador, false);
  assert.equal(planCfg.habilitaSemaforoTopes, false);
  assert.equal(mergedPagado.planInfo.usoMes.gastosMes, 0);

  // HON-122026 aparece 1 sola vez (deduplicado) y SUMA $45.000 en GASTOS DEL NEGOCIO
  const honItems = mergedPagado.comprasGastos.filter((g) => g.numeroComprobante === 'HON-122026');
  assert.equal(honItems.length, 1);
  assert.equal(honItems[0].consumeCuotaOcr, false);

  const resumenPagado = calcularResumenMensualGastos(mergedPagado.comprasGastos, '2026-12');
  assert.equal(resumenPagado.totalOperativos, 45000);
  assert.equal(resumenPagado.totalMercaderia, 10000);
  assert.equal(resumenPagado.totalMes, 55000);

  const moraPagado = resolveMoraStatus(mergedPagado, { now: new Date('2026-12-31T15:00:00.000Z') });
  assert.equal(moraPagado.soloLecturaMora, false);
  assert.equal(moraPagado.estado, 'AL_DIA');

  // Escenario 2: REVERTIDO en GR Estudio Core (HON-122026 ANULADO -> ya no viene en gastos_honorarios, mora SOLO_LECTURA_DIA_20)
  const coreRevertido = {
    ...corePagado,
    honorarios: {
      periodo_actual: '12/2026',
      periodo_iso: '2026-12',
      estado: 'VENCIDO',
      importe: 45000,
      periodos_impagos: ['12/2026'],
      mora_estado: 'SOLO_LECTURA_DIA_20',
      solo_lectura_mora: true,
      fecha_ar: '2026-12-31'
    },
    gastos_honorarios: []
  };

  const mergedRev = aplicarEstadoCoreAPortalData(basePortalData, coreRevertido);
  // Desapareció inmediatamente HON-122026 (incluso el residual de Sheets!)
  assert.equal(
    mergedRev.comprasGastos.filter((g) => g.numeroComprobante === 'HON-122026').length,
    0
  );
  const resumenRev = calcularResumenMensualGastos(mergedRev.comprasGastos, '2026-12');
  assert.equal(resumenRev.totalOperativos, 0);
  assert.equal(resumenRev.totalMercaderia, 10000);
  assert.equal(resumenRev.totalMes, 10000);

  const moraRev = resolveMoraStatus(mergedRev, { now: new Date('2026-12-31T15:00:00.000Z') });
  assert.equal(moraRev.soloLecturaMora, true);
  assert.equal(moraRev.estado, 'SOLO_LECTURA_DIA_20');
  assert.deepEqual(mergedRev.cliente.honorariosPeriodosImpagos, ['12/2026']);

  // Escenario 3: Prórroga vigente (2027-01-10) evita bloqueo SOLO_LECTURA_DIA_20
  const coreProrroga = {
    ...coreRevertido,
    cliente: { ...coreRevertido.cliente, prorroga_vto: '2027-01-10' },
    honorarios: {
      ...coreRevertido.honorarios,
      mora_estado: 'AL_DIA',
      solo_lectura_mora: false
    }
  };
  const mergedProrroga = aplicarEstadoCoreAPortalData(basePortalData, coreProrroga);
  const moraProrroga = resolveMoraStatus(mergedProrroga, { now: new Date('2026-12-31T15:00:00.000Z') });
  assert.equal(moraProrroga.soloLecturaMora, false);
  assert.equal(moraProrroga.estado, 'AL_DIA');
});
