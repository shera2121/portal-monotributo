import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PLANES_COMPARATIVA,
  findMinPlanForFeature,
  formatARSPlan,
  getMaxUnidadesPlan,
  isFeatureEnabled,
  normalizePlanCode,
  normalizeQuotaLimit,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../src/utils/planFeatures.js';
import { normalizarCodigoPlanStrict, normalizarPlanInfo } from '../src/utils/fiscalCalculations.js';
import { construirContextoAsistenteApp } from '../src/utils/contextoAsistenteApp.js';

test('habilitaSimuladorFacturacion y findMinPlanForFeature cambian dinámicamente desde planesComparativa sin hardcode', () => {
  const planesEditados = [
    {
      ...DEFAULT_PLANES_COMPARATIVA[0],
      codigoPlan: 'BASICO',
      nombreVisible: 'Plan Esencial',
      ordenVisual: 1,
      habilitaSimuladorFacturacion: true,
      habilitaPresupuestosPdf: false
    },
    {
      ...DEFAULT_PLANES_COMPARATIVA[1],
      codigoPlan: 'PLUS',
      nombreVisible: 'Plan Pro',
      ordenVisual: 2,
      habilitaSimuladorFacturacion: true,
      habilitaPresupuestosPdf: false,
      habilitaDisenoFactura: false
    },
    {
      ...DEFAULT_PLANES_COMPARATIVA[2],
      codigoPlan: 'ELITE',
      nombreVisible: 'Plan Full',
      ordenVisual: 3,
      habilitaPresupuestosPdf: true
    }
  ];

  // Si admin habilita el Simulador en BASICO, inmediatamente se desbloquea
  const clienteSimOn = {
    planConfig: planesEditados[0],
    planesComparativa: planesEditados
  };
  assert.equal(isFeatureEnabled(clienteSimOn, 'habilitaSimuladorFacturacion'), true);
  assert.equal(
    findMinPlanForFeature(resolvePlanesComparativa(clienteSimOn), 'habilitaSimuladorFacturacion').label,
    'Disponible desde Plan Esencial'
  );

  // Si Presupuestos PDF solo está activo en ELITE, calcula dinámicamente "Disponible desde Plan Full"
  assert.equal(isFeatureEnabled(clienteSimOn, 'habilitaPresupuestosPdf'), false);
  assert.equal(
    findMinPlanForFeature(resolvePlanesComparativa(clienteSimOn), 'habilitaPresupuestosPdf').label,
    'Disponible desde Plan Full'
  );
});

test('resolvePlanConfig expone prioridadConsulta, canalesConsulta, honorarioDescripcion y maxUnidadesExplotacion', () => {
  const cfg = resolvePlanConfig({
    planPortal: 'PLUS',
    honorarioOrigen: 'PLAN_MONO',
    honorarioDescripcion: '$98.000/mes · Plan Plus',
    planConfig: {
      codigoPlan: 'PLUS',
      nombreVisible: 'Plan Plus',
      honorarioMensualArs: 98000,
      maxUnidadesExplotacion: 2,
      prioridadConsulta: 'PRIORITARIA',
      etiquetaPrioridad: 'Prioritaria (24h)',
      slaHorasHabiles: 24,
      canalesConsulta: 'Portal + WhatsApp prioritario',
      habilitaSimuladorFacturacion: true
    }
  });

  assert.equal(cfg.codigoPlan, 'PLUS');
  assert.equal(cfg.honorarioMensualArs, 98000);
  assert.equal(cfg.honorarioDescripcion, '$98.000/mes · Plan Plus');
  assert.equal(cfg.prioridadConsulta, 'PRIORITARIA');
  assert.equal(cfg.etiquetaPrioridad, 'Prioritaria (24h)');
  assert.equal(cfg.canalesConsulta, 'Portal + WhatsApp prioritario');
  assert.equal(getMaxUnidadesPlan(cfg), 2);
});

test('construirContextoAsistenteApp incluye datos vivos del plan, unidades y planesComparativa', () => {
  const ctx = construirContextoAsistenteApp({
    cliente: {
      CUIT: '20900000015',
      Cliente: 'PRUEBA SISTEMA SALTA',
      Categoria_Actual: 'C',
      honorarioOrigen: 'PLAN_MONO',
      honorarioDescripcion: '$15.000/mes (1 al 5) · $18.000 lista · Plan Esencial',
      planConfig: DEFAULT_PLANES_COMPARATIVA[0],
      planesComparativa: DEFAULT_PLANES_COMPARATIVA
    },
    unidades: [{ id: 'U-1', tipo: 'COMERCIO' }, { id: 'U-2', tipo: 'SERVICIOS' }],
    activeTab: 'monotributo',
    subTab: 'cuota'
  });

  assert.equal(ctx.plan.codigo, 'BASICO');
  assert.equal(ctx.plan.maxUnidadesExplotacion, 1);
  assert.equal(ctx.plan.unidadesActuales, 2);
  assert.equal(ctx.plan.prioridadConsulta, 'ESTANDAR');
  assert.equal(ctx.plan.canalesConsulta, '');
  assert.equal(ctx.planesComparativa.length, 3);
});

test('normalizeQuotaLimit normaliza -1/negativos/vacíos a null y preserva 0 explícito', () => {
  assert.equal(normalizeQuotaLimit(null), null);
  assert.equal(normalizeQuotaLimit(undefined), null);
  assert.equal(normalizeQuotaLimit(''), null);
  assert.equal(normalizeQuotaLimit(-1), null);
  assert.equal(normalizeQuotaLimit(-99), null);
  assert.equal(normalizeQuotaLimit('-1'), null);
  assert.equal(normalizeQuotaLimit('Ilimitado'), null);
  assert.equal(normalizeQuotaLimit(0), 0);
  assert.equal(normalizeQuotaLimit('0'), 0);
  assert.equal(normalizeQuotaLimit(30), 30);
  assert.equal(normalizeQuotaLimit('30'), 30);

  const cfgBackend = resolvePlanConfig({
    planConfig: {
      codigoPlan: 'PLUS',
      maxFacturasMes: -1,
      maxGastosMes: 60,
      maxExtractosMes: -1,
      habilitaMercadoPago: true
    }
  });
  assert.equal(cfgBackend.maxFacturasMes, null);
  assert.equal(cfgBackend.maxGastosMes, 60);
  assert.equal(cfgBackend.maxExtractosMes, null);

  const cfgEsencial = resolvePlanConfig({
    planConfig: {
      codigoPlan: 'BASICO',
      maxFacturasMes: 30,
      maxGastosMes: 0,
      maxExtractosMes: 0,
      habilitaMercadoPago: false
    }
  });
  assert.equal(cfgEsencial.maxFacturasMes, 30);
  assert.equal(cfgEsencial.maxGastosMes, 0);
  assert.equal(cfgEsencial.maxExtractosMes, 0);
  assert.equal(cfgEsencial.habilitaMercadoPago, false);

  const infoNeg = normalizarPlanInfo({
    codigo: 'PLUS',
    limites: { maxFacturasMes: -1, maxGastosMes: 0, maxExtractosMes: -1 }
  });
  assert.equal(infoNeg.limites.maxFacturasMes, null);
  assert.equal(infoNeg.limites.maxGastosMes, 0);
  assert.equal(infoNeg.limites.maxExtractosMes, null);

  const ctxEsencial = construirContextoAsistenteApp({
    cliente: { CUIT: '20900000015', Cliente: 'DEMO', planConfig: cfgEsencial }
  });
  assert.equal(ctxEsencial.plan.maxGastosMes, 0);
  assert.equal(ctxEsencial.plan.cupoGastosTexto, 'No incluido (0/mes)');

  const comparativaNeg = resolvePlanesComparativa({
    planesComparativa: [
      { codigoPlan: 'BASICO', maxFacturasMes: 30, maxGastosMes: 0, maxExtractosMes: 0 },
      { codigoPlan: 'PLUS', maxFacturasMes: -1, maxGastosMes: 60, maxExtractosMes: 4 },
      { codigoPlan: 'ELITE', honorarioMensualArs: 0, maxFacturasMes: -1, maxGastosMes: -1, maxExtractosMes: -1 }
    ]
  });
  assert.equal(comparativaNeg[0].maxGastosMes, 0);
  assert.equal(comparativaNeg[1].maxFacturasMes, null);
  assert.equal(comparativaNeg[2].honorarioMensualArs, 0);
  assert.equal(formatARSPlan(comparativaNeg[2].honorarioMensualArs), 'Consultar honorarios');
});

test('Matriz oficial Lote 2: Plan Esencial habilita MP/voz/diseño y bloquea IA/Asistente/Semáforo; Plus tiene 60 OCR; Integral todo incluido', () => {
  const esencial = DEFAULT_PLANES_COMPARATIVA.find((p) => p.codigoPlan === 'BASICO');
  const plus = DEFAULT_PLANES_COMPARATIVA.find((p) => p.codigoPlan === 'PLUS');
  const integral = DEFAULT_PLANES_COMPARATIVA.find((p) => p.codigoPlan === 'ELITE');

  assert.equal(esencial.nombreVisible, 'Plan Esencial');
  assert.equal(esencial.habilitaMercadoPago, true);
  assert.equal(esencial.habilitaDictadoVoz, true);
  assert.equal(esencial.habilitaDisenoFactura, true);
  assert.equal(esencial.habilitaLecturaIaGastos, false);
  assert.equal(esencial.habilitaGastosFijos, true);
  assert.equal(esencial.habilitaAsistenteGrIa, true);
  assert.equal(esencial.habilitaSemaforoTopes, false);
  assert.equal(esencial.habilitaWhatsappContador, false);
  assert.equal(esencial.maxFacturasMes, null);
  assert.equal(esencial.maxGastosMes, 0);
  assert.equal(esencial.maxExtractosMes, 0);
  assert.equal(esencial.habilitaPresupuestosPdf, true);

  assert.equal(plus.nombreVisible, 'Plan Plus');
  assert.equal(plus.habilitaMercadoPago, true);
  assert.equal(plus.habilitaLecturaIaGastos, true);
  assert.equal(plus.habilitaSemaforoTopes, true);
  assert.equal(plus.habilitaSubidaExtractos, false);
  assert.equal(plus.habilitaAlertasDfe, false);
  assert.equal(plus.habilitaGestionIntegralDgr, false);
  assert.equal(plus.maxFacturasMes, null);
  assert.equal(plus.maxGastosMes, 60);
  assert.equal(plus.maxExtractosMes, 0);

  assert.equal(integral.nombreVisible, 'Plan Integral');
  assert.equal(integral.honorarioMensualArs, 0);
  assert.equal(integral.habilitaMercadoPago, true);
  assert.equal(integral.habilitaSubidaExtractos, true);
  assert.equal(integral.habilitaAlertasDfe, true);
  assert.equal(integral.habilitaGestionIntegralDgr, true);

  // Override explícito false en Mercado Pago respeta el bloqueo salvo Demo
  const esencialSinMp = { ...esencial, habilitaMercadoPago: false };
  assert.equal(isFeatureEnabled(esencialSinMp, 'habilitaMercadoPago'), false);
  assert.equal(isFeatureEnabled(esencialSinMp, 'habilitaMercadoPago', { esSesionDemo: true }), true);
  assert.equal(isFeatureEnabled(plus, 'habilitaMercadoPago'), true);
  assert.equal(isFeatureEnabled(integral, 'habilitaMercadoPago'), true);

  const minExtractos = findMinPlanForFeature(DEFAULT_PLANES_COMPARATIVA, 'habilitaSubidaExtractos');
  assert.equal(minExtractos.codigo, 'ELITE');
  assert.equal(minExtractos.nombreVisible, 'Plan Integral');
  assert.equal(minExtractos.label, 'Disponible desde Plan Integral');

  const cajaSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/CajaRapidaPanel.jsx'),
    'utf8'
  );
  assert.match(cajaSrc, /permiteMercadoPago\s*=\s*isFeatureEnabled\(planCfg,\s*'habilitaMercadoPago'/);
  assert.match(cajaSrc, /permiteMercadoPago\s*\?/);

  const upgradeSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/UpgradePlanModal.jsx'),
    'utf8'
  );
  assert.match(upgradeSrc, /normalizeQuotaLimit/);
  assert.match(upgradeSrc, /Sin gastos OCR/);
  assert.match(upgradeSrc, /Sin extractos Banco\/MP/);
});

test('alias de planes en normalizePlanCode y normalizarCodigoPlanStrict', () => {
  const casosBasico = ['BASICO', 'PLAN_BASICO', 'ESENCIAL', 'PLAN_ESENCIAL', 'SOLO_APP', 'Solo App', 'Plan Básico'];
  const casosPlus = ['PLUS', 'PLAN_PLUS', 'APP_FULL', 'App Full + Consultas'];
  const casosElite = ['ELITE', 'PLAN_ELITE', 'INTEGRAL', 'PLAN_INTEGRAL', 'Plan Integral Estudio', 'Plan Integral'];

  for (const c of casosBasico) {
    assert.equal(normalizePlanCode(c), 'BASICO', `normalizePlanCode(${c})`);
    assert.equal(normalizarCodigoPlanStrict(c), 'BASICO', `normalizarCodigoPlanStrict(${c})`);
  }
  for (const c of casosPlus) {
    assert.equal(normalizePlanCode(c), 'PLUS', `normalizePlanCode(${c})`);
    assert.equal(normalizarCodigoPlanStrict(c), 'PLUS', `normalizarCodigoPlanStrict(${c})`);
  }
  for (const c of casosElite) {
    assert.equal(normalizePlanCode(c), 'ELITE', `normalizePlanCode(${c})`);
    assert.equal(normalizarCodigoPlanStrict(c), 'ELITE', `normalizarCodigoPlanStrict(${c})`);
  }
  assert.equal(normalizePlanCode('SIN_PLAN', 'SIN_PLAN'), 'SIN_PLAN');
  assert.equal(normalizarCodigoPlanStrict('SIN_PLAN'), 'SIN_PLAN');
  assert.equal(normalizePlanCode('PERSONALIZADO', 'PERSONALIZADO'), 'PERSONALIZADO');
  assert.equal(normalizarCodigoPlanStrict('PERSONALIZADO'), 'PERSONALIZADO');
});
