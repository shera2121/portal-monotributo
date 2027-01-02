import { expect } from '@playwright/test';
import { TEST_CUIT, TEST_PIN } from './coreBootstrapFixtures.js';

const FORBIDDEN_DOM_PATTERNS = [
  /No pudimos mostrar esta sección/i,
  /\bis not defined\b/i,
  /Cannot read properties of/i,
  /\bNaN\b/,
  /\bundefined\b/,
  /00001-00000001/,
  /_Diseñada\.pdf/i
];

export function attachGlobalGuards(page, { planCore = 'PLUS', allow403Console = false } = {}) {
  const pageErrors = [];
  const consoleErrors = [];
  const gasRequests = [];
  const failedApiRequests = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err?.message || String(err));
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (allow403Console && /403|Failed to load resource.*403/i.test(txt)) return;
      consoleErrors.push(txt);
    }
  });

  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('script.google.com')) {
      gasRequests.push(`${req.method()} ${url}`);
    }
  });

  page.on('response', (res) => {
    const url = res.url();
    const status = res.status();
    if (url.includes('/api/') && status >= 400) {
      if (allow403Console && status === 403) return;
      failedApiRequests.push(`${status} ${res.request().method()} ${url}`);
    }
  });

  return {
    pageErrors,
    consoleErrors,
    gasRequests,
    failedApiRequests,
    async assertScreenClean(label = 'pantalla') {
      const bodyText = await page.locator('body').innerText();
      for (const pat of FORBIDDEN_DOM_PATTERNS) {
        expect(
          pat.test(bodyText),
          `[${label}] Texto prohibido detectado (${pat}):\n${bodyText.slice(0, 600)}`
        ).toBe(false);
      }

      if (planCore === 'PLUS') {
        expect(
          /Mejorar a Plan Esencial|Disponible desde Plan Esencial|pasate a Plan Esencial/i.test(
            bodyText
          ),
          `[${label}] Texto de downgrade a Plan Esencial detectado en Plan Plus`
        ).toBe(false);
      }
      if (planCore === 'INTEGRAL') {
        expect(
          /Mejorar a Plan Esencial|Disponible desde Plan Esencial|Mejorar a Plan Plus|Disponible desde Plan Plus/i.test(
            bodyText
          ),
          `[${label}] Texto de downgrade/upgrade incoherente detectado en Plan Integral`
        ).toBe(false);
      }
    },
    assertZeroErrors() {
      expect(pageErrors, `pageerror detectados: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(consoleErrors, `console.error detectados: ${consoleErrors.join(' | ')}`).toEqual([]);
      expect(gasRequests, `Llamadas residuales a script.google.com: ${gasRequests.join(' | ')}`).toEqual([]);
      expect(
        failedApiRequests,
        `Respuestas API >= 400 inesperadas: ${failedApiRequests.join(' | ')}`
      ).toEqual([]);
    }
  };
}

/**
 * Intercepta los endpoints de `CentroControlGR` usando el payload exacto de Core
 * y bloquea cualquier intento de llamar a `script.google.com`.
 */
export async function mockCoreApiRoutes(page, bootstrapPayload, options = {}) {
  let currentBootstrap = bootstrapPayload;
  const bootstrapDelayMs = Number(options.bootstrapDelayMs || 0);

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.includes('script.google.com')) {
      return route.abort('blockedbyclient');
    }

    if (url.includes('/api/portal/core/bootstrap')) {
      if (bootstrapDelayMs > 0) {
        await new Promise((r) => setTimeout(r, bootstrapDelayMs));
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(currentBootstrap)
      });
    }

    if (url.includes('/api/portal/core/estado')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(currentBootstrap.estado)
      });
    }

    if (url.includes('/api/portal/core/consentimiento')) {
      if (method === 'POST') {
        const body = req.postDataJSON?.() || {};
        const esRev = String(body.estado || '').toUpperCase() === 'REVOCADO';
        const nextConsent = esRev
          ? {
              requerido: true,
              aceptado: false,
              vigente: false,
              estado: 'REVOCADO',
              version: null,
              versionVigente: '2.1',
              versionAceptada: null,
              fecha: '2027-01-02T15:10:00Z',
              fechaAceptacion: null,
              fechaRevocacion: '2027-01-02T15:10:00Z',
              pdfUrl: null
            }
          : {
              requerido: false,
              aceptado: true,
              vigente: true,
              estado: 'ACEPTADO',
              version: '2.1',
              versionVigente: '2.1',
              versionAceptada: '2.1',
              fecha: '2027-01-02T15:05:00Z',
              fechaAceptacion: '2027-01-02T15:05:00Z',
              fechaRevocacion: null,
              pdfUrl: null
            };
        currentBootstrap = { ...currentBootstrap, consentimiento: nextConsent };
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            vigente: nextConsent.vigente,
            estado: nextConsent.estado,
            version: nextConsent.version,
            fecha: nextConsent.fecha,
            consentimiento: nextConsent
          })
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          vigente: currentBootstrap.consentimiento.vigente,
          estado: currentBootstrap.consentimiento.estado,
          version: currentBootstrap.consentimiento.version,
          fecha: currentBootstrap.consentimiento.fecha,
          consentimiento: currentBootstrap.consentimiento
        })
      });
    }

    if (url.includes('/api/portal/core/pedidos/') && url.includes('/pdf')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        headers: {
          'Content-Disposition': 'attachment; filename="Factura_C_00002-00000016.pdf"'
        },
        body: Buffer.from('%PDF-1.4\n%%EOF')
      });
    }

    if (url.includes('/api/portal/core/pedidos')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, pedidos: currentBootstrap.pedidos || [] })
      });
    }

    if (url.includes('/api/portal/core/gastos')) {
      if (method === 'POST') {
        const body = req.postDataJSON?.() || {};
        const nuevo = {
          id: `gasto-${Date.now()}`,
          cliente_cuit: TEST_CUIT,
          origen: body.origen || 'MANUAL',
          fecha: body.fecha || '2027-01-02',
          periodo: '2027-01',
          numero_comprobante: body.numero_comprobante || null,
          proveedor: body.proveedor || 'Proveedor Manual',
          categoria: body.categoria || 'Gastos operativos',
          imputacion: 'GASTO_NEGOCIO',
          importe: Number(body.importe || 0),
          consume_cuota_ocr: false,
          estado: 'ACTIVO',
          pdf_url: null
        };
        currentBootstrap = {
          ...currentBootstrap,
          gastos: [nuevo, ...(currentBootstrap.gastos || [])]
        };
        return route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, gasto: nuevo, cupo_ocr: currentBootstrap.cupo_ocr })
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          gastos: currentBootstrap.gastos || [],
          totales: currentBootstrap.gastos_totales,
          cupo_ocr: currentBootstrap.cupo_ocr
        })
      });
    }

    if (url.includes('/api/portal/core/caja')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          movimientos: currentBootstrap.caja || [],
          resumen: currentBootstrap.caja_resumen
        })
      });
    }

    if (url.includes('/api/portal/core/unidades')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          unidades: currentBootstrap.unidades || [],
          ...currentBootstrap.unidades_meta
        })
      });
    }

    if (url.includes('/api/portal/core/documentos/') && url.includes('/archivo')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        headers: {
          'Content-Disposition': 'attachment; filename="VEP_01_2027.pdf"'
        },
        body: Buffer.from('%PDF-1.4\n%%EOF')
      });
    }

    if (url.includes('/api/portal/core/documentos')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(currentBootstrap.documentos || { ok: true })
      });
    }

    if (url.includes('/api/portal/core/asistente')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          origen: 'ia',
          modelo: 'gemini-3.5-flash-lite',
          titulo: 'Asistente GR',
          texto: 'Tu cuota y topes se encuentran al día según GR Estudio Core.',
          kbCargada: true,
          derivarEstudio: false,
          recomendarWhatsApp: false
        })
      });
    }

    if (url.includes('/api/portal/facturas/drafts')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, drafts: [] })
      });
    }

    if (url.includes('/api/portal/facturas/queue')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, queue: [] })
      });
    }

    if (url.includes('/api/portal/facturas/history')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, comprobantes: [], ultimaImportacion: null })
      });
    }

    if (url.includes('/api/mp/status')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, connected: false, sandbox: true })
      });
    }

    return route.continue();
  });

  return {
    setBootstrap(next) {
      currentBootstrap = next;
    }
  };
}

export async function loginConCuitYPin(page, { cuit = TEST_CUIT, pin = TEST_PIN } = {}) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#login-cuit').waitFor({ state: 'visible' });
  await page.locator('#login-cuit').fill(cuit);
  await page.locator('#login-pin').fill(pin);
  const privacyCheckbox = page.locator('form input[type="checkbox"]').first();
  if (await privacyCheckbox.isVisible()) {
    await privacyCheckbox.check();
  }
  await page.locator('form button[type="submit"]').click();
}

export async function clickMainNav(page, label) {
  const desktopNav = page.locator('header nav button', { hasText: label }).first();
  if (await desktopNav.isVisible()) {
    await desktopNav.click();
    return;
  }
  await page.locator('nav button', { hasText: label }).first().click();
}
