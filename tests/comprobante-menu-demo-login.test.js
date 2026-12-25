import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const leer = (rel) =>
  fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

test('ComprobanteActionMenu: usa createPortal, 4 opciones diferenciadas y oculta Anular en NC C', () => {
  const src = leer('src/components/ComprobanteActionMenu.jsx');

  // Portal sin recortes de overflow
  assert.match(src, /createPortal\(/);
  assert.match(src, /document\.body/);

  // Disparador unificado según tipo
  assert.match(src, /Ver comprobante/);
  assert.match(src, /Ver factura/);

  // 4 opciones claramente diferenciadas
  assert.match(src, /Eye/);
  assert.match(src, /#0F4C5C/);
  assert.match(src, /<span>Ver<\/span>/);
  assert.match(src, /Download/);
  assert.match(src, /<span>Descargar<\/span>/);
  assert.match(src, /MessageCircle/);
  assert.match(src, /text-emerald-600/);
  assert.match(src, /<span>Compartir<\/span>/);
  assert.match(src, /Ban/);
  assert.match(src, /text-red-700/);
  assert.match(src, /<span[^>]*>Anular<\/span>/);

  // Anular solo visible cuando NO es Nota de Crédito C y deshabilitado si ya anulada o pedida
  assert.match(src, /\{!esNc && \(/);
  assert.match(src, /estaAnulada \|\| anulacionPedida \|\| !puedeAnular/);
  assert.match(src, /Ya anulada · NC C/);

  // Cierra con Escape y clic afuera
  assert.match(src, /Escape/);
  assert.match(src, /mousedown/);
});

test('ComprobantePreviewModal: vista previa visual in-app con concepto, importe, CAE y Vto CAE sin auto-descarga', () => {
  const src = leer('src/components/ComprobantePreviewModal.jsx');
  assert.match(src, /createPortal\(/);
  assert.match(src, /Concepto \/ Detalle/);
  assert.match(src, /Importe total:/);
  assert.match(src, /CAE:/);
  assert.match(src, /Vencimiento CAE:/);
  assert.match(src, /Anulada · NC C/);
  assert.doesNotMatch(src, /descargarBlob\(/);
  assert.doesNotMatch(src, /generarComprobantePDF\(/);
});

test('Integración unificada en FacturarTab, HistorialTab y MercadoPagoCajaCard', () => {
  const facturar = leer('src/components/FacturarTab.jsx');
  assert.match(facturar, /ComprobanteActionMenu/);
  assert.match(facturar, /ComprobantePreviewModal/);
  assert.doesNotMatch(facturar, /¿Te equivocaste en una factura\? Anularla \(Nota de Crédito C\)/);
  assert.doesNotMatch(facturar, /¿Te equivocaste en algo\? Anular esta factura/);
  assert.doesNotMatch(facturar, /Ver \/ Descargar PDF/);

  const historial = leer('src/components/HistorialTab.jsx');
  assert.match(historial, /ComprobanteActionMenu/);
  assert.match(historial, /ComprobantePreviewModal/);
  assert.match(historial, /esVentaEmitida/);
  assert.doesNotMatch(historial, /¿Te equivocaste en algo\? Anular esta factura/);
  assert.match(historial, /Anulada.*· NC C/);

  const mpCard = leer('src/components/MercadoPagoCajaCard.jsx');
  assert.match(mpCard, /ComprobanteActionMenu/);
  assert.match(mpCard, /ComprobantePreviewModal/);
  assert.match(mpCard, /onAnularFacturaMp\?\.\(resuelto\.factura, cobro\)/);
  assert.match(mpCard, /Devolver a pendientes/);
  assert.match(mpCard, /Anulada · NC C/);
});

test('LoginScreen: botón naranja Probar Demo en primera línea y exclusivo para Monotributistas', () => {
  const login = leer('src/components/LoginScreen.jsx');
  const idxBotonDemo = login.indexOf('Probar Demo');
  const idxAccesoClientes = login.indexOf('Acceso de Clientes');
  const idxInputCuit = login.indexOf('id="login-cuit"');

  assert.ok(idxBotonDemo > 0, 'Debe existir el botón Probar Demo');
  assert.ok(idxAccesoClientes > idxBotonDemo, 'Probar Demo debe estar arriba de Acceso de Clientes');
  assert.ok(idxInputCuit > idxBotonDemo, 'Probar Demo debe estar arriba del input de CUIT');
  assert.match(login, /bg-\[#E36414\]/);
  assert.match(login, /Monotributistas/i);
  assert.doesNotMatch(login, /Probar Modo Demo/);
});

test('App.jsx: soporte ?demo=1, limpieza al salir y no-regresión de gr_portal_demo_session_v1', () => {
  const app = leer('src/App.jsx');
  assert.match(app, /params\.get\('demo'\)/);
  assert.match(app, /if \(parametrosUrl\.demoParam\)/);
  assert.match(app, /limpiarParametroDemoUrl/);
  assert.match(app, /window\.history\.replaceState/);
  assert.match(app, /desactivarSesionDemoSessionStorage\(\)/);
  assert.match(app, /limpiarCacheDemoResidual\(\)/);
});
