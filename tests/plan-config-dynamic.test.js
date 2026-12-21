import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PLANES_COMPARATIVA,
  findMinPlanForFeature,
  getMaxUnidadesPlan,
  isFeatureEnabled,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../src/utils/planFeatures.js';
import { construirContextoAsistenteApp } from '../src/utils/contextoAsistenteApp.js';

test('habilitaSimuladorFacturacion y findMinPlanForFeature cambian dinámicamente desde planesComparativa sin hardcode', () => {
  const planesEditados = [
    {
      ...DEFAULT_PLANES_COMPARATIVA[0],
      codigoPlan: 'BASICO',
      nombreVisible: 'Plan Esencial',
      ordenVisual: 1,
      habilitaSimuladorFacturacion: true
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
      honorarioDescripcion: '$65.000/mes · Plan Básico',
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
  assert.equal(ctx.plan.canalesConsulta, 'Portal + WhatsApp estudio');
  assert.equal(ctx.planesComparativa.length, 3);
});
