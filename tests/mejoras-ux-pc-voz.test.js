import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  VOICE_MAX_DURATION_MS,
  VOICE_QUICK_TAP_THRESHOLD_MS,
  VOICE_STOP_GRACE_MS,
  crearControladorDictadoVoz
} from '../src/utils/voiceDictation.js';
import { crearDatosDemoCategoriaC } from '../src/lib/demoMockData.ts';

const ROOT_SRC = path.resolve(process.cwd(), 'src');
const leerSrc = (...partes) => fs.readFileSync(path.join(ROOT_SRC, ...partes), 'utf8');

async function importarComponenteSSR(relPath, fn) {
  const cacheRoot = path.resolve(process.cwd(), 'node_modules', '.gr-ssr-tmp');
  fs.mkdirSync(cacheRoot, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(cacheRoot, 'run-'));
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
    const mod = await import(pathToFileURL(outfile).href);
    return await fn(mod);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('FacturarTab: etiquetas claras de venta total, opciones de cobro y selector condicional de medio de pago', () => {
  const src = leerSrc('components', 'FacturarTab.jsx');

  assert.match(src, /Monto total de la venta \*/);
  assert.match(src, /¿Qué vendiste o qué servicio hiciste\? \*/);
  assert.doesNotMatch(src, /¿Cuánto cobraste\?/);
  assert.doesNotMatch(src, /¿Qué cobraste\?/);

  assert.match(src, /label:\s*'Sí, el total'/);
  assert.match(src, /label:\s*'Todavía no'/);
  assert.match(src, /label:\s*'Solo una seña \/ parte'/);

  assert.match(src, /estadoPago === 'Cobrada' &&/);
  assert.match(src, /¿Cómo te pagaron\?/);

  assert.match(src, /estadoPago === 'Pago Parcial' &&/);
  assert.match(src, /¿Cuánto te adelantaron hoy\? \(\$\)/);
  assert.match(src, /Queda pendiente de cobro:/);
  assert.match(src, /¿Cómo te pagaron esa seña\?/);

  assert.match(src, /estadoPago === 'Pendiente de Cobro' &&/);
  assert.match(src, /Se anotará en "Te deben" para reclamarlo después\./);
});

test('Dictado por voz continuo (Push-to-Talk): acumula tramos tras pausas onend, respeta gracia de 300 ms, toque rápido y cancelar', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const instancias = [];
    class FakeSpeechRecognition {
      constructor() {
        this.lang = '';
        this.continuous = false;
        this.interimResults = false;
        this.maxAlternatives = 1;
        this.aborted = false;
        this.stopped = false;
        instancias.push(this);
      }
      start() {}
      stop() {
        this.stopped = true;
      }
      abort() {
        this.aborted = true;
      }
    }

    let relojMs = 1000;
    const resultados = [];
    const transcripciones = [];
    const estados = [];

    const ctrl = crearControladorDictadoVoz({
      SpeechRecognitionCtor: FakeSpeechRecognition,
      now: () => relojMs,
      onStateChange: (e) => estados.push(e),
      onTranscriptChange: (t) => transcripciones.push(t),
      onFinalResult: (txt) => resultados.push(txt)
    });

    assert.equal(VOICE_MAX_DURATION_MS, 45000);
    assert.equal(VOICE_STOP_GRACE_MS, 300);
    assert.equal(VOICE_QUICK_TAP_THRESHOLD_MS, 400);

    // 1. Mantener apretado y hablar con pausa larga que dispara onend en Android Chrome
    assert.equal(ctrl.iniciarPresionando(), true);
    assert.equal(instancias.length, 1);
    assert.equal(instancias[0].continuous, true);
    assert.equal(instancias[0].interimResults, true);

    instancias[0].onresult({
      results: [{ isFinal: true, 0: { transcript: 'Factura C por cuarenta mil' } }]
    });
    assert.equal(ctrl.obtenerTextoAcumulado(), 'Factura C por cuarenta mil');

    // Navegador corta por pausa -> debe reiniciar y NO enviar aún a la IA
    relojMs += 1500;
    instancias[0].onend();
    assert.equal(resultados.length, 0);
    assert.equal(instancias.length, 2);

    instancias[1].onresult({
      results: [{ isFinal: false, 0: { transcript: 'pesos transferencia' } }]
    });
    assert.equal(
      ctrl.obtenerTextoAcumulado(),
      'Factura C por cuarenta mil pesos transferencia'
    );
    assert.equal(resultados.length, 0);

    // 2. Soltar después de > 400 ms -> espera 300 ms de gracia y envía todo junto 1 sola vez
    relojMs += 600;
    ctrl.soltarPresion();
    assert.equal(instancias[1].stopped, true);
    assert.equal(resultados.length, 0);

    mock.timers.tick(299);
    assert.equal(resultados.length, 0);
    mock.timers.tick(1);
    assert.deepEqual(resultados, ['Factura C por cuarenta mil pesos transferencia']);
    assert.equal(ctrl.obtenerEstado(), 'idle');

    // 3. Toque rápido (< 400 ms sin voz) mantiene abierto en 'tap_open' y permite cancelar sin enviar
    instancias.length = 0;
    resultados.length = 0;
    relojMs += 1000;
    ctrl.iniciarPresionando();
    relojMs += 150;
    ctrl.soltarPresion();
    assert.equal(ctrl.obtenerEstado(), 'tap_open');
    assert.equal(resultados.length, 0);

    instancias[0].onresult({
      results: [{ isFinal: true, 0: { transcript: 'Texto descartado' } }]
    });
    ctrl.cancelar();
    mock.timers.tick(500);
    assert.equal(resultados.length, 0);
    assert.equal(ctrl.obtenerTextoAcumulado(), '');
    assert.equal(ctrl.obtenerEstado(), 'idle');

    // 4. Límite máximo de seguridad de 45 segundos
    instancias.length = 0;
    resultados.length = 0;
    ctrl.iniciarPresionando();
    instancias[0].onresult({
      results: [{ isFinal: true, 0: { transcript: 'Dictado largo' } }]
    });
    mock.timers.tick(VOICE_MAX_DURATION_MS);
    mock.timers.tick(VOICE_STOP_GRACE_MS);
    assert.deepEqual(resultados, ['Dictado largo']);
    ctrl.destruir();
  } finally {
    mock.timers.reset();
  }
});

test('VoiceInputButton implementa Push-to-Talk con onPointerDown/Up, select-none, onContextMenu y fallback de toque rápido', () => {
  const voiceBtnSrc = leerSrc('components', 'VoiceInputButton.jsx');
  assert.match(voiceBtnSrc, /onPointerDown=\{handlePointerDown\}/);
  assert.match(voiceBtnSrc, /onPointerUp=\{handlePointerUp\}/);
  assert.match(voiceBtnSrc, /onPointerCancel=\{handlePointerCancel\}/);
  assert.match(voiceBtnSrc, /onContextMenu=\{\(e\) => e\.preventDefault\(\)\}/);
  assert.match(voiceBtnSrc, /select-none/);
  assert.match(voiceBtnSrc, /Escuchando\.\.\. soltá para enviar/);
  assert.match(voiceBtnSrc, /Listo · Enviar a la IA/);
  assert.match(voiceBtnSrc, /Cancelar/);
});

test('GastosTab y CargarComprobanteTab renderizan sin TDZ ReferenceError en Modo Demo y con gastoFijoPrecargado', async () => {
  const demoData = crearDatosDemoCategoriaC();
  await importarComponenteSSR(path.join('components', 'GastosTab.jsx'), ({ default: GastosTab }) => {
    const htmlGastos = renderToStaticMarkup(
      React.createElement(GastosTab, {
        cliente: demoData.cliente,
        planInfo: demoData.cliente.planInfo,
        ventas: demoData.ventas,
        comprasGastos: demoData.comprasGastos,
        solicitudesDocumentos: demoData.solicitudesTramites,
        unidades: demoData.unidades || [],
        unidadActiva: (demoData.unidades && demoData.unidades[0]) || null,
        modoDemo: true,
        gastoFijoPrecargado: {
          gastoFijoOrigenId: 'GF-1',
          nombre: 'Alquiler',
          monto: 180000,
          clasificacionGasto: 'Gasto operativo',
          nonce: 123
        }
      })
    );
    assert.match(htmlGastos, /Cargar Comprobante/);
    assert.match(htmlGastos, /Mis gastos/);
  });

  await importarComponenteSSR(
    path.join('components', 'CargarComprobanteTab.jsx'),
    ({ default: CargarComprobanteTab }) => {
      const htmlCargar = renderToStaticMarkup(
        React.createElement(CargarComprobanteTab, {
          cliente: demoData.cliente,
          planInfo: demoData.cliente.planInfo,
          comprasGastos: demoData.comprasGastos,
          unidades: demoData.unidades || [],
          unidadActiva: (demoData.unidades && demoData.unidades[0]) || null,
          modoDemo: true,
          gastoFijoPrecargado: {
            gastoFijoOrigenId: 'GF-2',
            nombre: 'Internet',
            monto: 45000,
            clasificacionGasto: 'Gasto operativo',
            nonce: 456
          }
        })
      );
      assert.match(htmlCargar, /Subir o arrastrar PDF \/ Imagen \/ CSV/);
    }
  );
});

test('InicioTab diferencia Gastos fijos pendientes en Violeta (#7C3AED), MiMonotributoTab renombra a Mis Topes y Modo PC (lg:) está activo', () => {
  const inicioSrc = leerSrc('components', 'InicioTab.jsx');
  assert.match(inicioSrc, /bg-\[#7C3AED\]/);
  assert.match(inicioSrc, /text-\[#7C3AED\]/);
  assert.doesNotMatch(inicioSrc, /bg-amber-600/);
  assert.match(inicioSrc, /lg:grid-cols-12/);
  assert.match(inicioSrc, /lg:grid-cols-4/);

  const miMonoSrc = leerSrc('components', 'MiMonotributoTab.jsx');
  assert.match(miMonoSrc, /label:\s*'Mis Topes'/);
  assert.doesNotMatch(miMonoSrc, /label:\s*'¿Cuánto\?'/);
  assert.match(miMonoSrc, /lg:grid-cols-2/);

  const appSrc = leerSrc('App.jsx');
  assert.match(appSrc, /hidden lg:flex lg:flex-col lg:w-64/);
  assert.match(appSrc, /lg:max-w-6xl/);
  assert.match(appSrc, /lg:pl-64/);
  assert.match(appSrc, /lg:hidden/);

  const bottomNavSrc = leerSrc('components', 'BottomNav.jsx');
  assert.match(bottomNavSrc, /lg:hidden/);

  const facturarSrc = leerSrc('components', 'FacturarTab.jsx');
  assert.match(facturarSrc, /lg:grid-cols-12/);
  assert.match(facturarSrc, /Vista previa en vivo/);

  const cajaSrc = leerSrc('components', 'CajaRapidaPanel.jsx');
  assert.match(cajaSrc, /lg:grid-cols-2/);

  const cargarSrc = leerSrc('components', 'CargarComprobanteTab.jsx');
  assert.match(cargarSrc, /lg:grid-cols-12/);
  assert.match(cargarSrc, /onDragOver=\{handleDragOverArchivo\}/);
  assert.match(cargarSrc, /onDrop=\{handleDropArchivo\}/);

  for (const modal of ['EvaluadorPrestamoModal.jsx', 'GastosFijosModal.jsx', 'PrivacyPolicyModal.jsx', 'UpgradePlanModal.jsx']) {
    const modalSrc = leerSrc('components', modal);
    assert.match(modalSrc, /Escape/, `${modal} debe soportar cierre con Escape`);
    assert.match(modalSrc, /lg:max-w-2xl/, `${modal} debe usar max-w-2xl en PC`);
    assert.match(modalSrc, /sm:rounded-2xl/, `${modal} debe usar rounded-2xl en PC`);
  }
});
