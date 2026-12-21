import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { TOPE_CATEGORIA_K_VIGENTE } from '../src/data/escalasMonotributo.js';
import {
  CLASIFICACIONES_COMPROBANTE,
  esBienDeUsoGasto,
  esDentroUltimos12Meses,
  esGastoComputableArt20IncK,
  esGastoPersonalArt20IncE,
  normalizarRespuestaOcr
} from '../src/utils/ocrMapper.js';
import { calcularReglasCruzadasMixtas } from '../src/utils/unidadesExplotacion.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function leerSrc(...segmentos) {
  return fs.readFileSync(path.join(__dirname, '..', 'src', ...segmentos), 'utf8');
}

test('Servicios con $10M actividad + $50M personal computa solo $10M en 40% Cat. K y dispara alerta inc. e', () => {
  const fechaRef = new Date(2026, 11, 21); // 21/12/2026
  const cliente = {
    Cliente: 'Consultora Salta',
    CUIT: '20304050607',
    Actividad: 'Servicios',
    Categoria_Actual: 'D',
    Tope_Categoria_Actual: 33000000,
    Total_Ventas_Facturadas: 25000000,
    // Simular un total bruto viejo en Sheets para comprobar que NO contamina via Math.max
    Total_Compras_Gastos: 60000000
  };
  const unidades = [
    { id: 'U-1', nombreComercial: 'Servicios', tipo: 'SERVICIOS', puntoVentaArca: 1, esPrincipal: true }
  ];
  const ventas = [
    { id: 'V-1', tipoUnidad: 'SERVICIOS', unidadId: 'U-1', importe: 25000000, estado: 'Emitida' }
  ];
  const comprasGastos = [
    {
      id: 'G-ACT',
      fecha: '2026-10-15',
      clasificacion: 'Gasto operativo',
      categoriaGasto: 'Gastos operativos',
      importe: 10000000,
      estado: 'Registrado'
    },
    {
      id: 'G-PER',
      fecha: '2026-11-10',
      clasificacion: 'Gasto personal',
      categoriaGasto: 'Gasto personal',
      importe: 50000000,
      estado: 'Registrado'
    }
  ];

  const reglas = calcularReglasCruzadasMixtas({
    cliente,
    unidades,
    ventas,
    comprasGastos,
    fechaReferencia: fechaRef
  });

  // Art. 20 inc. k (40% de Cat. K): solo $10M, SIN exclusión
  assert.equal(reglas.art20.limiteArt20, Math.round(TOPE_CATEGORIA_K_VIGENTE * 0.4 * 100) / 100);
  assert.equal(reglas.art20.totalGastos, 10000000);
  assert.equal(reglas.art20.alertaExclusion, false);
  assert.equal(reglas.art20.alertaPreventiva, false);

  // Art. 20 inc. e: $50M personal > $25M ingresos declarados -> alerta preventiva
  assert.equal(reglas.art20IncE.totalGastosPersonales, 50000000);
  assert.equal(reglas.art20IncE.ingresosDeclarados, 25000000);
  assert.equal(reglas.art20IncE.excesoSobreIngresos, 25000000);
  assert.equal(reglas.art20IncE.alertaPreventiva, true);
});

test('Excluye >12 meses, Bien de uso, Resumen Bancario/MP, Pago VEP, Honorarios y duplicados del 40%/80%', () => {
  const fechaRef = new Date(2026, 11, 21); // 21/12/2026
  const lista = [
    { id: 'OK-ACT', fecha: '2026-06-01', clasificacion: 'Compra / Proveedor', importe: 4000000, estado: 'Registrado' },
    { id: 'OK-HIST', fecha: '2026-08-01', clasificacion: 'Factura C', importe: 1000000, estado: 'Registrado' }, // sin categoriaGasto
    { id: 'OLD-13M', fecha: '2025-11-01', clasificacion: 'Compra / Proveedor', importe: 9000000, estado: 'Registrado' },
    { id: 'BDU', fecha: '2026-11-01', clasificacion: 'Bien de uso', categoriaGasto: 'Bien de uso', importe: 8000000, estado: 'Registrado' },
    { id: 'MP', fecha: '2026-11-05', clasificacion: 'Resumen Bancario / Mercado Pago', importe: 7000000, estado: 'Registrado' },
    { id: 'VEP', fecha: '2026-11-10', clasificacion: 'Pago VEP / Monotributo', importe: 60000, estado: 'Registrado' },
    { id: 'HON', fecha: '2026-11-12', clasificacion: 'Pago Honorarios', importe: 50000, estado: 'Registrado' },
    { id: 'DUP', fecha: '2026-11-15', clasificacion: 'Gasto operativo', importe: 3000000, estado: 'Duplicado' },
    { id: 'ANUL', fecha: '2026-11-16', clasificacion: 'Gasto operativo', importe: 2000000, estado: 'Anulado' }
  ];

  assert.equal(esDentroUltimos12Meses('2025-11-01', fechaRef), false);
  assert.equal(esDentroUltimos12Meses('2026-06-01', fechaRef), true);
  assert.equal(esBienDeUsoGasto(lista[3]), true);
  assert.equal(esGastoComputableArt20IncK(lista[0], { verificar12Meses: true, fechaReferencia: fechaRef }), true);
  assert.equal(esGastoComputableArt20IncK(lista[1], { verificar12Meses: true, fechaReferencia: fechaRef }), true); // histórico sin Categoria_Gasto
  assert.equal(esGastoComputableArt20IncK(lista[2], { verificar12Meses: true, fechaReferencia: fechaRef }), false);
  assert.equal(esGastoComputableArt20IncK(lista[3], { verificar12Meses: true, fechaReferencia: fechaRef }), false);
  assert.equal(esGastoComputableArt20IncK(lista[4], { verificar12Meses: true, fechaReferencia: fechaRef }), false);
  assert.equal(esGastoComputableArt20IncK(lista[5], { verificar12Meses: true, fechaReferencia: fechaRef }), false);
  assert.equal(esGastoComputableArt20IncK(lista[6], { verificar12Meses: true, fechaReferencia: fechaRef }), false);
  assert.equal(esGastoComputableArt20IncK(lista[7], { verificar12Meses: true, fechaReferencia: fechaRef }), false);
  assert.equal(esGastoComputableArt20IncK(lista[8], { verificar12Meses: true, fechaReferencia: fechaRef }), false);

  const reglas = calcularReglasCruzadasMixtas({
    cliente: { CUIT: '20304050607', Actividad: 'Comercio', Categoria_Actual: 'D' },
    unidades: [{ id: 'U-1', nombreComercial: 'Local', tipo: 'COMERCIO', esPrincipal: true }],
    ventas: [],
    comprasGastos: lista,
    fechaReferencia: fechaRef
  });

  // Solo OK-ACT ($4M) + OK-HIST ($1M)
  assert.equal(reglas.art20.totalGastos, 5000000);
  assert.equal(reglas.art20IncE.totalGastosPersonales, 0);
  assert.equal(reglas.art20IncE.alertaPreventiva, false);
});

test('ocrMapper reconoce Gasto personal y Bien de uso desde respuesta OCR y UI expone selector y badges', () => {
  assert.equal(CLASIFICACIONES_COMPROBANTE.includes('Gasto personal'), true);
  assert.equal(CLASIFICACIONES_COMPROBANTE.includes('Bien de uso'), true);

  const normPer = normalizarRespuestaOcr({
    datos: {
      tipoComprobante: 'Factura C',
      categoria_gasto: 'Gasto personal',
      proveedor: 'OSDE Prepaga',
      importe: 185000
    }
  });
  assert.equal(normPer.clasificacion, 'Gasto personal');
  assert.equal(normPer.categoriaGasto, 'Gasto personal');
  assert.equal(esGastoPersonalArt20IncE(normPer), true);

  const cargarSrc = leerSrc('components', 'CargarComprobanteTab.jsx');
  assert.match(cargarSrc, /¿Este gasto es del negocio o personal\?/);
  assert.match(cargarSrc, /computa en tope 40%\/80%/);
  assert.match(cargarSrc, /no suma al 40%\/80%/);
  assert.match(cargarSrc, /Bien de uso \/ Inversión/);

  const historialSrc = leerSrc('components', 'HistorialTab.jsx');
  assert.match(historialSrc, /FILTROS_TIPO_GASTO/);
  assert.match(historialSrc, /Bien de uso/);

  const miMonoSrc = leerSrc('components', 'MiMonotributoTab.jsx');
  assert.match(miMonoSrc, /Solo gastos de tu actividad \(últimos 12 meses\)/);
  assert.match(miMonoSrc, /Gastos personales \(12 meses\)/);
  assert.match(miMonoSrc, /Art\. 20 inc\. e/);
});
