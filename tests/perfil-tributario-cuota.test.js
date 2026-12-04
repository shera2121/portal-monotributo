import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularCuotaPersonalizada,
  calcularEstadoMonotributo,
  esActividadForzarServiciosArca,
  esActividadVentaCosasMuebles,
  normalizarCliente
} from '../src/utils/fiscalCalculations.js';
import { ESCALA_MONOTRIBUTO, TOPE_CATEGORIA_K_VIGENTE } from '../src/data/escalasMonotributo.js';

const TABLA_MOCK_A2_R12 = ESCALA_MONOTRIBUTO.map((e) => ({
  categoria: e.cat,
  topeVigente: e.topeVigente,
  topeProyectado: e.tope,
  impuestoServicios: e.impuestoServicios,
  impuestoMuebles: e.impuestoMuebles,
  sipa: e.sipa,
  obraSocial: e.obraSocial,
  iibb: e.iibb
}));

const CAT_E = TABLA_MOCK_A2_R12.find((r) => r.categoria === 'E');
const SIPA_Q2 = TABLA_MOCK_A2_R12[0].sipa; // Q2 (Cat. A)

test('Reglas de cálculo de cuota para las 7 condiciones oficiales (Columna V + Columna W)', () => {
  // 1. General (Servicios + IIBB SI)
  const generalServ = calcularCuotaPersonalizada('E', {
    actividad: 'Servicios',
    condicionPrevisionalFiscal: 'General',
    aplicaIibbUnificado: 'SI',
    tablaCategoriasDesglose: TABLA_MOCK_A2_R12
  });
  assert.equal(generalServ.cuotaDesglose.impuesto, CAT_E.impuestoServicios);
  assert.equal(generalServ.cuotaDesglose.sipa, CAT_E.sipa);
  assert.equal(generalServ.cuotaDesglose.obraSocial, CAT_E.obraSocial);
  assert.equal(generalServ.cuotaDesglose.iibb, CAT_E.iibb);
  assert.equal(generalServ.exencionesActivas.length, 0);

  // 1b. General (Cosas Muebles + IIBB NO)
  const generalMueblesNoIibb = calcularCuotaPersonalizada('E', {
    actividad: 'Venta de cosas muebles',
    condicionPrevisionalFiscal: 'General',
    aplicaIibbUnificado: 'NO',
    tablaCategoriasDesglose: TABLA_MOCK_A2_R12
  });
  assert.equal(generalMueblesNoIibb.cuotaDesglose.impuesto, CAT_E.impuestoMuebles);
  assert.equal(generalMueblesNoIibb.cuotaDesglose.iibb, 0);

  // 2. Jubilado Ley 24.241 -> Impuesto + SIPA Cat A (Q2) + $0 Obra Social + IIBB (si SI)
  const jub24241 = calcularCuotaPersonalizada('E', {
    actividad: 'Servicios',
    condicionPrevisionalFiscal: 'Jubilado Ley 24.241',
    aplicaIibbUnificado: 'SI',
    tablaCategoriasDesglose: TABLA_MOCK_A2_R12
  });
  assert.equal(jub24241.cuotaDesglose.impuesto, CAT_E.impuestoServicios);
  assert.equal(jub24241.cuotaDesglose.sipa, SIPA_Q2);
  assert.equal(jub24241.cuotaDesglose.obraSocial, 0);
  assert.equal(jub24241.cuotaDesglose.iibb, CAT_E.iibb);

  // 3. Jubilado Ley Anterior / Relación de Dependencia / Profesional (Caja Provincial)
  for (const cond of [
    'Jubilado Ley Anterior',
    'Relación de Dependencia',
    'Profesional (Caja Provincial)'
  ]) {
    const res = calcularCuotaPersonalizada('E', {
      actividad: 'Servicios - Profesional',
      condicionPrevisionalFiscal: cond,
      aplicaIibbUnificado: 'NO',
      tablaCategoriasDesglose: TABLA_MOCK_A2_R12
    });
    assert.equal(res.cuotaDesglose.impuesto, CAT_E.impuestoServicios);
    assert.equal(res.cuotaDesglose.sipa, 0);
    assert.equal(res.cuotaDesglose.obraSocial, 0);
    assert.equal(res.cuotaDesglose.iibb, 0);
    assert.equal(res.cuotaDesglose.total, CAT_E.impuestoServicios);
  }

  // 4. Locación (Hasta 2 Inmuebles) -> $0 Impuesto + SIPA + Obra Social + IIBB
  const loc2 = calcularCuotaPersonalizada('E', {
    actividad: 'Servicios - Locación Inmuebles',
    condicionPrevisionalFiscal: 'Locación (Hasta 2 Inmuebles)',
    aplicaIibbUnificado: 'SI',
    tablaCategoriasDesglose: TABLA_MOCK_A2_R12
  });
  assert.equal(loc2.cuotaDesglose.impuesto, 0);
  assert.equal(loc2.cuotaDesglose.sipa, CAT_E.sipa);
  assert.equal(loc2.cuotaDesglose.obraSocial, CAT_E.obraSocial);
  assert.equal(loc2.cuotaDesglose.iibb, CAT_E.iibb);

  // 5. Locación (Hasta 2 Inm.) + Jubilado 24.241 -> $0 Impuesto + SIPA Cat A (Q2) + $0 OS + IIBB
  const loc2Jub = calcularCuotaPersonalizada('E', {
    actividad: 'Servicios - Locación Inmuebles',
    condicionPrevisionalFiscal: 'Locación (Hasta 2 Inm.) + Jubilado 24.241',
    aplicaIibbUnificado: 'NO',
    tablaCategoriasDesglose: TABLA_MOCK_A2_R12
  });
  assert.equal(loc2Jub.cuotaDesglose.impuesto, 0);
  assert.equal(loc2Jub.cuotaDesglose.sipa, SIPA_Q2);
  assert.equal(loc2Jub.cuotaDesglose.obraSocial, 0);
  assert.equal(loc2Jub.cuotaDesglose.iibb, 0);
  assert.equal(loc2Jub.cuotaDesglose.total, SIPA_Q2);

  // 6. Locación (Hasta 2 Inm.) + Exento Previsional + IIBB NO -> EXENTO ($0)
  const loc2Exento = calcularCuotaPersonalizada('E', {
    actividad: 'Servicios - Locación Inmuebles',
    condicionPrevisionalFiscal: 'Locación (Hasta 2 Inm.) + Exento Previsional',
    aplicaIibbUnificado: 'NO',
    tablaCategoriasDesglose: TABLA_MOCK_A2_R12
  });
  assert.equal(loc2Exento.cuotaDesglose.impuesto, 0);
  assert.equal(loc2Exento.cuotaDesglose.sipa, 0);
  assert.equal(loc2Exento.cuotaDesglose.obraSocial, 0);
  assert.equal(loc2Exento.cuotaDesglose.iibb, 0);
  assert.equal(loc2Exento.cuotaDesglose.total, 0);
  assert.equal(loc2Exento.esExentoTotal, true);

  // 7. Locación (3 Inmuebles) -> Impuesto Servicios + SIPA + Obra Social + IIBB
  const loc3 = calcularCuotaPersonalizada('E', {
    actividad: 'Servicios - Locación Inmuebles',
    condicionPrevisionalFiscal: 'Locación (3 Inmuebles)',
    aplicaIibbUnificado: 'SI',
    tablaCategoriasDesglose: TABLA_MOCK_A2_R12
  });
  assert.equal(loc3.cuotaDesglose.impuesto, CAT_E.impuestoServicios);
  assert.equal(loc3.cuotaDesglose.sipa, CAT_E.sipa);
  assert.equal(loc3.cuotaDesglose.obraSocial, CAT_E.obraSocial);
  assert.equal(loc3.cuotaDesglose.iibb, CAT_E.iibb);
});

test('Actividades que comienzan con Servicios usan 40% Art. 20 sin límite de precio unitario y fuerzan Concepto 2 ARCA', () => {
  for (const act of ['Servicios', 'Servicios - Profesional', 'Servicios - Locación Inmuebles']) {
    assert.equal(esActividadVentaCosasMuebles(act), false, `${act} no debe ser Venta de Cosas Muebles`);
    const cli = normalizarCliente({
      Cliente: 'Cliente Servicios',
      CUIT: '20123456786',
      Actividad: act,
      Categoria_Actual: 'C',
      condicionPrevisionalFiscal: 'Profesional (Caja Provincial)',
      aplicaIibbUnificado: 'NO'
    });
    const est = calcularEstadoMonotributo(cli, 0, 0);
    assert.equal(est.esVentaBienes, false);
    assert.equal(est.porcLimiteTexto, '40%');
    assert.equal(est.aplicaLimitePrecioUnitario, false);
    assert.equal(est.limiteComprasArt20CatK, Math.round(TOPE_CATEGORIA_K_VIGENTE * 0.4 * 100) / 100);
  }

  assert.equal(esActividadForzarServiciosArca('Servicios - Locación Inmuebles'), true);
  assert.equal(esActividadForzarServiciosArca('Servicios - Profesional'), true);
  assert.equal(esActividadForzarServiciosArca('Venta de cosas muebles'), false);
});

test('Normalización EXENTO ($0) y proyección personalizada de saltos de categoría en Simulador', () => {
  const cliExento = normalizarCliente({
    Cliente: 'Propietario Exento',
    CUIT: '27223344551',
    Actividad: 'Servicios - Locación Inmuebles',
    Categoria_Actual: 'A',
    Importe_Cuota: 0,
    condicionPrevisionalFiscal: 'Locación (Hasta 2 Inm.) + Exento Previsional',
    aplicaIibbUnificado: 'NO',
    Total_Ventas_Facturadas: 10000000
  });
  assert.equal(cliExento.Importe_Cuota, 0);
  assert.equal(cliExento.Estado_Pago, 'EXENTO ($0)');
  assert.equal(cliExento.esExentoCuota, true);

  // Simular salto a categoría F: sigue siendo $0 (no cuota llena de Cat F)
  const sim = calcularEstadoMonotributo(cliExento, 35000000, 0);
  assert.equal(sim.categoriaProyectadaVentas, 'F');
  assert.equal(sim.cuotaProyectada, 0);
  assert.equal(sim.proyeccionCategorias.length, 11);
  assert.equal(sim.proyeccionCategorias.every((p) => p.cuotaPersonalizada === 0), true);
});
