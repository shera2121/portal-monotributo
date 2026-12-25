import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calcularEstadoMonotributo,
  formatearImporteInputAR,
  normalizarCliente,
  parseImporteInputAR
} from '../src/utils/fiscalCalculations.js';
import { construirPayloadConsentimientoUnificado } from '../src/utils/consentimiento.js';
import { obtenerClasificacionGastoPorUnidad } from '../src/utils/ocrMapper.js';

const ROOT_SRC = path.resolve(process.cwd(), 'src', 'components');
const leerComp = (nombre) => fs.readFileSync(path.join(ROOT_SRC, nombre), 'utf8');

test('Cuota / VEP: con IIBB SI el Importe_Cuota siempre coincide con la suma del desglose (incluyendo IIBB)', () => {
  const clienteSinIibbEnTotal = normalizarCliente({
    Cliente: 'Cliente Salta',
    CUIT: '20304050607',
    Categoria_Actual: 'C',
    Actividad: 'Servicios',
    aplicaIibbUnificado: 'SI',
    Importe_Cuota: 66020.12,
    cuotaDesglose: {
      impuesto: 13200.12,
      sipa: 22820,
      obraSocial: 30000,
      iibb: 14500,
      total: 80520.12
    }
  });

  assert.equal(clienteSinIibbEnTotal.aplicaIibbUnificado, 'SI');
  assert.equal(clienteSinIibbEnTotal.cuotaDesglose.total, 80520.12);
  assert.equal(clienteSinIibbEnTotal.Importe_Cuota, 80520.12);

  const estado = calcularEstadoMonotributo(clienteSinIibbEnTotal);
  assert.equal(estado.cuotaActual, 80520.12);
  assert.equal(estado.cuotaActualDesglose.total, 80520.12);
});

test('Cuota / VEP: con IIBB NO excluye IIBB y mantiene consistencia entre total y desglose', () => {
  const clienteNoIibb = normalizarCliente({
    Cliente: 'Cliente Exento IIBB',
    CUIT: '20304050608',
    Categoria_Actual: 'C',
    Actividad: 'Servicios',
    aplicaIibbUnificado: 'NO',
    Importe_Cuota: 80520.12,
    cuotaDesglose: {
      impuesto: 13200.12,
      sipa: 22820,
      obraSocial: 30000,
      iibb: 14500,
      total: 80520.12
    }
  });

  assert.equal(clienteNoIibb.aplicaIibbUnificado, 'NO');
  assert.equal(clienteNoIibb.cuotaDesglose.iibb, 0);
  assert.equal(clienteNoIibb.cuotaDesglose.total, 66020.12);
  assert.equal(clienteNoIibb.Importe_Cuota, 66020.12);
});

test('Clasificación por defecto en Gastos según unidad activa (SERVICIOS vs COMERCIO)', () => {
  assert.equal(
    obtenerClasificacionGastoPorUnidad({ id: 'U-1', tipo: 'SERVICIOS', nombreComercial: 'Taller' }),
    'Gasto operativo'
  );
  assert.equal(
    obtenerClasificacionGastoPorUnidad({ id: 'U-2', tipo: 'COMERCIO', nombreComercial: 'Local' }),
    'Compra / Proveedor'
  );
  assert.equal(
    obtenerClasificacionGastoPorUnidad(null, { esVentaBienes: false }),
    'Gasto operativo'
  );
  assert.equal(
    obtenerClasificacionGastoPorUnidad(null, { esVentaBienes: true }),
    'Compra / Proveedor'
  );
});

test('Consentimiento unificado envía los 3 flags de aceptación en true y versión 2.1', () => {
  const rechazo = construirPayloadConsentimientoUnificado({
    aceptoTodo: false,
    cliente: { Cliente: 'Juan Perez', CUIT: '20-12345678-9' }
  });
  assert.equal(rechazo.ok, false);

  const ok = construirPayloadConsentimientoUnificado({
    aceptoTodo: true,
    cliente: { Cliente: 'Juan Perez', CUIT: '20-12345678-9' },
    canal: 'App Android',
    userAgent: 'Chrome/130'
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.payload.aceptoTerminos, true);
  assert.equal(ok.payload.aceptoPrivacidad, true);
  assert.equal(ok.payload.aceptoAutorizacion, true);
  assert.equal(ok.payload.confirmado, true);
  assert.equal(ok.payload.versionTerminos, '2.1');
  assert.equal(ok.payload.versionPrivacidad, '2.1');
});

test('Formateo y parseo de miles en vivo para importes argentinos', () => {
  assert.equal(formatearImporteInputAR('450000'), '450.000');
  assert.equal(formatearImporteInputAR('1250000,5'), '1.250.000,5');
  assert.equal(formatearImporteInputAR(450000), '450.000');
  assert.equal(parseImporteInputAR('450.000'), 450000);
  assert.equal(parseImporteInputAR('1.250.000,50'), 1250000.5);
});

test('Estructura UX: 3 sub-pestañas en MiMonotributoTab, 2 en GastosTab, sin RefreshCw internos y RG 5866 condicional en FacturarTab', () => {
  const miMonoSrc = leerComp('MiMonotributoTab.jsx');
  assert.match(miMonoSrc, /id:\s*'cuota',\s*label:\s*'Cuota \/ VEP'/);
  assert.match(miMonoSrc, /id:\s*'cuanto',\s*label:\s*'Mis Topes'/);
  assert.match(miMonoSrc, /id:\s*'actividad',\s*label:\s*'Mi Actividad'/);
  assert.doesNotMatch(miMonoSrc, /RefreshCw/);
  assert.match(miMonoSrc, /rm\.esMixto\s*&&/);

  const gastosSrc = leerComp('GastosTab.jsx');
  assert.match(gastosSrc, /Cargar gasto/);
  assert.match(gastosSrc, /Mis gastos/);
  assert.match(gastosSrc, /soloSolapa="compras"/);

  const facturarSrc = leerComp('FacturarTab.jsx');
  assert.match(facturarSrc, /Monto total de la venta/);
  assert.match(facturarSrc, /¿Qué vendiste o qué servicio hiciste\?/);
  assert.match(facturarSrc, /¿A quién le facturás\?/);
  assert.match(facturarSrc, /Con CUIT o DNI/);
  assert.doesNotMatch(facturarSrc, /¿Te equivocaste en una factura\? Anularla \(Nota de Crédito C\)/);
  assert.match(facturarSrc, /ComprobanteActionMenu/);
  assert.doesNotMatch(facturarSrc, /El comprador pide factura con CUIT/);
  assert.doesNotMatch(facturarSrc, /Tope RG 5866:/);

  for (const archivo of ['ClientesTab.jsx', 'PendientesTab.jsx', 'HistorialTab.jsx']) {
    assert.doesNotMatch(leerComp(archivo), /RefreshCw/, `${archivo} no debe duplicar RefreshCw`);
  }
});
