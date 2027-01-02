/**
 * Chequeo estático AST `no-undef` para todos los archivos `.js` y `.jsx` bajo `src/`.
 * Detecta componentes JSX, íconos y variables referenciadas sin importar/declarar
 * (ej. `ReferenceError: CheckCircle2 is not defined`) antes de que lleguen a producción.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import traverseModule from '@babel/traverse';

const traverse = traverseModule.default || traverseModule;

const KNOWN_GLOBALS = new Set([
  // JS built-ins
  'Array',
  'ArrayBuffer',
  'BigInt',
  'Boolean',
  'DataView',
  'Date',
  'Error',
  'EvalError',
  'Float32Array',
  'Float64Array',
  'Function',
  'Infinity',
  'Int8Array',
  'Int16Array',
  'Int32Array',
  'Intl',
  'JSON',
  'Map',
  'Math',
  'NaN',
  'Number',
  'Object',
  'Promise',
  'Proxy',
  'RangeError',
  'ReferenceError',
  'Reflect',
  'RegExp',
  'Set',
  'String',
  'Symbol',
  'SyntaxError',
  'TypeError',
  'URIError',
  'Uint8Array',
  'Uint8ClampedArray',
  'Uint16Array',
  'Uint32Array',
  'WeakMap',
  'WeakSet',
  'arguments',
  'decodeURI',
  'decodeURIComponent',
  'encodeURI',
  'encodeURIComponent',
  'escape',
  'eval',
  'globalThis',
  'isFinite',
  'isNaN',
  'parseFloat',
  'parseInt',
  'structuredClone',
  'undefined',
  'unescape',
  // Browser / Web APIs / PWA
  'AbortController',
  'AbortSignal',
  'Audio',
  'Blob',
  'BroadcastChannel',
  'CSS',
  'Cache',
  'Caches',
  'CanvasRenderingContext2D',
  'CustomEvent',
  'DOMException',
  'DOMParser',
  'Document',
  'Element',
  'Event',
  'EventTarget',
  'File',
  'FileList',
  'FileReader',
  'FormData',
  'HTMLElement',
  'Headers',
  'Image',
  'ImageBitmap',
  'IntersectionObserver',
  'MediaRecorder',
  'MutationObserver',
  'Notification',
  'Performance',
  'PublicKeyCredential',
  'ReadableStream',
  'Request',
  'ResizeObserver',
  'Response',
  'SpeechRecognition',
  'Storage',
  'TextDecoder',
  'TextEncoder',
  'URL',
  'URLSearchParams',
  'WebSocket',
  'Worker',
  'XMLHttpRequest',
  'alert',
  'atob',
  'btoa',
  'caches',
  'cancelAnimationFrame',
  'clearInterval',
  'clearTimeout',
  'clients',
  'confirm',
  'console',
  'createImageBitmap',
  'crypto',
  'document',
  'fetch',
  'history',
  'indexedDB',
  'localStorage',
  'location',
  'matchMedia',
  'navigator',
  'open',
  'performance',
  'print',
  'prompt',
  'queueMicrotask',
  'requestAnimationFrame',
  'screen',
  'self',
  'sessionStorage',
  'setInterval',
  'setTimeout',
  'window',
  // Node / Vite
  'Buffer',
  'process',
  'global',
  '__dirname',
  '__filename',
  // React classic/modern JSX
  'React',
]);

function walkSourceFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      walkSourceFiles(full, acc);
    } else if (/\.(jsx?|mjs)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

export function checkNoUndefInDirectory(srcDir) {
  const files = walkSourceFiles(srcDir);
  const errors = [];

  for (const filePath of files) {
    const code = fs.readFileSync(filePath, 'utf8');
    let ast;
    try {
      ast = parse(code, {
        sourceType: 'module',
        plugins: ['jsx', 'importMeta', 'topLevelAwait'],
      });
    } catch (err) {
      errors.push({
        file: path.relative(srcDir, filePath),
        line: err?.loc?.line || 0,
        column: err?.loc?.column || 0,
        name: '<PARSE_ERROR>',
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    const seen = new Set();

    const reportIfUndefined = (name, loc, scope) => {
      if (!name || KNOWN_GLOBALS.has(name)) return;
      if (scope.hasBinding(name)) return;
      const key = `${name}:${loc?.line || 0}`;
      if (seen.has(key)) return;
      seen.add(key);
      errors.push({
        file: path.relative(srcDir, filePath),
        line: loc?.line || 0,
        column: loc?.column || 0,
        name,
        message: `'${name}' is not defined`,
      });
    };

    traverse(ast, {
      ReferencedIdentifier(p) {
        // Ignorar nombres de propiedades no computadas, etiquetas, JSX attribute names, etc.
        if (p.parentPath.isJSXAttribute({ name: p.node })) return;
        if (p.parentPath.isJSXOpeningElement() || p.parentPath.isJSXClosingElement()) return;
        if (p.parentPath.isMemberExpression({ property: p.node, computed: false })) return;
        if (p.parentPath.isOptionalMemberExpression({ property: p.node, computed: false })) return;
        if (p.parentPath.isObjectProperty({ key: p.node, computed: false })) return;
        if (p.parentPath.isLabeledStatement({ label: p.node })) return;
        if (p.parentPath.isBreakStatement({ label: p.node })) return;
        if (p.parentPath.isContinueStatement({ label: p.node })) return;
        if (p.parentPath.isUnaryExpression({ operator: 'typeof' })) return;
        reportIfUndefined(p.node.name, p.node.loc?.start, p.scope);
      },
      JSXIdentifier(p) {
        // Solo verificar etiquetas JSX con inicial mayúscula (componentes React/íconos)
        const parent = p.parentPath;
        const isElementTag =
          (parent.isJSXOpeningElement({ name: p.node }) ||
            parent.isJSXClosingElement({ name: p.node })) &&
          /^[A-Z]/.test(p.node.name);
        const isMemberRoot =
          parent.isJSXMemberExpression({ object: p.node }) && /^[A-Z]/.test(p.node.name);
        if (isElementTag || isMemberRoot) {
          reportIfUndefined(p.node.name, p.node.loc?.start, p.scope);
        }
      },
    });
  }

  return { filesChecked: files.length, errors };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const srcDir = path.join(rootDir, 'src');
  const { filesChecked, errors } = checkNoUndefInDirectory(srcDir);
  if (errors.length > 0) {
    console.error(`[lint:undef] ❌ Se detectaron ${errors.length} referencia(s) no definida(s) en ${filesChecked} archivos:`);
    for (const e of errors) {
      console.error(`  - src/${e.file}:${e.line}:${e.column} -> ${e.message}`);
    }
    process.exit(1);
  }
  console.log(`[lint:undef] ✅ 0 referencias no definidas en ${filesChecked} archivos de src/.`);
}
