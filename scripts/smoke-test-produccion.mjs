#!/usr/bin/env node
/**
 * ============================================================================
 * SMOKE TEST INTEGRAL PRE-PRODUCCIÓN — GR ESTUDIO IMPOSITIVO DIGITAL
 * ============================================================================
 * Verifica de punta a punta el ecosistema Portal PWA (Vercel) + Backend Google
 * Apps Script sin dependencias externas (Node.js >= 18 con fetch nativo).
 *
 * Uso:
 *   node scripts/smoke-test-produccion.mjs
 *   node scripts/smoke-test-produccion.mjs --vercel-url=https://portal-de-autogestion-monotributo.vercel.app
 *   node scripts/smoke-test-produccion.mjs --write
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxsIZPA3SDAx9DtrXbS6Exfve7irSjNRDTGEeFIjFHhSv1gNWzfPXi_yqGZMtNMwIVQ/exec';
const DEFAULT_VERCEL_URL = 'https://portal-monotributo.vercel.app';
const TEST_CLIENT = {
  cuit: '20123456786',
  pinValido: '1234',
  pinInvalido: '9999',
  nombre: 'María Garcia'
};

function leerEnvLocal(rutaArchivo) {
  const vars = {};
  try {
    if (!fs.existsSync(rutaArchivo)) return vars;
    const contenido = fs.readFileSync(rutaArchivo, 'utf8');
    for (const lineaCruda of contenido.split(/\r?\n/)) {
      const linea = lineaCruda.trim();
      if (!linea || linea.startsWith('#')) continue;
      const idx = linea.indexOf('=');
      if (idx === -1) continue;
      const clave = linea.slice(0, idx).trim();
      let valor = linea.slice(idx + 1).trim();
      if (
        (valor.startsWith('"') && valor.endsWith('"')) ||
        (valor.startsWith("'") && valor.endsWith("'"))
      ) {
        valor = valor.slice(1, -1);
      }
      vars[clave] = valor;
    }
  } catch {
    // Ignorar errores de lectura de .env.local y usar fallback
  }
  return vars;
}

function parseArgs(argv) {
  let writeMode = false;
  let vercelUrl = '';
  let appsScriptUrl = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--write') {
      writeMode = true;
    } else if (arg.startsWith('--vercel-url=')) {
      vercelUrl = arg.slice('--vercel-url='.length).trim();
    } else if (arg === '--vercel-url' && argv[i + 1]) {
      vercelUrl = String(argv[i + 1]).trim();
      i += 1;
    } else if (arg.startsWith('--apps-script-url=')) {
      appsScriptUrl = arg.slice('--apps-script-url='.length).trim();
    } else if (arg === '--apps-script-url' && argv[i + 1]) {
      appsScriptUrl = String(argv[i + 1]).trim();
      i += 1;
    }
  }

  return { writeMode, vercelUrl, appsScriptUrl };
}

async function fetchConTimeout(url, options = {}, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function getPortalDataRequest(appsScriptUrl, cuit, pin) {
  const sep = appsScriptUrl.includes('?') ? '&' : '?';
  const query = new URLSearchParams({
    action: 'getPortalData',
    modo: 'login_cliente',
    cuit,
    pin,
    chat_id: pin
  });
  const res = await fetchConTimeout(`${appsScriptUrl}${sep}${query.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Respuesta no es JSON válido (HTTP ${res.status}): ${text.slice(0, 180)}`);
  }
  return { status: res.status, json, rawText: text };
}

async function postAppsScriptRequest(appsScriptUrl, action, cuit, pin, payload) {
  const res = await fetchConTimeout(appsScriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify({
      action,
      cuit,
      pin,
      payload
    })
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Respuesta POST no es JSON válido (HTTP ${res.status}): ${text.slice(0, 180)}`);
  }
  return { status: res.status, json, rawText: text };
}

function padRight(str, len) {
  const s = String(str);
  return s.length >= len ? s.slice(0, len) : s + ' '.repeat(len - s.length);
}

function padLeft(str, len) {
  const s = String(str);
  return s.length >= len ? s.slice(0, len) : ' '.repeat(len - s.length) + s;
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const envLocal = leerEnvLocal(path.join(PROJECT_ROOT, '.env.local'));

  const appsScriptUrl = (
    cli.appsScriptUrl ||
    process.env.VITE_APPS_SCRIPT_URL ||
    envLocal.VITE_APPS_SCRIPT_URL ||
    DEFAULT_APPS_SCRIPT_URL
  ).trim();

  const vercelUrl = (
    cli.vercelUrl ||
    process.env.VERCEL_URL_TARGET ||
    DEFAULT_VERCEL_URL
  )
    .trim()
    .replace(/\/+$/, '');

  console.log('============================================================================');
  console.log(' SMOKE TEST PRE-PRODUCCIÓN — PORTAL PWA + BACKEND APPS SCRIPT');
  console.log('============================================================================');
  console.log(`• Frontend Vercel : ${vercelUrl}`);
  console.log(`• Apps Script URL : ${appsScriptUrl}`);
  console.log(`• Cliente prueba  : ${TEST_CLIENT.nombre} (CUIT ${TEST_CLIENT.cuit})`);
  console.log(
    `• Modo ejecución  : ${
      cli.writeMode
        ? 'ESCRITURA E2E (--write activo: firma + revocación real)'
        : 'SEGURO (solo lectura y validación sin escritura)'
    }`
  );
  console.log('----------------------------------------------------------------------------\n');

  const resultados = [];
  const inicioGlobal = performance.now();

  async function ejecutarCaso(id, nombre, fn, { soloWrite = false } = {}) {
    if (soloWrite && !cli.writeMode) {
      resultados.push({
        id,
        nombre,
        estado: 'SKIP',
        ms: 0,
        detalle: 'Omitido en modo seguro (usar --write)'
      });
      console.log(`⏭️  [${id}] SKIP  (0 ms) — ${nombre} [usar --write]`);
      return;
    }

    const t0 = performance.now();
    try {
      const detalle = await fn();
      const ms = Math.round(performance.now() - t0);
      resultados.push({
        id,
        nombre,
        estado: 'PASS',
        ms,
        detalle: detalle || 'OK'
      });
      console.log(`✅ [${id}] PASS  (${ms} ms) — ${nombre}${detalle ? ` -> ${detalle}` : ''}`);
    } catch (err) {
      const ms = Math.round(performance.now() - t0);
      const msg = err?.message || String(err);
      resultados.push({
        id,
        nombre,
        estado: 'FAIL',
        ms,
        detalle: msg
      });
      console.error(`❌ [${id}] FAIL  (${ms} ms) — ${nombre} -> ${msg}`);
    }
  }

  // [T1] Salud del frontend en Vercel
  await ejecutarCaso('T1', 'Salud del frontend en Vercel', async () => {
    const res = await fetchConTimeout(vercelUrl, { method: 'GET' });
    const html = await res.text();
    if (res.status !== 200) {
      throw new Error(`Se esperaba HTTP 200 y devolvió HTTP ${res.status}`);
    }
    const parecePortal =
      /<html/i.test(html) &&
      (/id=["']root["']/i.test(html) || /GR Estudio|Monotributo/i.test(html));
    if (!parecePortal) {
      throw new Error('El HTML recibido no contiene la estructura esperada del Portal PWA.');
    }
    return `HTTP ${res.status} (${html.length} bytes HTML)`;
  });

  // [T2] Rechazo de credenciales inválidas
  await ejecutarCaso('T2', 'Rechazo de credenciales inválidas (PIN 9999)', async () => {
    const { status, json } = await getPortalDataRequest(
      appsScriptUrl,
      TEST_CLIENT.cuit,
      TEST_CLIENT.pinInvalido
    );
    if (status !== 200) {
      throw new Error(`HTTP inesperado: ${status}`);
    }
    const rechazado =
      (json && typeof json === 'object' && !Array.isArray(json) && json.ok === false) ||
      (Array.isArray(json) && json.length === 0);
    if (!rechazado || json?.ok !== false) {
      throw new Error(`Se esperaba ok: false y devolvió: ${JSON.stringify(json).slice(0, 160)}`);
    }
    return `ok: false (${json.error || 'credenciales rechazadas'})`;
  });

  // [T3] Lectura getPortalData (Versión 40)
  await ejecutarCaso('T3', 'Lectura getPortalData (María Garcia + Consentimiento v2.1)', async () => {
    const { status, json } = await getPortalDataRequest(
      appsScriptUrl,
      TEST_CLIENT.cuit,
      TEST_CLIENT.pinValido
    );
    if (status !== 200) {
      throw new Error(`Se esperaba HTTP 200 y devolvió HTTP ${status}`);
    }
    if (!json || json.ok !== true) {
      throw new Error(`Se esperaba ok: true y devolvió: ${JSON.stringify(json).slice(0, 180)}`);
    }
    if (!json.cliente || typeof json.cliente !== 'object' || !json.cliente.CUIT || !json.cliente.Cliente) {
      throw new Error('Falta objeto cliente completo en la respuesta.');
    }
    if (!json.consentimiento || typeof json.consentimiento !== 'object') {
      throw new Error('Falta objeto consentimiento en la respuesta.');
    }
    if (String(json.consentimiento.versionVigente) !== '2.1') {
      throw new Error(
        `versionVigente esperada "2.1", recibida "${json.consentimiento.versionVigente}"`
      );
    }
    return `Cliente="${json.cliente.Cliente}", estadoCons="${json.consentimiento.estado}", v=${json.consentimiento.versionVigente}`;
  });

  // [T4] Validación doPost sin escritura
  await ejecutarCaso('T4', 'Validación doPost sin escritura (confirmado: false)', async () => {
    const { status, json } = await postAppsScriptRequest(
      appsScriptUrl,
      'registrarConsentimiento',
      TEST_CLIENT.cuit,
      TEST_CLIENT.pinValido,
      {
        cuit: TEST_CLIENT.cuit,
        nombre: TEST_CLIENT.nombre,
        canal: 'Portal PWA',
        userAgent: 'SmokeTestPreProduccion/1.0',
        aceptoTerminos: true,
        aceptoPrivacidad: true,
        aceptoAutorizacion: false,
        confirmado: false
      }
    );
    if (status !== 200) {
      throw new Error(`Se esperaba HTTP 200 y devolvió HTTP ${status}`);
    }
    if (!json || json.ok !== false) {
      throw new Error(`Se esperaba ok: false y devolvió: ${JSON.stringify(json).slice(0, 180)}`);
    }
    const errTxt = String(json.error || '');
    if (!/3\s*documentos/i.test(errTxt) || !/2\.1/.test(errTxt)) {
      throw new Error(`Mensaje de validación inesperado: "${errTxt}"`);
    }
    return `ok: false ("${errTxt}")`;
  });

  // [T5] Firma real v2.1 (solo con --write)
  await ejecutarCaso(
    'T5',
    'Firma real v2.1 (registrarConsentimiento + PDF + SHA-256)',
    async () => {
      const { status, json } = await postAppsScriptRequest(
        appsScriptUrl,
        'registrarConsentimiento',
        TEST_CLIENT.cuit,
        TEST_CLIENT.pinValido,
        {
          cuit: TEST_CLIENT.cuit,
          nombre: TEST_CLIENT.nombre,
          canal: 'Portal PWA',
          userAgent: 'SmokeTestPreProduccion/1.0',
          versionTerminos: '2.1',
          versionPrivacidad: '2.1',
          aceptoTerminos: true,
          aceptoPrivacidad: true,
          aceptoAutorizacion: true,
          confirmado: true
        }
      );
      if (status !== 200 || !json || json.ok !== true) {
        throw new Error(`Fallo en registrarConsentimiento: ${JSON.stringify(json).slice(0, 200)}`);
      }
      const cons = json.consentimiento || {};
      const pdfUrl = String(cons.pdfUrl || json.pdfUrl || '').trim();
      const hashSha256 = String(cons.hashSha256 || json.hashSha256 || '').trim();
      if (!pdfUrl) {
        throw new Error('No se devolvió pdfUrl del Acuerdo Legal en Drive.');
      }
      if (!/^[a-f0-9]{64}$/i.test(hashSha256)) {
        throw new Error(`hashSha256 inválido (esperado 64 hex): "${hashSha256}"`);
      }
      return `SHA256=${hashSha256.slice(0, 12)}... | PDF=${pdfUrl}`;
    },
    { soloWrite: true }
  );

  // [T6] Consistencia post-firma (solo con --write)
  await ejecutarCaso(
    'T6',
    'Consistencia post-firma en getPortalData (ACEPTADO v2.1)',
    async () => {
      const { status, json } = await getPortalDataRequest(
        appsScriptUrl,
        TEST_CLIENT.cuit,
        TEST_CLIENT.pinValido
      );
      if (status !== 200 || !json || json.ok !== true) {
        throw new Error(`Error al releer getPortalData: HTTP ${status}`);
      }
      const c = json.consentimiento || {};
      if (c.aceptado !== true || c.requerido !== false || c.estado !== 'ACEPTADO') {
        throw new Error(`Estado inconsistente post-firma: ${JSON.stringify(c)}`);
      }
      return `aceptado=${c.aceptado}, requerido=${c.requerido}, estado=${c.estado}`;
    },
    { soloWrite: true }
  );

  // [T7] Revocación real (solo con --write)
  await ejecutarCaso(
    'T7',
    'Revocación real y bloqueo posterior (REVOCADO)',
    async () => {
      const { status, json } = await postAppsScriptRequest(
        appsScriptUrl,
        'revocarConsentimiento',
        TEST_CLIENT.cuit,
        TEST_CLIENT.pinValido,
        {
          cuit: TEST_CLIENT.cuit,
          canal: 'Portal PWA',
          userAgent: 'SmokeTestPreProduccion/1.0',
          motivo: 'Prueba integral pre-producción'
        }
      );
      if (status !== 200 || !json || json.ok !== true) {
        throw new Error(`Fallo en revocarConsentimiento: ${JSON.stringify(json).slice(0, 200)}`);
      }

      const check = await getPortalDataRequest(
        appsScriptUrl,
        TEST_CLIENT.cuit,
        TEST_CLIENT.pinValido
      );
      const c = check.json?.consentimiento || {};
      if (c.requerido !== true || c.estado !== 'REVOCADO') {
        throw new Error(`Estado inconsistente post-revocación: ${JSON.stringify(c)}`);
      }
      return `requerido=${c.requerido}, estado=${c.estado}`;
    },
    { soloWrite: true }
  );

  const totalMs = Math.round(performance.now() - inicioGlobal);
  const passCount = resultados.filter((r) => r.estado === 'PASS').length;
  const failCount = resultados.filter((r) => r.estado === 'FAIL').length;
  const skipCount = resultados.filter((r) => r.estado === 'SKIP').length;

  console.log('\n============================================================================');
  console.log(' TABLA RESUMEN DE VERIFICACIÓN');
  console.log('============================================================================');
  console.log(
    `${padRight('ID', 5)} | ${padRight('RESULTADO', 9)} | ${padLeft('TIEMPO', 9)} | ${padRight('PRUEBA', 50)}`
  );
  console.log('------+-----------+-----------+--------------------------------------------------');
  for (const r of resultados) {
    console.log(
      `${padRight(r.id, 5)} | ${padRight(r.estado, 9)} | ${padLeft(`${r.ms} ms`, 9)} | ${padRight(r.nombre, 50)}`
    );
  }
  console.log('----------------------------------------------------------------------------');
  console.log(
    `TOTAL: ${passCount} PASS | ${failCount} FAIL | ${skipCount} SKIP  •  Tiempo total: ${totalMs} ms`
  );
  console.log('============================================================================');

  process.exit(failCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Error fatal en smoke-test-produccion:', err);
  process.exit(1);
});
