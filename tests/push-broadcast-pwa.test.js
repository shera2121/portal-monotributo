import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

import {
  MAPA_DESTINO_PUSH_A_URL,
  guardarPreferenciaPromosPush,
  leerPreferenciaPromosPush,
  resolverDestinoNotificacionPush,
  resolverRutaSeccionApp
} from '../src/utils/pushNavigation.js';

test('resolverDestinoNotificacionPush mapea destinos broadcast y preserva Facturas/NC en documentos', () => {
  assert.equal(MAPA_DESTINO_PUSH_A_URL.planes, '/?seccion=planes');

  assert.deepEqual(
    resolverDestinoNotificacionPush({ tipo: 'BROADCAST', tab: 'ventas' }),
    { url: '/?seccion=ventas', tab: 'ventas', seccion: 'ventas', esExterno: false }
  );
  assert.deepEqual(
    resolverDestinoNotificacionPush({ tipo: 'BROADCAST', tab: 'planes' }),
    { url: '/?seccion=planes', tab: 'planes', seccion: 'planes', esExterno: false }
  );
  assert.deepEqual(
    resolverDestinoNotificacionPush({
      tipo: 'BROADCAST',
      tab: 'url',
      url: 'https://drive.google.com/file/d/abc/view'
    }),
    {
      url: 'https://drive.google.com/file/d/abc/view',
      tab: 'url',
      seccion: '',
      esExterno: true
    }
  );

  // Facturas / NC siguen abriendo siempre /?seccion=documentos
  const facDest = resolverDestinoNotificacionPush(
    { pdfUrl: 'https://drive.google.com/file/d/fac/view', nroFactura: '00003-00000001' },
    { title: 'Factura C emitida', body: 'Ya disponible' }
  );
  assert.equal(facDest.url, '/?seccion=documentos');
  assert.equal(facDest.esExterno, false);
});

test('resolverRutaSeccionApp resuelve todas las pestañas incluyendo planes', () => {
  assert.equal(resolverRutaSeccionApp('inicio').tab, 'inicio');
  assert.equal(resolverRutaSeccionApp('ventas').tab, 'ventas');
  assert.equal(resolverRutaSeccionApp('gastos').tab, 'gastos');
  assert.equal(resolverRutaSeccionApp('cargar').gastosSubTab, 'cargar');
  assert.equal(resolverRutaSeccionApp('monotributo').tab, 'monotributo');
  assert.equal(resolverRutaSeccionApp('documentos').monotributoSubTab, 'cuota');
  assert.equal(resolverRutaSeccionApp('pendientes').ventasSubTab, 'pendientes');
  assert.equal(resolverRutaSeccionApp('clientes').ventasSubTab, 'clientes');
  assert.equal(resolverRutaSeccionApp('planes').abrirPlanes, true);
});

test('preferencia de promociones y novedades es true por defecto y persiste por CUIT', () => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    }
  };
  try {
    assert.equal(leerPreferenciaPromosPush('20302211672'), true);
    assert.equal(guardarPreferenciaPromosPush('20302211672', false), false);
    assert.equal(leerPreferenciaPromosPush('20302211672'), false);
    // Otro CUIT permanece activo por defecto
    assert.equal(leerPreferenciaPromosPush('27999999999'), true);
    guardarPreferenciaPromosPush('20302211672', true);
    assert.equal(leerPreferenciaPromosPush('20302211672'), true);
  } finally {
    delete globalThis.window;
  }
});

test('push-sw.js, App.jsx y Bot 1 cumplen contrato de recepción, íconos válidos y cero deleteRow', () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'public/push-sw.js'), 'utf8');
  assert.ok(swSrc.includes('GR_PUSH_NAVIGATE'));
  assert.ok(swSrc.includes('clients.matchAll'));
  assert.ok(swSrc.includes('openWindow'));
  assert.ok(swSrc.includes("planes: '/?seccion=planes'"));

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.ok(appSrc.includes('GR_PUSH_NAVIGATE'));
  assert.ok(appSrc.includes('Recibir promociones y novedades del estudio'));
  assert.ok(appSrc.includes('Avisos activados'));
  assert.ok(appSrc.includes('Activar avisos en este celular'));

  // Verificar íconos de lucide-react importados en App.jsx
  const lucide = require('lucide-react');
  const iconMatch = appSrc.match(/import\s*\{([^}]*)\}\s*from\s*'lucide-react'/);
  assert.ok(iconMatch, 'App.jsx debe importar lucide-react');
  for (const ic of iconMatch[1].split(',').map((s) => s.trim()).filter(Boolean)) {
    assert.ok(ic in lucide, `Ícono "${ic}" en App.jsx no existe en lucide-react`);
  }

  // Verificar que apps-script-prod/PortalPWA.js soporta Col G/H y no usa deleteRow en push
  const bot1Src = fs.readFileSync('e:\\APP contable\\apps-script-prod\\PortalPWA.js', 'utf8');
  assert.ok(bot1Src.includes("'Acepta_Promos'"));
  assert.ok(bot1Src.includes('soloPreferencia'));
  const pushSection = bot1Src.slice(bot1Src.indexOf('function pwaAsegurarHojaSuscripcionesPush'));
  assert.ok(!pushSection.slice(0, 3500).includes('deleteRow'));
});
