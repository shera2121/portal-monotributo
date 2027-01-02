import { test, expect } from '@playwright/test';
import { buildBootstrapFixture } from './fixtures/coreBootstrapFixtures.js';
import {
  attachGlobalGuards,
  clickMainNav,
  loginConCuitYPin,
  mockCoreApiRoutes
} from './fixtures/e2eHelpers.js';

test.describe('Suite A — Matriz de los 3 Planes + Override + Mora + Anti-destrabe F5', () => {
  test('A1) Plan Esencial: módulos habilitados/bloqueados + F5 sin destrabe momentáneo', async ({ page }) => {
    const fixture = buildBootstrapFixture({ planCore: 'ESENCIAL' });
    const guards = attachGlobalGuards(page, { planCore: 'ESENCIAL' });
    await mockCoreApiRoutes(page, fixture, { bootstrapDelayMs: 150 });

    await loginConCuitYPin(page);
    await expect(page.getByText('Tu plata')).toBeVisible();
    await guards.assertScreenClean('Esencial Inicio');

    // Semáforo bloqueado en Inicio (Plan Esencial)
    await expect(page.getByTestId('inicio-semaforo-locked')).toBeVisible();

    // Ventas -> Caja Rápida: Mercado Pago HABILITADO (sin candado ni banner de upgrade)
    await clickMainNav(page, 'Ventas');
    await expect(page.getByText('Facturación y Ventas')).toBeVisible();
    await expect(page.getByText('Conectar Mercado Pago')).toBeVisible();
    await expect(page.getByText(/Mejorar a Plan Esencial/i)).toHaveCount(0);
    await guards.assertScreenClean('Esencial Ventas Caja');

    // Gastos -> Cargar: muestra aviso de carga manual sin OCR (sin bloqueo total ni destrabe OCR)
    await clickMainNav(page, 'Gastos');
    await page.getByRole('button', { name: /Cargar gasto/i }).click();
    await expect(page.getByTestId('cargar-plan1-manual-notice')).toBeVisible();
    await guards.assertScreenClean('Esencial Cargar Gasto Manual');

    // Mi Monotributo -> Mis Topes (bloqueado) + F5 sin destrabe momentáneo
    await clickMainNav(page, 'Mi Monotributo');
    await page.getByRole('button', { name: 'Mis Topes' }).click();
    await expect(page.getByTestId('monotributo-semaforo-locked')).toBeVisible();

    // Recargar F5 y verificar fail-closed (nunca muestra el semáforo desbloqueado)
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Tu plata')).toBeVisible();
    await expect(page.getByTestId('inicio-semaforo-locked')).toBeVisible();

    guards.assertZeroErrors();
  });

  test('A2) Plan Plus: Mercado Pago habilitado sin candado ni banner Esencial, OCR 12/60, Semáforo y Constancias', async ({ page }) => {
    const fixture = buildBootstrapFixture({ planCore: 'PLUS' });
    const guards = attachGlobalGuards(page, { planCore: 'PLUS' });
    await mockCoreApiRoutes(page, fixture);

    await loginConCuitYPin(page);
    await expect(page.getByText('Tu plata')).toBeVisible();
    // Semáforo habilitado (no locked)
    await expect(page.getByTestId('inicio-semaforo-locked')).toHaveCount(0);
    await guards.assertScreenClean('Plus Inicio');

    // Ventas -> Caja Rápida: Mercado Pago 100% HABILITADO (0 candado, 0 "Mejorar a Plan Esencial")
    await clickMainNav(page, 'Ventas');
    await expect(page.getByText('Conectar Mercado Pago')).toBeVisible();
    await expect(page.getByText(/Mejorar a Plan Esencial/i)).toHaveCount(0);
    await expect(page.getByText(/Disponible desde Plan Esencial/i)).toHaveCount(0);
    await guards.assertScreenClean('Plus Ventas Caja');

    // Gastos -> Cargar: muestra contador OCR 12 / 60 usados este mes
    await clickMainNav(page, 'Gastos');
    await page.getByRole('button', { name: /Cargar gasto/i }).click();
    await expect(page.getByTestId('contador-gastos-ocr-mes')).toContainText('12 / 60');
    await guards.assertScreenClean('Plus Cargar Gasto OCR');

    // Mi Monotributo: Constancia vigente habilitada, Alertas DFE bloqueado (Exclusivo Plan Integral)
    await clickMainNav(page, 'Mi Monotributo');
    await expect(page.getByText('Constancia de Inscripción')).toBeVisible();
    await expect(page.getByTestId('monotributo-dfe-locked')).toBeVisible();
    await guards.assertScreenClean('Plus Mi Monotributo');

    guards.assertZeroErrors();
  });

  test('A3) Plan Plus con override desactivando MP muestra mensaje de override y JAMÁS "Mejorar a Plan Esencial"', async ({ page }) => {
    const fixture = buildBootstrapFixture({
      planCore: 'PLUS',
      overridesCamel: { habilitaMercadoPago: false }
    });
    const guards = attachGlobalGuards(page, { planCore: 'PLUS' });
    await mockCoreApiRoutes(page, fixture);

    await loginConCuitYPin(page);
    await clickMainNav(page, 'Ventas');
    await expect(page.getByText('Módulo desactivado para tu cuenta')).toBeVisible();
    await expect(page.getByText(/Mejorar a Plan Esencial/i)).toHaveCount(0);
    await expect(page.getByText(/Disponible desde Plan Esencial/i)).toHaveCount(0);
    await guards.assertScreenClean('Plus Override MP');

    guards.assertZeroErrors();
  });

  test('A4) Plan Integral: todos los 18+1 módulos habilitados (MP, DFE, Extractos, Semáforo) y 0 banners de upgrade', async ({ page }) => {
    const fixture = buildBootstrapFixture({ planCore: 'INTEGRAL' });
    const guards = attachGlobalGuards(page, { planCore: 'INTEGRAL' });
    await mockCoreApiRoutes(page, fixture);

    await loginConCuitYPin(page);
    await expect(page.getByText('Tu plata')).toBeVisible();
    await expect(page.getByTestId('inicio-semaforo-locked')).toHaveCount(0);
    await guards.assertScreenClean('Integral Inicio');

    await clickMainNav(page, 'Ventas');
    await page.getByRole('button', { name: 'Caja Rápida', exact: true }).first().click();
    await expect(page.getByText('Conectar Mercado Pago')).toBeVisible();
    await guards.assertScreenClean('Integral Ventas');

    await clickMainNav(page, 'Mi Monotributo');
    await expect(page.getByTestId('monotributo-dfe-locked')).toHaveCount(0);
    await expect(page.getByText('Aviso DFE recategorización')).toBeVisible();
    await guards.assertScreenClean('Integral Mi Monotributo');

    guards.assertZeroErrors();
  });

  test('A5) Mora SOLO_LECTURA_DIA_20: banner visible y bloqueo de escrituras en Gastos', async ({ page }) => {
    const fixture = buildBootstrapFixture({ planCore: 'PLUS', moraSoloLectura: true });
    const guards = attachGlobalGuards(page, { planCore: 'PLUS' });
    await mockCoreApiRoutes(page, fixture);

    await loginConCuitYPin(page);
    await expect(page.getByText(/modo solo lectura/i).first()).toBeVisible();
    await guards.assertScreenClean('Mora Inicio');

    await clickMainNav(page, 'Gastos');
    await page.getByRole('button', { name: /Cargar gasto/i }).click();
    await expect(page.getByTestId('cargar-bloqueado-mora')).toBeVisible();
    await guards.assertScreenClean('Mora Gastos Bloqueado');

    guards.assertZeroErrors();
  });
});
