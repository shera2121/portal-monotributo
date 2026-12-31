/**
 * Cálculo puro del Resumen Mensual de Gastos (Gastos -> Mis gastos).
 * - Excluye siempre comprobantes ANULADOS, DUPLICADOS o RECHAZADOS.
 * - Incluye gastos automáticos de Honorarios del Estudio (`origen: 'HONORARIO_AUTO'`
 *   o `imputacion: 'GASTO_NEGOCIO'` con estado activo) dentro de `GASTOS DEL NEGOCIO`
 *   sin alterar `esGastoComputableArt20IncK` ni consumir cupo OCR.
 */

import {
  normalizarTextoSinAcentos,
  parseMontoSeguro
} from './fiscalCalculations.js';
import {
  esBienDeUsoGasto,
  esGastoAnuladoODuplicado,
  esGastoComputableArt20IncK,
  esGastoPersonalArt20IncE
} from './ocrMapper.js';

export function esGastoHonorarioEstudioActivo(g = {}) {
  if (!g || typeof g !== 'object') return false;
  if (esGastoAnuladoODuplicado(g)) return false;
  const origenUp = String(g.origen || '').trim().toUpperCase();
  if (origenUp === 'HONORARIO_AUTO') return true;
  const nroUp = String(g.numeroComprobante || g.numero || '').trim().toUpperCase();
  if (nroUp.startsWith('HON-')) return true;
  const impUp = String(g.imputacion || '').trim().toUpperCase();
  const catNorm = normalizarTextoSinAcentos(g.categoriaGasto || g.categoria || g.clasificacion || '');
  return impUp === 'GASTO_NEGOCIO' && catNorm.includes('honorario');
}

export function calcularResumenMensualGastos(comprasGastos = [], periodoActual = '') {
  const delMes = (Array.isArray(comprasGastos) ? comprasGastos : []).filter((g) => {
    if (!g || typeof g !== 'object') return false;
    if (esGastoAnuladoODuplicado(g)) return false;
    const p = g.periodo || String(g.fecha || '').slice(0, 7);
    return !periodoActual || p === periodoActual;
  });

  let totalMercaderia = 0;
  let totalOperativos = 0;
  let totalPersonales = 0;
  let totalBienesDeUso = 0;

  delMes.forEach((g) => {
    const imp = parseMontoSeguro(g.importe ?? g.total, 0);
    if (!(imp > 0)) return;
    if (esGastoPersonalArt20IncE(g)) {
      totalPersonales += imp;
      return;
    }
    if (esBienDeUsoGasto(g)) {
      totalBienesDeUso += imp;
      return;
    }
    if (esGastoHonorarioEstudioActivo(g)) {
      totalOperativos += imp;
      return;
    }
    if (!esGastoComputableArt20IncK(g)) return;
    const txt = normalizarTextoSinAcentos(g.categoriaGasto || g.clasificacion || '');
    const esMercaderia =
      txt.includes('mercader') ||
      txt.includes('compra / proveedor') ||
      txt.includes('compra/proveedor');
    if (esMercaderia) totalMercaderia += imp;
    else totalOperativos += imp;
  });

  return {
    totalMercaderia: Math.round(totalMercaderia * 100) / 100,
    totalOperativos: Math.round(totalOperativos * 100) / 100,
    totalPersonales: Math.round(totalPersonales * 100) / 100,
    totalBienesDeUso: Math.round(totalBienesDeUso * 100) / 100,
    totalMes: Math.round((totalMercaderia + totalOperativos) * 100) / 100
  };
}
