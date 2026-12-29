import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as LucideIcons from 'lucide-react';
import {
  THEME_STORAGE_KEY,
  aplicarTemaDom,
  guardarTema,
  leerTemaGuardado
} from '../src/utils/themePreference.js';

const leer = (rel) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

test('themePreference: persiste Día/Noche en localStorage de forma segura', () => {
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  const map = new Map();
  const toggled = {};

  globalThis.window = {
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v))
    }
  };
  globalThis.document = {
    documentElement: {
      style: {},
      classList: {
        toggle: (cls, force) => {
          toggled[cls] = force;
        }
      }
    }
  };

  try {
    assert.equal(leerTemaGuardado(), 'light');
    assert.equal(guardarTema('dark'), 'dark');
    assert.equal(map.get(THEME_STORAGE_KEY), 'dark');
    assert.equal(leerTemaGuardado(), 'dark');
    assert.equal(aplicarTemaDom('dark'), 'dark');
    assert.equal(toggled.dark, true);
    assert.equal(aplicarTemaDom('light'), 'light');
    assert.equal(toggled.dark, false);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
  }
});

test('Sistema de diseño GR Facturador: darkMode class, safe-area, bottom sheet y tabular-nums', () => {
  const tw = leer('tailwind.config.js');
  assert.match(tw, /darkMode:\s*'class'/);
  assert.match(tw, /#0B1319/);
  assert.match(tw, /#111C24/);
  assert.match(tw, /#16222C/);

  const css = leer('src/index.css');
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /animate-sheet-up/);
  assert.match(css, /tabular-nums/);
  assert.match(css, /no-scrollbar/);
  assert.match(css, /html\.dark body/);
});

test('FacturarTab: 3 tarjetas numeradas, éxito con Emitir otro comprobante y sin badge técnico visible', () => {
  const src = leer('src/components/FacturarTab.jsx');
  assert.match(src, /Paso 1 · Receptor/);
  assert.match(src, /Paso 2 · Venta e importe/);
  assert.match(src, /Paso 3 · Resumen y emisión/);
  assert.match(src, /Emitir otro comprobante/);
  assert.match(src, /tabular-nums/);
  assert.match(src, /dark:/);
  assert.doesNotMatch(src, /Modo Prueba \(Sin validez fiscal\)/);
});

test('MercadoPagoCajaCard: 2 KPI cards, skeletons, Sticky Action Bar portal y sin badge Sandbox visible', () => {
  const src = leer('src/components/MercadoPagoCajaCard.jsx');
  assert.match(src, /createPortal\(/);
  assert.match(src, /Total a facturar/);
  assert.match(src, /animate-pulse/);
  assert.match(src, /Acciones para cobros seleccionados/);
  assert.match(src, /tabular-nums/);
  assert.doesNotMatch(src, />\s*Sandbox\s*</);
});

test('ComprobanteActionMenu: bottom sheet móvil con drag handle, safe area y filas táctiles >= 48px', () => {
  const src = leer('src/components/ComprobanteActionMenu.jsx');
  assert.match(src, /animate-sheet-up/);
  assert.match(src, /pb-safe/);
  assert.match(src, /min-h-\[48px\]/);
  assert.match(src, /w-10 h-1\.5 rounded-full/);
  assert.match(src, /dark:/);
});

test('Todos los íconos de lucide-react importados en los archivos modificados existen en el paquete', () => {
  const files = [
    'src/App.jsx',
    'src/components/BottomNav.jsx',
    'src/components/VentasTab.jsx',
    'src/components/FacturarTab.jsx',
    'src/components/HistorialTab.jsx',
    'src/components/BorradoresColaFacturasPanel.jsx',
    'src/components/CajaRapidaPanel.jsx',
    'src/components/MercadoPagoCajaCard.jsx',
    'src/components/ComprobanteActionMenu.jsx',
    'src/components/ComprobantePreviewModal.jsx',
    'src/components/AnularFacturaModal.jsx'
  ];

  for (const rel of files) {
    const src = leer(rel);
    const match = src.match(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/);
    assert.ok(match, `Debe importar lucide-react en ${rel}`);
    const names = match[1]
      .split(',')
      .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
      .filter(Boolean);
    for (const name of names) {
      assert.ok(LucideIcons[name], `Ícono inexistente "${name}" en ${rel}`);
    }
  }
});

test('Corrección visual móvil y Modo Noche WCAG AA: cabecera limpia, voz sin truncar, split-button y cobertura global', () => {
  const app = leer('src/App.jsx');
  assert.match(app, /MoreVertical/);
  assert.match(app, /Menú rápido de cuenta/);
  assert.match(app, /Sincronizar datos/);
  assert.match(app, /Reiniciar demo/);
  assert.match(app, /pb-36 lg:pb-12 pb-mobile-nav/);
  assert.match(app, /data-logo-ring="true"/);

  const voice = leer('src/components/VoiceInputButton.jsx');
  assert.doesNotMatch(voice, /\$\{titulo\} \(mantené apretado\)/);
  assert.match(voice, /dark:bg-\[#16222C\]/);
  assert.match(voice, /dark:text-\[#F8FAFC\]/);

  const facturar = leer('src/components/FacturarTab.jsx');
  assert.match(facturar, /dark:text-\[#5EEAD4\]/);
  assert.match(facturar, /flex flex-col gap-1\.5 text-xs/);
  assert.match(facturar, /dark:bg-\[#16222C\] border-slate-200 dark:border-white\/12/);
  assert.match(facturar, /border-l border-white\/20/);

  const css = leer('src/index.css');
  assert.match(css, /padding-bottom:\s*calc\(10rem \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(css, /\[data-paper-preview\]/);
  assert.match(css, /\[data-logo-ring\]/);
  assert.match(css, /#5EEAD4/);
  assert.match(css, /#111C24/);
  assert.match(css, /#16222C/);

  const marca = leer('src/components/MarcaDisenoModal.jsx');
  const paperCount = (marca.match(/data-paper-preview="true"/g) || []).length;
  assert.equal(paperCount, 3, 'Las 3 plantillas de vista previa imprimible deben preservar papel blanco');
});
