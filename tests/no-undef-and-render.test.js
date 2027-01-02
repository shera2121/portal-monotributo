import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checkNoUndefInDirectory } from '../scripts/check-no-undef.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('Blindaje AST no-undef: 0 referencias indefinidas en todo src/ y detecta un ícono JSX sin importar', () => {
  const { filesChecked, errors } = checkNoUndefInDirectory(path.join(rootDir, 'src'));
  assert.ok(filesChecked >= 50, `Esperaba >= 50 archivos en src/, encontró ${filesChecked}`);
  assert.deepEqual(errors, [], `Referencias indefinidas detectadas: ${JSON.stringify(errors)}`);

  // Self-test: verificar que efectivamente detecta un componente JSX sin importar
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gr-undef-check-'));
  try {
    fs.writeFileSync(
      path.join(tmpDir, 'Broken.jsx'),
      'import React from "react";\nexport default function Broken(){ return <CheckCircle2 />; }\n',
      'utf8',
    );
    const res = checkNoUndefInDirectory(tmpDir);
    assert.equal(res.errors.length, 1);
    assert.equal(res.errors[0].name, 'CheckCircle2');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Render SSR (renderToStaticMarkup) de MiMonotributoTab en estados VEP_DISPONIBLE, SIN_VEP y PAGADO sin ReferenceError', async () => {
  const cacheBase = path.join(rootDir, 'node_modules', '.cache');
  fs.mkdirSync(cacheBase, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheBase, 'gr-render-mt-'));
  const outFile = path.join(tmpDir, 'MiMonotributoTab.bundle.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.join(rootDir, 'src/components/MiMonotributoTab.jsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      jsx: 'automatic',
      outfile: outFile,
      packages: 'external',
      define: {
        'import.meta.env.VITE_APPS_SCRIPT_URL': '""',
        'import.meta.env.VITE_PUENTE_ARCA_URL': '""',
        'import.meta.env.VITE_FAST_UPLOAD_URL': '""',
        'import.meta.env.VITE_FAST_ANALYZE_URL': '""',
        'import.meta.env.VITE_RECEPTOR_ARCA_URL': '""',
        'import.meta.env.VITE_MP_API_BASE_URL': '""',
        'import.meta.env.VITE_PORTAL_FACTURAS_API_BASE_URL': '""',
        'import.meta.env.VITE_CORE_API_URL': '""',
        'import.meta.env.VITE_USE_MOCK_DATA': '"false"',
        'import.meta.env.DEV': 'false',
      },
    });

    const mod = await import(pathToFileURL(outFile).href);
    const MiMonotributoTab = mod.default;
    assert.equal(typeof MiMonotributoTab, 'function');

    const baseProps = {
      resumen12Meses: {
        totalVentas12Meses: 17600,
        totalComprasGastos12Meses: 10000,
        porcentajeTope: 0.2,
      },
      ventas: [],
      comprasGastos: [],
      alertasArca: [],
      solicitudesTramites: [],
      documentosVigentes: {
        constanciaInscripcion: null,
        f184: null,
        f152: null,
      },
      historialVep: [],
      ultimaConstanciaPago: null,
      unidadesExplotacion: [],
      isDemo: false,
      onSolicitarVep: () => {},
      onSolicitarConstancia: () => {},
      onToast: () => {},
    };

    const baseCliente = {
      CUIT: '20-11111111-2',
      Nombre: 'EDGAR BARRIONUEVO',
      Categoria: 'C',
      Actividad: 'Servicios',
      Plan_Portal: 'PLUS',
      Importe_Cuota: 67379.08,
      Honorario_Mensual: 45000,
      Estado_Honorarios_Mes: 'PAGADO',
      Periodo_Honorarios: '01/2027',
    };

    // 1) Estado VEP_DISPONIBLE (disparaba CheckCircle2 is not defined!)
    const htmlDisponible = renderToStaticMarkup(
      React.createElement(MiMonotributoTab, {
        ...baseProps,
        cliente: {
          ...baseCliente,
          Estado_Pago: 'PENDIENTE',
          vepEstadoVisual: 'VEP_DISPONIBLE',
          vepDisponible: {
            id: 'vep-1',
            periodo: '01/2027',
            periodoLabel: 'Enero 2027 (01/2027)',
            importe: 67379.08,
            estado: 'PENDIENTE',
            estadoVisual: 'VEP_DISPONIBLE',
            urlPdf: '/api/portal/core/documentos/vep%3Avep-1/archivo',
            downloadUrl: '/api/portal/core/documentos/vep%3Avep-1/archivo',
            urlDescarga: '/api/portal/core/documentos/vep%3Avep-1/archivo',
          },
        },
        historialVep: [
          {
            id: 'vep-1',
            periodo: '01/2027',
            periodoLabel: 'Enero 2027 (01/2027)',
            estadoPago: 'PENDIENTE',
            estadoVisual: 'VEP_DISPONIBLE',
            estadoLabel: 'VEP listo para pagar',
            vep: {
              urlPdf: '/api/portal/core/documentos/vep%3Avep-1/archivo',
              downloadUrl: '/api/portal/core/documentos/vep%3Avep-1/archivo',
            },
            comprobantePago: null,
          },
        ],
      }),
    );
    assert.ok(htmlDisponible.includes('VEP'), 'Debe renderizar tarjeta VEP_DISPONIBLE');
    assert.ok(htmlDisponible.includes('Descargar VEP PDF'), 'Debe incluir botón Descargar VEP PDF');

    // 2) Estado SIN_VEP
    const htmlSinVep = renderToStaticMarkup(
      React.createElement(MiMonotributoTab, {
        ...baseProps,
        cliente: {
          ...baseCliente,
          Estado_Pago: 'PENDIENTE',
          vepEstadoVisual: 'SIN_VEP',
          vepDisponible: null,
        },
      }),
    );
    assert.ok(htmlSinVep.includes('Solicitar VEP'), 'Debe incluir botón Solicitar VEP en estado SIN_VEP');

    // 3) Estado PAGADO
    const htmlPagado = renderToStaticMarkup(
      React.createElement(MiMonotributoTab, {
        ...baseProps,
        cliente: {
          ...baseCliente,
          Estado_Pago: 'PAGADO',
          vepEstadoVisual: 'PAGADO',
          vepDisponible: null,
        },
      }),
    );
    assert.ok(htmlPagado.includes('pagada') || htmlPagado.includes('PAGADO'), 'Debe renderizar estado PAGADO');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
