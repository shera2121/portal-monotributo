import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PLANES_COMPARATIVA,
  isFeatureEnabled,
  normalizePlanCode,
  parseCanalesConsultaList,
  resolveMoraStatus,
  resolvePlanConfig
} from '../src/utils/planFeatures.js';
import {
  SNAPSHOT_PORTAL_TTL_MS,
  guardarSnapshotPortal,
  leerSnapshotPortal,
  limpiarTodosSnapshotsPortal
} from '../src/utils/portalSnapshotCache.js';
import { resolverConsultaAsistenteConRespaldo } from '../src/utils/asistenteContableGR.js';
import { consultarAsistenteGR } from '../src/services/api.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    get length() {
      return store.size;
    },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(String(k), String(v));
    },
    removeItem: (k) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    }
  };
}

test('Lote 2: alias normalizados, NINGUNO -> [] y 5 flags nuevos en planFeatures.js', () => {
  for (const a of ['BASICO', 'ESENCIAL', 'SOLO_APP', 'Plan Esencial', 'Solo App']) {
    assert.equal(normalizePlanCode(a), 'BASICO');
  }
  for (const a of ['PLUS', 'FULL', 'APP_FULL', 'Plan Plus', 'App Full + Consultas']) {
    assert.equal(normalizePlanCode(a), 'PLUS');
  }
  for (const a of ['ELITE', 'INTEGRAL', 'Plan Integral', 'Plan Integral Estudio']) {
    assert.equal(normalizePlanCode(a), 'ELITE');
  }

  assert.deepEqual(parseCanalesConsultaList('NINGUNO', ['WhatsApp']), []);
  assert.deepEqual(parseCanalesConsultaList([], ['WhatsApp']), []);
  assert.deepEqual(parseCanalesConsultaList('WhatsApp · Asistente GR', []), ['WhatsApp', 'Asistente GR']);

  const p1 = resolvePlanConfig({ planPortal: 'SOLO_APP', planConfig: { canalesConsulta: 'NINGUNO' } });
  assert.equal(p1.codigoPlan, 'BASICO');
  assert.equal(p1.canalesConsulta, '');
  assert.deepEqual(p1.canalesConsultaList, []);
  assert.equal(p1.maxFacturasMes, null);
  assert.equal(p1.maxGastosMes, 0);
  assert.equal(p1.habilitaDictadoVoz, true);
  assert.equal(p1.habilitaDisenoFactura, true);
  assert.equal(p1.habilitaMercadoPago, true);
  assert.equal(p1.habilitaAgruparVentasDia, true);
  assert.equal(p1.habilitaLecturaIaGastos, false);
  assert.equal(p1.habilitaGastosFijos, true);
  assert.equal(p1.habilitaAsistenteGrIa, true);
  assert.equal(p1.habilitaSemaforoTopes, false);
  assert.equal(p1.habilitaConstanciasEstudio, false);
  assert.equal(p1.habilitaAlertasDfe, false);
  assert.equal(p1.habilitaWhatsappContador, false);
  assert.equal(p1.habilitaGestionIntegralDgr, false);

  const p2 = resolvePlanConfig({ planPortal: 'FULL' });
  assert.equal(p2.codigoPlan, 'PLUS');
  assert.equal(p2.maxGastosMes, 60);
  assert.equal(p2.maxExtractosMes, 0);
  assert.equal(p2.habilitaLecturaIaGastos, true);
  assert.equal(p2.habilitaAsistenteGrIa, true);
  assert.equal(p2.habilitaSemaforoTopes, true);
  assert.equal(p2.habilitaConstanciasEstudio, true);
  assert.equal(p2.habilitaWhatsappContador, true);
  assert.equal(p2.habilitaSubidaExtractos, false);
  assert.equal(p2.habilitaAlertasDfe, false);
  assert.equal(p2.habilitaGestionIntegralDgr, false);

  const p3 = resolvePlanConfig({ planPortal: 'INTEGRAL' });
  assert.equal(p3.codigoPlan, 'ELITE');
  assert.equal(p3.maxGastosMes, null);
  assert.equal(p3.maxExtractosMes, null);
  assert.equal(p3.habilitaSubidaExtractos, true);
  assert.equal(p3.habilitaAlertasDfe, true);
  assert.equal(p3.habilitaGestionIntegralDgr, true);
  assert.equal(DEFAULT_PLANES_COMPARATIVA.length, 3);
});

test('Lote 2: resolveMoraStatus maneja AL_DIA, AVISO_DIA_15, SOLO_LECTURA_DIA_20 y mantiene Demo siempre AL_DIA', () => {
  const aviso = resolveMoraStatus({ moraEstado: 'AVISO_DIA_15', soloLecturaMora: false });
  assert.equal(aviso.estado, 'AVISO_DIA_15');
  assert.equal(aviso.avisoMora, true);
  assert.equal(aviso.soloLecturaMora, false);

  const mora20 = resolveMoraStatus({ moraEstado: 'SOLO_LECTURA_DIA_20', soloLecturaMora: true });
  assert.equal(mora20.estado, 'SOLO_LECTURA_DIA_20');
  assert.equal(mora20.soloLecturaMora, true);
  assert.equal(mora20.avisoMora, false);

  // Modo Demo siempre AL_DIA sin bloqueos
  const demoMora = resolveMoraStatus(
    { moraEstado: 'SOLO_LECTURA_DIA_20', soloLecturaMora: true },
    { esSesionDemo: true }
  );
  assert.equal(demoMora.estado, 'AL_DIA');
  assert.equal(demoMora.soloLecturaMora, false);
});

test('Lote 2: candados UI en App, InicioTab, MiMonotributoTab, CargarComprobanteTab, AsistenteGRWidget e ImportarHistorialArcaModal', () => {
  const appSrc = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8');
  const inicioSrc = fs.readFileSync(path.resolve('src/components/InicioTab.jsx'), 'utf8');
  const monoSrc = fs.readFileSync(path.resolve('src/components/MiMonotributoTab.jsx'), 'utf8');
  const cargarSrc = fs.readFileSync(path.resolve('src/components/CargarComprobanteTab.jsx'), 'utf8');
  const asistSrc = fs.readFileSync(path.resolve('src/components/AsistenteGRWidget.jsx'), 'utf8');
  const importSrc = fs.readFileSync(path.resolve('src/components/ImportarHistorialArcaModal.jsx'), 'utf8');
  const marcaSrc = fs.readFileSync(path.resolve('src/components/MarcaDisenoModal.jsx'), 'utf8');

  // Los 3 accesos de WhatsApp en App.jsx condicionados a permiteWhatsappContador
  const waAppMatches = appSrc.match(/permiteWhatsappContador\s*&&\s*\(\s*<a/g) || [];
  assert.equal(waAppMatches.length, 3);
  // AsistenteGR oculto en Plan 1 y en mora solo lectura + recibe cuit, pin y permiteWhatsapp
  assert.match(appSrc, /permiteAsistenteGr\s*&&\s*!soloLecturaMora\s*&&\s*\(\s*<AsistenteGRWidget/);
  assert.match(appSrc, /permiteWhatsapp=\{permiteWhatsappContador\}/);
  assert.match(appSrc, /banner-mora-solo-lectura/);
  assert.match(appSrc, /banner-mora-aviso-15/);
  assert.match(appSrc, /esComprobantePagoRegularizacion/);
  // Refresh silencioso en visibilitychange
  assert.match(appSrc, /ultimoRefreshVisibleRef/);

  // AsistenteGRWidget respeta permiteWhatsapp y reenvía cuit + pin
  assert.match(asistSrc, /permiteWhatsapp\s*&&\s*\(m\.derivarEstudio/);
  assert.match(asistSrc, /\{permiteWhatsapp\s*&&\s*\(\s*<a\s+href=\{urlWhatsappDirecto\}/);
  assert.match(asistSrc, /cuit:\s*cuit\s*\|\|\s*cliente\?\.CUIT/);

  // InicioTab muestra candado de Semáforo y cierra accesos secundarios en modalExterno
  assert.match(inicioSrc, /data-testid="inicio-semaforo-locked"/);
  assert.match(inicioSrc, /if\s*\(!permiteGastosFijos\)/);
  assert.match(inicioSrc, /if\s*\(!permiteEvaluadorPrestamos\)/);

  // MiMonotributoTab: Semáforo bloqueado, DFE bloqueado, VEP DGR bloqueado, WhatsApp condicionado
  assert.match(monoSrc, /data-testid="monotributo-semaforo-locked"/);
  assert.match(monoSrc, /data-testid="monotributo-dfe-locked"/);
  assert.match(monoSrc, /data-testid="vep-dgr-locked-notice"/);
  assert.match(monoSrc, /\{permiteWhatsappContador\s*&&\s*\(\s*<button[\s\S]*handleSolicitarActualizacionEstudio/);

  // CargarComprobanteTab: aviso carga manual sin OCR Plan 1, contador X/60 Plan 2, candado cupo 60, extractos y mora
  assert.match(cargarSrc, /data-testid="cargar-plan1-manual-notice"/);
  assert.match(cargarSrc, /data-testid="contador-gastos-ocr-mes"/);
  assert.match(cargarSrc, /data-testid="cargar-bloqueado-cupo60"/);
  assert.match(cargarSrc, /data-testid="cargar-bloqueado-extractos"/);
  assert.match(cargarSrc, /data-testid="cargar-bloqueado-mora"/);

  // MarcaDisenoModal: guarda logo y formato Ticket 58/80 mm cuando permiteDisenoFactura === true (Plan 1 incluido)
  assert.match(marcaSrc, /guardarPreferenciaFormatoComprobante/);
  assert.equal(isFeatureEnabled(resolvePlanConfig({ planPortal: 'BASICO' }), 'habilitaDisenoFactura'), true);

  // ImportarHistorialArcaModal aclara rol de consulta en Plan 1 y bloquea en mora
  assert.match(importSrc, /En Plan Esencial esta importación sirve únicamente para listar/);
  assert.match(importSrc, /data-testid="importar-arca-bloqueado-mora"/);
});

test('Lote 2: consultarAsistenteGR reenvía cuit y pin (sin fetch en Demo) y maneja bloqueo de plan/mora', async () => {
  // En Demo: 0 fetch
  let fetchCalled = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetchCalled += 1;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    const demoRes = await consultarAsistenteGR({
      cuit: '20000000000',
      pin: '0000',
      pregunta: '¿Qué plan tengo?',
      isDemo: true
    });
    assert.equal(demoRes.demoLocal, true);
    assert.equal(fetchCalled, 0);
  } finally {
    globalThis.fetch = origFetch;
  }

  // En modo real: resolverConsultaAsistenteConRespaldo pasa cuit + pin y respeta PLAN_FEATURE_LOCKED sin fallback silencioso
  let capturedArgs = null;
  const blockedRes = await resolverConsultaAsistenteConRespaldo({
    cuit: '20-90000001-5',
    pin: '4829',
    pregunta: '¿Cuál es mi tope?',
    esSesionDemo: false,
    consultarRemoto: async (args) => {
      capturedArgs = args;
      return {
        ok: false,
        code: 'PLAN_FEATURE_LOCKED',
        message: 'El Asistente GR IA está disponible a partir de Plan Plus.'
      };
    }
  });
  assert.equal(capturedArgs.cuit, '20-90000001-5');
  assert.equal(capturedArgs.pin, '4829');
  assert.equal(blockedRes.bloqueado, true);
  assert.equal(blockedRes.errorCode, 'PLAN_FEATURE_LOCKED');
});

test('Lote 2: snapshot gr_portal_snapshot_v1_<cuit> expira después de 5 minutos (TTL)', () => {
  const prevWindow = globalThis.window;
  globalThis.window = { localStorage: createMemoryStorage() };
  try {
    const ok = guardarSnapshotPortal('20900000015', {
      ok: true,
      cliente: { CUIT: '20900000015', Cliente: 'Cliente Salta' },
      moraEstado: 'AL_DIA'
    });
    assert.equal(ok, true);
    assert.equal(SNAPSHOT_PORTAL_TTL_MS, 5 * 60 * 1000);

    const now = Date.now();
    // Dentro de los 5 minutos -> válido
    const fresh = leerSnapshotPortal('20900000015', { nowMs: now + 60_000 });
    assert.equal(fresh?.cliente?.Cliente, 'Cliente Salta');

    // Superados los 5 minutos -> expirado (null y borrado)
    const expired = leerSnapshotPortal('20900000015', { nowMs: now + SNAPSHOT_PORTAL_TTL_MS + 5_000 });
    assert.equal(expired, null);
  } finally {
    limpiarTodosSnapshotsPortal();
    globalThis.window = prevWindow;
  }
});
