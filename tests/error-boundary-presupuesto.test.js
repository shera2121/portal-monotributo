import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { esErrorDeChunk } from '../src/utils/chunkErrorHandler.js';

test('UpgradePlanModal.jsx tiene importados todos los iconos/componentes JSX (incluyendo MessageCircle)', () => {
  const modalPath = path.resolve('src/components/UpgradePlanModal.jsx');
  const src = fs.readFileSync(modalPath, 'utf8');

  assert.match(src, /import\s*\{[^}]*\bMessageCircle\b[^}]*\}\s*from\s*['"]lucide-react['"]/);

  const tags = new Set([...src.matchAll(/<([A-Z][A-Za-z0-9_]*)\b/g)].map((m) => m[1]));
  for (const tag of tags) {
    const defRe = new RegExp(
      `(?:import\\s[^;]*\\b${tag}\\b|function\\s+${tag}\\b|(?:const|let|var|class)\\s+${tag}\\b)`
    );
    assert.match(src, defRe, `Componente <${tag}> sin importar ni definir en UpgradePlanModal.jsx`);
  }
});

test('ErrorBoundary.jsx detecta ChunkLoadError y ofrece Reintentar y Volver a Inicio', () => {
  assert.equal(esErrorDeChunk(new Error('Loading chunk 14 failed.')), true);
  assert.equal(esErrorDeChunk(new Error('Failed to fetch dynamically imported module: /assets/x.js')), true);
  const chunkErr = new Error('Something');
  chunkErr.name = 'ChunkLoadError';
  assert.equal(esErrorDeChunk(chunkErr), true);

  assert.equal(esErrorDeChunk(new ReferenceError('MessageCircle is not defined')), false);

  const ebSrc = fs.readFileSync(path.resolve('src/components/ErrorBoundary.jsx'), 'utf8');
  assert.match(ebSrc, /Reintentar/);
  assert.match(ebSrc, /Volver a Inicio/);
  assert.match(ebSrc, /Actualizar ahora/);

  const mainSrc = fs.readFileSync(path.resolve('src/main.jsx'), 'utf8');
  assert.match(mainSrc, /<ErrorBoundary[\s\S]*<App\s*\/>/);

  const appSrc = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8');
  assert.match(appSrc, /<ErrorBoundary[\s\S]*<UpgradePlanModal/);
});
