import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { crearDatosDemoCategoriaC } from '../src/lib/demoMockData.ts';
import { calcularResumenFinancieroInicio } from '../src/utils/resumenFinancieroInicio.js';
import { calcularReglasCruzadasMixtas } from '../src/utils/unidadesExplotacion.js';
import {
  ENTIDADES_EXTRACTO_RAPIDAS,
  esResumenBancarioOMercadoPago,
  obtenerOpcionesMesExtracto
} from '../src/utils/ocrMapper.js';

const ROOT_SRC = path.resolve(process.cwd(), 'src');
const leerSrc = (...partes) => fs.readFileSync(path.join(ROOT_SRC, ...partes), 'utf8');

async function renderComponenteSSR(relPath, props) {
  const cacheRoot = path.resolve(process.cwd(), 'node_modules', '.gr-ssr-tmp');
  fs.mkdirSync(cacheRoot, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheRoot, 'ext-'));
  const outfile = path.join(tmpDir, 'bundle.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.join(ROOT_SRC, relPath)],
      outfile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      jsx: 'automatic',
      packages: 'external'
    });
    const { default: Comp } = await import(pathToFileURL(outfile).href);
    return renderToStaticMarkup(React.createElement(Comp, props));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('InicioTab y App.jsx exponen accesos directos hacia Gastos -> Cargar gasto con Resumen Bancario / Mercado Pago', () => {
  const inicioSrc = leerSrc('components', 'InicioTab.jsx');
  assert.match(inicioSrc, /Subir extracto Banco \/ Mercado Pago \(PDF o CSV\)/);
  assert.match(inicioSrc, /onClick=\{onIrASubirExtracto\}/);

  const appSrc = leerSrc('App.jsx');
  assert.match(appSrc, /const handleIrASubirExtracto = \(\) =>/);
  assert.match(appSrc, /clasificacion:\s*'Resumen Bancario \/ Mercado Pago'/);
  assert.match(appSrc, /onIrASubirExtracto=\{handleIrASubirExtracto\}/);
  assert.match(appSrc, /Subir extracto Banco \/ MP/);
  assert.match(appSrc, /clasificacionInicial=\{clasificacionGastoInicial\}/);

  const gastosSrc = leerSrc('components', 'GastosTab.jsx');
  assert.match(gastosSrc, /clasificacionInicial=\{clasificacionInicial\}/);
});

test('CargarComprobanteTab en Resumen Bancario / Mercado Pago muestra bancos, selector de mes, nota tranquila y oculta ¿Ya lo pagaste?', async () => {
  const demoData = crearDatosDemoCategoriaC();
  const html = await renderComponenteSSR(path.join('components', 'CargarComprobanteTab.jsx'), {
    cliente: demoData.cliente,
    planInfo: demoData.cliente.planInfo,
    comprasGastos: demoData.comprasGastos,
    unidades: demoData.unidades || [],
    unidadActiva: (demoData.unidades && demoData.unidades[0]) || null,
    modoDemo: true,
    clasificacionInicial: {
      clasificacion: 'Resumen Bancario / Mercado Pago',
      nonce: 999
    }
  });

  assert.match(html, /Subir Extracto Bancario \/ Mercado Pago/);
  assert.match(html, /Subí el resumen mensual en PDF o CSV desde tu homebanking o Mercado Pago/);
  assert.match(html, /Subir PDF o CSV del extracto/);
  assert.match(html, /Sacar foto/);
  assert.match(html, /¿De qué banco o billetera es\?/);
  for (const entidad of ENTIDADES_EXTRACTO_RAPIDAS) {
    assert.ok(html.includes(entidad), `Debe mostrar píldora ${entidad}`);
  }
  assert.match(html, /¿A qué mes corresponde\?/);
  assert.match(
    html,
    /Se envía directo a GR Estudio para conciliación\. No suma como gasto duplicado en tu tablero ni en tu tope de Monotributo\./
  );

  // Debe ocultar ¿Ya lo pagaste? y el campo Importe ($) individual
  assert.doesNotMatch(html, /¿Ya lo pagaste\?/);
  assert.doesNotMatch(html, /Importe \(\$\)/);

  const opcionesMes = obtenerOpcionesMesExtracto(new Date(2026, 11, 16));
  assert.equal(opcionesMes.length, 2);
  assert.equal(opcionesMes[0].periodo, '2026-11');
  assert.equal(opcionesMes[1].periodo, '2026-12');
});

test('Extractos Bancarios / Mercado Pago NO duplican gastos en resumenFinancieroInicio ni en tope anual Art. 20', () => {
  const extractoSinTipoOperacion = {
    id: 'EXT-1',
    fecha: '2026-12-01',
    periodo: '2026-12',
    clasificacion: 'Resumen Bancario / Mercado Pago',
    categoriaGasto: 'Resumen Bancario / Mercado Pago',
    proveedor: 'Mercado Pago',
    importe: 500000
  };
  const gastoReal = {
    id: 'G-1',
    fecha: '2026-12-05',
    periodo: '2026-12',
    clasificacion: 'Gasto operativo',
    categoriaGasto: 'Gastos operativos',
    proveedor: 'EDESA S.A.',
    importe: 40000
  };

  assert.equal(esResumenBancarioOMercadoPago(extractoSinTipoOperacion), true);
  assert.equal(esResumenBancarioOMercadoPago(gastoReal), false);

  const resumen = calcularResumenFinancieroInicio({
    cliente: { Categoria_Actual: 'C', Importe_Cuota: 50000 },
    ventas: [
      {
        id: 'V-1',
        tipoComprobante: 'Factura C',
        fecha: '2026-12-03',
        periodo: '2026-12',
        condicionVenta: 'Transferencia / Mercado Pago',
        estadoPago: 'Cobrada',
        importe: 300000
      }
    ],
    comprasGastos: [extractoSinTipoOperacion, gastoReal],
    periodo: '2026-12'
  });

  assert.equal(resumen.gastosMes, 40000);
  assert.equal(resumen.gastosEfectivosMes, 40000);

  const reglas = calcularReglasCruzadasMixtas({
    cliente: {
      Categoria_Actual: 'C',
      Actividad: 'Servicios',
      Total_Compras_Gastos: 0
    },
    unidades: [{ id: 'U-1', tipo: 'SERVICIOS', nombreComercial: 'Servicios', esPrincipal: true }],
    ventas: [],
    comprasGastos: [extractoSinTipoOperacion, gastoReal]
  });
  assert.equal(reglas.art20.totalGastos, 40000);
});
