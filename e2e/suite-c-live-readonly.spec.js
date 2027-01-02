import { test, expect } from '@playwright/test';
import {
  attachGlobalGuards,
  clickMainNav,
  loginConCuitYPin
} from './fixtures/e2eHelpers.js';

const LIVE_CUIT = process.env.PW_LIVE_CORE_CUIT || '';
const LIVE_PIN = process.env.PW_LIVE_CORE_PIN || '';
const LIVE_CORE_BASE = (process.env.PW_LIVE_CORE_URL || 'http://127.0.0.1:3005').replace(/\/+$/, '');

test.describe('Suite C — Smoke Test en Navegador Real (Solo Lectura contra CentroControlGR local + gr-estudio-core)', () => {
  test.skip(
    !LIVE_CUIT || !LIVE_PIN,
    'Suite C requiere PW_LIVE_CORE_CUIT y PW_LIVE_CORE_PIN para correr contra el servidor local de CentroControlGR'
  );

  test('C1) Login real solo lectura (20-11111111-2) -> HTTP 200 /bootstrap -> recorrido completo + F5 (0 errores, 0 GAS)', async ({ page }) => {
    const guards = attachGlobalGuards(page, { planCore: 'PLUS' });
    let bootstrapStatus = 0;

    // Redirigir llamadas a centro-contro-lgr.vercel.app hacia el servidor local de CentroControlGR
    await page.route('**/*', async (route) => {
      const req = route.request();
      const url = req.url();
      if (url.includes('script.google.com')) {
        return route.abort('blockedbyclient');
      }
      if (url.startsWith('https://centro-contro-lgr.vercel.app/api/')) {
        const localUrl = url.replace('https://centro-contro-lgr.vercel.app', LIVE_CORE_BASE);
        try {
          const upstreamRes = await page.request.fetch(localUrl, {
            method: req.method(),
            headers: req.headers(),
            data: req.postDataBuffer() || undefined
          });
          return await route.fulfill({ response: upstreamRes });
        } catch {
          return route.abort('aborted').catch(() => {});
        }
      }
      return route.continue();
    });

    page.on('response', (res) => {
      if (res.url().includes('/api/portal/core/bootstrap')) {
        bootstrapStatus = res.status();
      }
    });

    await loginConCuitYPin(page, { cuit: LIVE_CUIT, pin: LIVE_PIN });
    await expect(page.getByText('Tu plata')).toBeVisible({ timeout: 20_000 });
    expect(bootstrapStatus).toBe(200);
    await guards.assertScreenClean('C1 Live Inicio');

    // Recorrer Ventas y todas sus subpestañas visibles
    await clickMainNav(page, 'Ventas');
    await expect(page.getByText('Facturación y Ventas')).toBeVisible();
    for (const subLabel of ['Caja Rápida', 'Factura C', 'Presupuestos', 'Clientes', 'Cobros', 'Historial']) {
      const btn = page.getByRole('button', { name: subLabel, exact: true }).first();
      if (await btn.isVisible()) {
        await btn.click();
        await page.waitForTimeout(300);
        await guards.assertScreenClean(`C1 Live Ventas -> ${subLabel}`);
      }
    }

    // Recorrer Gastos
    await clickMainNav(page, 'Gastos');
    await page.waitForTimeout(300);
    await guards.assertScreenClean('C1 Live Gastos');

    // Recorrer Mi Monotributo
    await clickMainNav(page, 'Mi Monotributo');
    await page.waitForTimeout(300);
    await guards.assertScreenClean('C1 Live Mi Monotributo');

    // Apretar F5 y confirmar recarga limpia
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Tu plata')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    await guards.assertScreenClean('C1 Live Tras F5');

    guards.assertZeroErrors();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
});
