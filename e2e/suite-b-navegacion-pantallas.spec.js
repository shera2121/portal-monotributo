import { test, expect } from '@playwright/test';
import { buildBootstrapFixture } from './fixtures/coreBootstrapFixtures.js';
import {
  attachGlobalGuards,
  clickMainNav,
  loginConCuitYPin,
  mockCoreApiRoutes
} from './fixtures/e2eHelpers.js';

test.describe('Suite B — Navegación Exhaustiva de Pantallas, 3 Unidades, 3 Estados VEP y Modales', () => {
  test('B1) Recorrido completo: Inicio, 3 Unidades (Servicios/Comercio/Alquiler), Ventas (6 subtabs), Gastos, Extracto y Modales', async ({ page }) => {
    const fixture = buildBootstrapFixture({
      planCore: 'INTEGRAL',
      vepEstado: 'VEP_DISPONIBLE'
    });
    const guards = attachGlobalGuards(page, { planCore: 'INTEGRAL' });
    await mockCoreApiRoutes(page, fixture);

    await loginConCuitYPin(page);
    await expect(page.getByText('Tu plata')).toBeVisible();
    await guards.assertScreenClean('B1 Inicio');

    // Gastos Fijos modal desde Inicio
    await page.getByRole('button', { name: /Gastos fijos/i }).first().click();
    await expect(page.getByText(/Gastos fijos mensuales/i).first()).toBeVisible();
    await page.keyboard.press('Escape');

    // Ventas: recorrer las 3 unidades (Servicios -> Comercio -> Alquiler) y todas las subpestañas
    await clickMainNav(page, 'Ventas');
    await expect(page.getByText('Facturación y Ventas')).toBeVisible();

    for (const unidadLabel of ['Consultoría Digital', 'Kiosco Central', 'Depto Mitre 450']) {
      await page.getByRole('button', { name: new RegExp(unidadLabel, 'i') }).first().click();
      await guards.assertScreenClean(`B1 Unidad ${unidadLabel}`);
    }

    // Volver a Kiosco Central (Comercio) y recorrer las 6 subpestañas de Ventas
    await page.getByRole('button', { name: /Kiosco Central/i }).first().click();
    for (const subLabel of ['Caja Rápida', 'Factura C', 'Presupuestos', 'Clientes', 'Cobros', 'Historial']) {
      await page.getByRole('button', { name: subLabel, exact: true }).first().click();
      await guards.assertScreenClean(`B1 Ventas -> ${subLabel}`);
    }

    // Abrir detalle de factura emitida en Historial y verificar que NO haya 00001-00000001
    await expect(page.getByText('00002-00000016')).toBeVisible();
    await guards.assertScreenClean('B1 Historial Factura Real');

    // Gastos: carga (incluyendo selector de unidad con 🏠 Alquiler) + listado Mis gastos
    await clickMainNav(page, 'Gastos');
    await expect(page.getByText(/🏠\s*Depto Mitre 450/)).toBeVisible();
    await guards.assertScreenClean('B1 Gastos Cargar');
    await page.getByRole('button', { name: /Mis gastos/i }).click();
    await expect(page.getByText('Distribuidora del Norte')).toBeVisible();
    await guards.assertScreenClean('B1 Gastos Listado');

    // Subir extracto desde Inicio
    await clickMainNav(page, 'Inicio');
    await page.getByRole('button', { name: /Subir extracto Banco/i }).first().click();
    await expect(page.getByText(/Subir Extracto Bancario/i)).toBeVisible();
    await guards.assertScreenClean('B1 Subir Extracto');

    // Mi Monotributo -> Cuota / VEP (VEP_DISPONIBLE sin botón duplicado Descargar VEP PDF), Mis Topes y Mi Actividad
    await clickMainNav(page, 'Mi Monotributo');
    await expect(page.getByText(/VEP 01\/2027 listo para pagar/i).first()).toBeVisible();
    // Exactamente 1 botón "Descargar VEP PDF" (no duplicado)
    await expect(page.getByRole('button', { name: 'Descargar VEP PDF' })).toHaveCount(1);
    await guards.assertScreenClean('B1 Mi Monotributo Cuota VEP_DISPONIBLE');

    await page.getByRole('button', { name: 'Mis Topes' }).click();
    await guards.assertScreenClean('B1 Mi Monotributo Mis Topes');

    await page.getByRole('button', { name: 'Mi Actividad' }).click();
    await expect(page.getByText('Depto Mitre 450').first()).toBeVisible();
    await guards.assertScreenClean('B1 Mi Monotributo Mi Actividad');

    // Modal Asistente GR
    await page.getByRole('button', { name: /Abrir Asistente GR/i }).click();
    await expect(page.getByRole('dialog', { name: 'Asistente GR' })).toBeVisible();
    await page.keyboard.press('Escape');

    guards.assertZeroErrors();
  });

  test('B2) Mi Monotributo en estados SIN_VEP y PAGADO', async ({ page }) => {
    for (const vepEstado of ['SIN_VEP', 'PAGADO']) {
      const fixture = buildBootstrapFixture({ planCore: 'PLUS', vepEstado });
      const guards = attachGlobalGuards(page, { planCore: 'PLUS' });
      await mockCoreApiRoutes(page, fixture);

      await loginConCuitYPin(page);
      await clickMainNav(page, 'Mi Monotributo');
      if (vepEstado === 'SIN_VEP') {
        await expect(page.getByText(/Sin VEP 01\/2027 cargado/i)).toBeVisible();
      } else {
        await expect(page.getByText(/Cuota 01\/2027 pagada/i)).toBeVisible();
      }
      await guards.assertScreenClean(`B2 VEP ${vepEstado}`);
      guards.assertZeroErrors();

      // Limpiar sesión entre iteraciones
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
    }
  });

  test('B3) Gate Legal y Privacidad v2.1: aceptar sin error y persistir tras F5', async ({ page }) => {
    const fixture = buildBootstrapFixture({
      planCore: 'PLUS',
      consentimientoAceptado: false
    });
    const guards = attachGlobalGuards(page, { planCore: 'PLUS' });
    await mockCoreApiRoutes(page, fixture);

    await loginConCuitYPin(page);
    await expect(page.getByRole('heading', { name: 'Condiciones del Servicio' })).toBeVisible();
    await page.locator('input[type="checkbox"]').first().check();
    await page.getByRole('button', { name: /Aceptar y entrar a la app/i }).click();

    // Debe desbloquear sin error "El servidor no confirmó la vigencia del consentimiento v2.1."
    await expect(page.getByText('Tu plata')).toBeVisible();
    await expect(page.getByText(/El servidor no confirmó la vigencia/i)).toHaveCount(0);
    await guards.assertScreenClean('B3 Tras aceptar consentimiento');

    // Tras F5 no vuelve a pedir aceptación
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Tu plata')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Condiciones del Servicio' })).toHaveCount(0);
    await guards.assertScreenClean('B3 Tras F5 consentimiento persistido');

    guards.assertZeroErrors();
  });
});
