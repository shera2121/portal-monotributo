import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lucideIcons from 'lucide-react';

import {
  ESTADOS_PRESUPUESTO,
  MENSAJE_CORTE_CONEXION_ARCA,
  MENSAJE_CUIT_INVALIDO,
  MENSAJE_EXITO_AUTOMATICO,
  MENSAJE_EXITO_MANUAL,
  MENSAJE_PRESUPUESTO_EXTRA_FISCAL,
  MENSAJE_TOPE_CF_COTIDIANO,
  calcularEstadoPresupuestoEfectivo,
  clasificarErrorEmisionArca,
  construirVentaDesdePresupuesto,
  crearControlEnvioUnico,
  extraerLocalidadProvincia,
  formatearCondicionIvaCotidiana,
  puedeOperarPresupuesto,
  reconciliarPresupuestosConVentas,
  resolverModalidadFacturacion,
  traducirErrorArcaCotidiano,
  validarReceptorCotidiano
} from '../src/utils/flujoComercial.js';
import {
  ESTADOS_FISCALES,
  agregarMovimientoCuaderno,
  editarMovimientoCuaderno,
  eliminarMovimientoCuaderno,
  filtrarVentasAgrupablesDia,
  leerMovimientosCuaderno,
  liberarMovimientoFacturaPedida,
  marcarMovimientosFacturados,
  marcarMovimientosFacturaPedida,
  reconciliarMovimientosConVentasArca
} from '../src/utils/cuadernoVentas.js';
import {
  actualizarPresupuestoCliente,
  guardarPresupuestoCliente,
  leerPresupuestosCliente
} from '../src/utils/marcaDiseno.js';
import { calcularResumenFinancieroInicio } from '../src/utils/resumenFinancieroInicio.js';
import {
  leerContactosManuales,
  upsertContactoManual
} from '../src/utils/agendaClientes.js';
import { consultarReceptorArca } from '../src/services/api.js';
import { isFeatureEnabled, resolvePlanConfig } from '../src/utils/planFeatures.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function leerArchivoRel(...parts) {
  return fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
}

function instalarLocalStorageMock() {
  const store = new Map();
  const mock = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
  globalThis.window = globalThis.window || {};
  globalThis.localStorage = mock;
  globalThis.window.localStorage = mock;
  return store;
}

function extraerImportsLucide(src) {
  const match = src.match(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
    .filter(Boolean);
}

// ============================================================================
// 1. MODO AUTOMÁTICO (Emisión directa ARCA, anti-doble-clic, red y Plan B)
// ============================================================================
test('Modo Automático: badge cotidiano, freno COLA_ESTUDIO y guard anti-doble-clic', () => {
  const auto = resolverModalidadFacturacion({
    arcaModo: 'PROD',
    facturacionAutomatica: true,
    Modalidad_ARCA: 'AUTOMATICO_WS'
  });
  assert.equal(auto.esAutomatico, true);
  assert.equal(auto.badgeTitulo, 'Emisión directa en ARCA');
  assert.equal(auto.badgeSubtitulo, 'Tu factura sale oficial en el momento');
  assert.equal(auto.textoEnviando, 'Enviando a ARCA...');

  // Si el freno global está en COLA_ESTUDIO, nunca emite automático
  const frenado = resolverModalidadFacturacion({
    arcaModo: 'COLA_ESTUDIO',
    facturacionAutomatica: true,
    Modalidad_ARCA: 'AUTOMATICO_WS'
  });
  assert.equal(frenado.esAutomatico, false);
  assert.equal(frenado.badgeTitulo, 'Pedido al Estudio');

  // Guard síncrono anti-doble-clic
  const ctrl = crearControlEnvioUnico();
  const primero = ctrl.iniciar({ presupuestoId: 'PRES-1' });
  assert.equal(primero.permitido, true);
  assert.match(primero.requestId, /^REQ-PRE-/);
  const segundo = ctrl.iniciar({ presupuestoId: 'PRES-1' });
  assert.equal(segundo.permitido, false);
  assert.equal(segundo.requestId, primero.requestId);
  ctrl.finalizar();
  const tercero = ctrl.iniciar({ presupuestoId: 'PRES-1' });
  assert.equal(tercero.permitido, true);
  assert.notEqual(tercero.requestId, primero.requestId);
});

test('Modo Automático: timeout/corte de red NO permite reintento ciego ni auto-fallback', () => {
  const timeoutErr = new Error('La lectura demoró más de 45 segundos.');
  timeoutErr.isTimeoutOrNetworkUncertainty = true;
  const clasifRed = clasificarErrorEmisionArca(timeoutErr, { esModoAutomatico: true });
  assert.equal(clasifRed.tipo, 'INCERTIDUMBRE_RED');
  assert.equal(clasifRed.permitirReintentoDirecto, false);
  assert.equal(clasifRed.permitirDerivarEstudio, false);
  assert.equal(clasifRed.mensajeUsuario, MENSAJE_CORTE_CONEXION_ARCA);

  // Error confirmado sin CAE (ej. WSAA / punto de venta) SÍ permite Reintentar + Pedírsela al Estudio
  const errArca = new Error('ARCA rechazó la emisión automática: WSAA token expirado');
  errArca.fromServerOkFalse = true;
  errArca.confirmadoSinEmision = true;
  const clasifArca = clasificarErrorEmisionArca(errArca, { esModoAutomatico: true });
  assert.equal(clasifArca.tipo, 'ERROR_CONFIRMADO_SIN_EMISION');
  assert.equal(clasifArca.permitirReintentoDirecto, true);
  assert.equal(clasifArca.permitirDerivarEstudio, true);
  assert.match(clasifArca.mensajeUsuario, /permiso de acceso/i);

  assert.match(traducirErrorArcaCotidiano('Certificado digital vencido'), /certificado digital/i);
  assert.match(traducirErrorArcaCotidiano('PtoVta 0003 no habilitado'), /punto de venta/i);
});

test('Modo Automático: Plan B "Pedírsela al Estudio" y deduplicación requestId cableados en App.jsx y Bot 1', () => {
  const appSrc = leerArchivoRel('src', 'App.jsx');
  assert.match(appSrc, /derivaAEstudioManual/);
  assert.match(appSrc, /forzarColaManual/);
  assert.match(appSrc, /verificacionBiometrica !== true/);

  const facturarSrc = leerArchivoRel('src', 'components', 'FacturarTab.jsx');
  assert.match(facturarSrc, /handleDerivarAEstudioPlanB/);
  assert.match(facturarSrc, /Pedírsela al Estudio/);
  assert.match(facturarSrc, /Revisar mi historial antes de reintentar/);
  assert.match(facturarSrc, /MENSAJE_EXITO_AUTOMATICO/);
  assert.match(facturarSrc, /Enviar factura por WhatsApp/);

  const bot1Path = 'E:\\CentroControlGR\\gas-bot-comprobantes\\Código.js';
  if (fs.existsSync(bot1Path)) {
    const bot1Src = fs.readFileSync(bot1Path, 'utf8');
    assert.match(bot1Src, /forzarColaManualPwa/);
    assert.match(bot1Src, /requestIdPwa/);
    assert.match(bot1Src, /duplicadoEvitado/);
    assert.match(bot1Src, /configCli\.esAutomatico && !forzarColaManualPwa/);
    assert.match(bot1Src, /requestIdPwa \+ '-MANUAL'/);
    assert.match(bot1Src, /estPrevCancelado/);
  }
});

test('Chequeos pre-despliegue: lote agrupado + planConfig, seña sin doble conteo y destrabe de FACTURA_PEDIDA', () => {
  instalarLocalStorageMock();
  const cuit = '20304050601';

  // 1. Lote agrupado del día (3 movimientos): todos pasan juntos a FACTURA_PEDIDA y luego a FACTURADO_ARCA
  const { nuevo: m1 } = agregarMovimientoCuaderno(cuit, {
    id: 'LOTE-1', fecha: '2026-12-21', importe: 10000, medioCobro: 'Efectivo', detalle: 'Venta A'
  });
  const { nuevo: m2 } = agregarMovimientoCuaderno(cuit, {
    id: 'LOTE-2', fecha: '2026-12-21', importe: 15000, medioCobro: 'Transferencia / QR', detalle: 'Venta B'
  });
  const { nuevo: m3 } = agregarMovimientoCuaderno(cuit, {
    id: 'LOTE-3', fecha: '2026-12-21', importe: 5000, medioCobro: 'Tarjeta', detalle: 'Venta C'
  });
  const loteIds = [m1.id, m2.id, m3.id];

  const enCola = marcarMovimientosFacturaPedida(cuit, loteIds, { solicitudRef: 'REQ-LOTE-1' });
  assert.equal(enCola.filter((m) => loteIds.includes(m.id) && m.estadoFiscal === ESTADOS_FISCALES.FACTURA_PEDIDA).length, 3);

  const facturados = marcarMovimientosFacturados(cuit, loteIds, { numeroComprobante: '00001-00000090', cae: '74000000000090' });
  assert.equal(facturados.filter((m) => loteIds.includes(m.id) && m.estadoFiscal === ESTADOS_FISCALES.FACTURADO_ARCA).length, 3);

  // Nunca destraba un movimiento ya FACTURADO_ARCA
  const noDestrabaArca = liberarMovimientoFacturaPedida(cuit, m1.id);
  assert.equal(noDestrabaArca.ok, false);
  assert.equal(noDestrabaArca.bloqueadoArca, true);

  // habilitaCuadernoCaja y habilitaAgruparVentasDia obedecen a planConfig
  const cfgSinCaja = resolvePlanConfig({ planConfig: { codigoPlan: 'X1', habilitaCuadernoCaja: false, habilitaAgruparVentasDia: false } });
  const cfgConCaja = resolvePlanConfig({ planConfig: { codigoPlan: 'X2', habilitaCuadernoCaja: true, habilitaAgruparVentasDia: true } });
  assert.equal(isFeatureEnabled(cfgSinCaja, 'habilitaCuadernoCaja'), false);
  assert.equal(isFeatureEnabled(cfgSinCaja, 'habilitaAgruparVentasDia'), false);
  assert.equal(isFeatureEnabled(cfgConCaja, 'habilitaCuadernoCaja'), true);
  assert.equal(isFeatureEnabled(cfgConCaja, 'habilitaAgruparVentasDia'), true);

  // 2. Seña parcial (esSena: true) de $100.000 aún en ANOTADO_CUADERNO + Factura total $200.000 -> cero doble conteo
  const { nuevo: senaMov } = agregarMovimientoCuaderno(cuit, {
    id: 'SENA-1',
    fecha: '2026-12-21',
    importe: 100000,
    medioCobro: 'Transferencia / QR',
    detalle: 'Seña Presupuesto P-0001-00000200',
    presupuestoOrigenId: 'PRES-200',
    presupuestoOrigenNumero: 'P-0001-00000200',
    esSena: true
  });
  const resumenConSena = calcularResumenFinancieroInicio({
    cliente: { CUIT: cuit },
    periodo: '2026-12',
    ventas: [
      {
        id: 'FAC-TOT-200',
        fecha: '2026-12-21',
        tipoComprobante: 'Factura C',
        importe: 200000,
        medioCobro: 'Transferencia / QR',
        estado: 'Emitida',
        cae: '75222333444555',
        estadoPago: 'Cobrada',
        observacion: 'Según [Presup:P-0001-00000200]'
      }
    ],
    movimientosCuaderno: [senaMov]
  });
  assert.equal(resumenConSena.totalCobradoMes, 200000);

  // 3. Pedido manual cancelado/rechazado sin CAE -> destrabe manual Y automático
  const { nuevo: movCancelable } = agregarMovimientoCuaderno(cuit, {
    id: 'CANCEL-1', fecha: '2026-12-21', importe: 40000, medioCobro: 'Efectivo', detalle: 'Pedido cancelado'
  });
  marcarMovimientosFacturaPedida(cuit, [movCancelable.id], { solicitudRef: 'REQ-CANCEL-1' });
  const manualUnlock = liberarMovimientoFacturaPedida(cuit, movCancelable.id);
  assert.equal(manualUnlock.ok, true);
  assert.equal(manualUnlock.movimiento.estadoFiscal, ESTADOS_FISCALES.ANOTADO_CUADERNO);

  // Auto-destrabe por reconciliación cuando el backend marca Cancelada/Rechazada sin CAE
  marcarMovimientosFacturaPedida(cuit, [movCancelable.id], { solicitudRef: 'REQ-CANCEL-2' });
  const autoUnlock = reconciliarMovimientosConVentasArca(cuit, [
    {
      id: 'SOL-CANCEL-2',
      fecha: '2026-12-21',
      importe: 40000,
      estado: 'Rechazada',
      cae: '',
      observacion: '[ReqID:REQ-CANCEL-2]'
    }
  ]);
  assert.equal(autoUnlock.cambios, 1);
  assert.equal(
    autoUnlock.movimientos.find((m) => m.id === movCancelable.id).estadoFiscal,
    ESTADOS_FISCALES.ANOTADO_CUADERNO
  );

  // Auto-destrabe en presupuesto
  const presCancel = {
    id: 'PRES-C',
    numero: 'P-0001-00000300',
    fecha: '2026-12-21',
    validezDias: 15,
    estado: ESTADOS_PRESUPUESTO.FACTURA_PEDIDA,
    ventaVinculadaId: 'CANCEL-1',
    receptor: { nombre: 'Cliente Cancel' },
    total: 40000
  };
  const recPresCancel = reconciliarPresupuestosConVentas([presCancel], [
    {
      id: 'SOL-C-300',
      fecha: '2026-12-21',
      importe: 40000,
      estado: 'Cancelada',
      cae: '',
      observacion: '[Presup:P-0001-00000300]'
    }
  ]);
  assert.equal(recPresCancel.cambios.length, 1);
  assert.equal(recPresCancel.actualizados[0].estado, ESTADOS_PRESUPUESTO.APROBADO);
  assert.equal(recPresCancel.cambios[0].destrabado, true);
});

// ============================================================================
// 2. MODO MANUAL (Cola de Estudio, FACTURA_PEDIDA, sin duplicados ni doble conteo)
// ============================================================================
test('Modo Manual: FACTURA_PEDIDA bloquea duplicados, reconcilia a Facturado y NO duplica en resumen', () => {
  instalarLocalStorageMock();
  const cuit = '20304050601';

  const { nuevo: venta } = agregarMovimientoCuaderno(cuit, {
    id: 'VTA-MANUAL-1',
    fecha: '2026-12-20',
    importe: 85000,
    medioCobro: 'Transferencia / QR',
    detalle: 'Servicio mantenimiento web',
    clienteNombre: 'Panadería Norte',
    presupuestoOrigenId: 'PRES-99',
    presupuestoOrigenNumero: 'P-0001-00000099'
  });
  assert.equal(venta.estadoFiscal, ESTADOS_FISCALES.ANOTADO_CUADERNO);

  // Marcar como factura pedida al estudio
  const movsPedida = marcarMovimientosFacturaPedida(cuit, [venta.id], {
    solicitudRef: 'REQ-VTA-MANUAL-1',
    presupuestoOrigenId: 'PRES-99'
  });
  assert.equal(movsPedida[0].estadoFiscal, ESTADOS_FISCALES.FACTURA_PEDIDA);

  // Bloquea edición, eliminación y agrupación en factura diaria
  const editRes = editarMovimientoCuaderno(cuit, venta.id, { importe: 90000 });
  assert.equal(editRes.ok, false);
  assert.equal(editRes.bloqueadoFacturaPedida, true);

  const delRes = eliminarMovimientoCuaderno(cuit, venta.id);
  assert.equal(delRes.ok, false);
  assert.equal(delRes.bloqueadoFacturaPedida, true);

  const agrupables = filtrarVentasAgrupablesDia(movsPedida, { fechaISO: '2026-12-20' });
  assert.equal(agrupables.length, 0);

  // Resumen financiero no duplica una venta que ya está FACTURA_PEDIDA + figura en ventas backend
  const resumen = calcularResumenFinancieroInicio({
    cliente: { CUIT: cuit },
    periodo: '2026-12',
    ventas: [
      {
        id: 'SOL-1',
        fecha: '2026-12-20',
        tipoComprobante: 'Factura C',
        importe: 85000,
        medioCobro: 'Transferencia / QR',
        estado: 'Solicitada',
        estadoPago: 'Cobrada'
      }
    ],
    movimientosCuaderno: movsPedida
  });
  assert.equal(resumen.totalCobradoMes, 85000);

  // Cuando el estudio emite la factura en ARCA, se reconcilia sola a FACTURADO_ARCA
  const { movimientos: reconciliados, cambios } = reconciliarMovimientosConVentasArca(cuit, [
    {
      id: 'FAC-10',
      fecha: '2026-12-20',
      importe: 85000,
      receptorNombre: 'Panadería Norte',
      numeroComprobante: '00001-00000042',
      cae: '74123456789012',
      estado: 'Emitida',
      observacion: 'Desde [Presup:P-0001-00000099]'
    }
  ]);
  assert.equal(cambios, 1);
  assert.equal(reconciliados[0].estadoFiscal, ESTADOS_FISCALES.FACTURADO_ARCA);
  assert.equal(reconciliados[0].numeroComprobante, '00001-00000042');
  assert.equal(reconciliados[0].cae, '74123456789012');
});

// ============================================================================
// 3. CIRCUITO COMPLETO + REGLAS FISCALES (Presupuesto -> Venta/Seña -> Factura)
// ============================================================================
test('Circuito completo: Presupuesto extra-fiscal -> Seña/Venta -> Factura pedida -> Facturado', () => {
  instalarLocalStorageMock();
  const cuit = '20304050601';

  const pres = {
    id: 'PRES-77',
    numero: 'P-0001-00000077',
    fecha: '2026-12-10',
    validezDias: 15,
    estado: ESTADOS_PRESUPUESTO.ENVIADO,
    receptor: {
      nombre: 'Comercio del Valle SRL',
      documento: '30711223343',
      domicilio: 'Av. Belgrano 100, Salta, Salta',
      condicionIvaReceptorId: 1,
      condicionIvaDescripcion: 'IVA Responsable Inscripto'
    },
    items: [{ descripcion: 'Tablero eléctrico', cantidad: 1, precioUnitario: 200000 }],
    total: 200000
  };
  guardarPresupuestoCliente(cuit, pres);

  // Vencido automático si pasaron más de 15 días
  assert.equal(calcularEstadoPresupuestoEfectivo(pres, '2026-12-30'), ESTADOS_PRESUPUESTO.VENCIDO);
  assert.equal(calcularEstadoPresupuestoEfectivo(pres, '2026-12-20'), ESTADOS_PRESUPUESTO.ENVIADO);

  // Aprobar y anotar seña (50%)
  const ventaSena = construirVentaDesdePresupuesto(pres, {
    medioCobro: 'Transferencia / QR',
    esSena: true,
    importeSena: 100000,
    fecha: '2026-12-12'
  });
  assert.equal(ventaSena.importe, 100000);
  assert.equal(ventaSena.presupuestoOrigenId, 'PRES-77');
  assert.equal(ventaSena.presupuestoOrigenNumero, 'P-0001-00000077');
  assert.equal(ventaSena.esSena, true);
  assert.equal(ventaSena.condicionIvaReceptorId, 1);

  // Pasar a "Factura pedida" bloquea re-aprobar / re-facturar
  actualizarPresupuestoCliente(cuit, 'PRES-77', {
    estado: ESTADOS_PRESUPUESTO.FACTURA_PEDIDA,
    solicitudVinculada: { fila: 14, fecha: '2026-12-12' }
  });
  const [guardado] = leerPresupuestosCliente(cuit);
  const opsPedida = puedeOperarPresupuesto(guardado, '2026-12-20');
  assert.equal(opsPedida.bloqueadoPorFactura, true);
  assert.equal(opsPedida.puedeFacturar, false);
  assert.equal(opsPedida.puedeAprobar, false);

  // Reconciliación al aparecer factura emitida en ventas
  const { actualizados, cambios } = reconciliarPresupuestosConVentas([guardado], [
    {
      id: 'F-99',
      fecha: '2026-12-12',
      importe: 200000,
      receptorDocumento: '30711223343',
      numeroComprobante: '00002-00000105',
      cae: '75111222333444',
      estado: 'Emitida',
      observacion: 'Según Presupuesto P-0001-00000077'
    }
  ]);
  assert.equal(cambios.length, 1);
  assert.equal(actualizados[0].estado, ESTADOS_PRESUPUESTO.FACTURADO);
  assert.equal(actualizados[0].facturaVinculada.numeroComprobante, '00002-00000105');

  // El presupuesto extra-fiscal no se suma a movimientos de caja hasta aprobarse
  assert.equal(leerMovimientosCuaderno(cuit).length, 0);
});

test('Reglas fiscales cotidianas: Módulo 11, CondicionIVAReceptorId, tope $10M RG 5866 y agenda aislada', () => {
  instalarLocalStorageMock();

  // CUIT inválido por dígito verificador
  const cuitMal = validarReceptorCotidiano({
    modoReceptor: 'cuit',
    documento: '30711223349',
    importe: 50000,
    condicionIvaId: 1
  });
  assert.equal(cuitMal.ok, false);
  assert.equal(cuitMal.error, MENSAJE_CUIT_INVALIDO);

  // CUIT válido (RI id=1)
  const cuitOk = validarReceptorCotidiano({
    modoReceptor: 'cuit',
    documento: '30711223343',
    importe: 50000,
    condicionIvaId: 1
  });
  assert.equal(cuitOk.ok, true);
  assert.equal(cuitOk.docTipo, 80);
  assert.equal(cuitOk.condicionIvaReceptorId, 1);

  // Cliente común >= $10.000.000 exige DNI con lenguaje cotidiano
  const cfAltoSinDni = validarReceptorCotidiano({
    modoReceptor: 'comun',
    documento: '',
    importe: 10000000
  });
  assert.equal(cfAltoSinDni.ok, false);
  assert.equal(cfAltoSinDni.error, MENSAJE_TOPE_CF_COTIDIANO);

  const cfAltoConDni = validarReceptorCotidiano({
    modoReceptor: 'comun',
    documento: '32456789',
    importe: 10000000
  });
  assert.equal(cfAltoConDni.ok, true);
  assert.equal(cfAltoConDni.docTipo, 96);

  // Etiquetas cotidianas de condición fiscal y localidad
  assert.equal(formatearCondicionIvaCotidiana(1), 'Responsable Inscripto');
  assert.equal(formatearCondicionIvaCotidiana(6), 'Monotributista');
  assert.equal(formatearCondicionIvaCotidiana(4), 'Exento');
  assert.equal(formatearCondicionIvaCotidiana(5), 'Consumidor Final');
  assert.equal(extraerLocalidadProvincia('Av. Belgrano 450, Salta, Capital'), 'Salta, Capital');

  // Agenda local aislada por CUIT
  upsertContactoManual('20111111112', {
    documento: '30711223343',
    razonSocial: 'Cliente Aislado SRL',
    condicionIvaReceptorId: 1
  });
  assert.equal(leerContactosManuales('20111111112').length, 1);
  assert.equal(leerContactosManuales('27222222223').length, 0);
});

// ============================================================================
// 4. ACTIVACIONES Y PLANES + RESILIENCIA UI + LUCIDE IMPORTS
// ============================================================================
test('Activaciones y Planes, ErrorBoundary, mensajes cotidianos y validez de imports lucide-react', () => {
  // Respeta feature flags desde planConfig sin hardcodear nombres de planes
  const cfgBloqueado = resolvePlanConfig({
    planConfig: {
      codigoPlan: 'CUSTOM_A',
      habilitaPresupuestosPdf: false,
      habilitaCuadernoCaja: false,
      maxFacturasMes: 5
    }
  });
  assert.equal(isFeatureEnabled(cfgBloqueado, 'habilitaPresupuestosPdf'), false);

  const cfgHabilitado = resolvePlanConfig({
    planConfig: {
      codigoPlan: 'CUSTOM_B',
      habilitaPresupuestosPdf: true,
      habilitaCuadernoCaja: true,
      maxFacturasMes: 30
    }
  });
  assert.equal(isFeatureEnabled(cfgHabilitado, 'habilitaPresupuestosPdf'), true);

  // Mensajes cotidianos requeridos presentes
  assert.equal(
    MENSAJE_PRESUPUESTO_EXTRA_FISCAL,
    'Solo para pasar precios. No avisa a ARCA ni suma a tus topes.'
  );
  assert.equal(MENSAJE_EXITO_AUTOMATICO, '¡Listo! Tu factura oficial ya salió');
  assert.equal(MENSAJE_EXITO_MANUAL, '¡Listo! Ya le avisamos a GR Estudio');

  // VentasTab envuelve todas sus vistas en ErrorBoundary
  const ventasSrc = leerArchivoRel('src', 'components', 'VentasTab.jsx');
  assert.match(ventasSrc, /nombreModulo="Caja Rápida"/);
  assert.match(ventasSrc, /nombreModulo="Clientes"/);
  assert.match(ventasSrc, /nombreModulo="Cobros"/);
  assert.match(ventasSrc, /nombreModulo="Historial"/);

  // Verificar que todos los iconos lucide-react importados existen realmente en el paquete
  const archivosModificados = [
    ['src', 'components', 'FacturarTab.jsx'],
    ['src', 'components', 'PresupuestosPanel.jsx'],
    ['src', 'components', 'CajaRapidaPanel.jsx'],
    ['src', 'components', 'VentasTab.jsx']
  ];
  for (const rel of archivosModificados) {
    const src = leerArchivoRel(...rel);
    const iconos = extraerImportsLucide(src);
    for (const ic of iconos) {
      assert.ok(
        ic in lucideIcons,
        `Icono "${ic}" importado en ${rel.join('/')} no existe en lucide-react`
      );
    }
  }

  // Preservar intactos campos de Activaciones y Planes en api.js
  const apiSrc = leerArchivoRel('src', 'services', 'api.js');
  for (const campo of [
    'normalizarCliente',
    'normalizarRespuestaPortal',
    'medioPagoMono',
    'debitoRechazadoMes',
    'planConfig',
    'planesComparativa'
  ]) {
    assert.ok(apiSrc.includes(campo), `api.js debe preservar "${campo}"`);
  }
});

test('consultarReceptorArca: usa proxy /api/portal/receptor sin secretos, parsea 30703088534 y variantes, y loguea warn en fallback', async () => {
  const fetchOrig = globalThis.fetch;
  const warnOrig = console.warn;
  const warns = [];
  const llamadas = [];
  console.warn = (...args) => warns.push(args);

  try {
    // 1. Respuesta real exitosa (MercadoLibre S.R.L. en PROD)
    globalThis.fetch = async (url, init) => {
      llamadas.push({ url: String(url), headers: init?.headers || {} });
      return new Response(
        JSON.stringify({
          ok: true,
          cuit: '30703088534',
          razonSocial: 'MERCADOLIBRE S.R.L.',
          domicilio: 'CASEROS AV. 3039 PISO 2 (CIUDAD AUTONOMA BUENOS AIRES)',
          condicionIvaReceptorId: 1,
          condicionIvaTexto: 'IVA Responsable Inscripto',
          entorno: 'PROD',
          estadoClave: 'ACTIVO'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const okRes = await consultarReceptorArca('30-70308853-4');
    assert.equal(okRes.ok, true);
    assert.equal(okRes.razonSocial, 'MERCADOLIBRE S.R.L.');
    assert.equal(okRes.condicionIvaReceptorId, 1);
    assert.equal(okRes.condicionIvaDescripcion, 'IVA Responsable Inscripto');
    assert.equal(okRes.provincia, 'CIUDAD AUTONOMA BUENOS AIRES');
    assert.equal(okRes.fallbackManual, false);
    assert.match(llamadas[0].url, /\/api\/portal\/receptor\?cuit=30703088534$/);
    assert.doesNotMatch(llamadas[0].url, /secret=/i);
    assert.equal(llamadas[0].headers['x-api-secret'], undefined);
    assert.equal(
      extraerLocalidadProvincia('MITRE BARTOLOME 326 P4 D428 (CIUDAD AUTONOMA BUENOS AIRES)'),
      'CIUDAD AUTONOMA BUENOS AIRES'
    );

    // 2. Variantes apellido/nombre + condicionIvaDesc + domicilioFiscal objeto
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          ok: true,
          apellido: 'GOMEZ',
          nombre: 'MARIA',
          condicionIvaDesc: 'Responsable Monotributo',
          domicilioFiscal: {
            direccion: 'BELGRANO 123',
            localidad: 'SALTA',
            descripcionProvincia: 'SALTA'
          }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const varRes = await consultarReceptorArca('27254443331');
    assert.equal(varRes.ok, true);
    assert.equal(varRes.razonSocial, 'GOMEZ MARIA');
    assert.equal(varRes.condicionIvaReceptorId, 6);
    assert.equal(varRes.localidad, 'SALTA');
    assert.equal(varRes.provincia, 'SALTA');

    // 3. Respuesta real HOMO PADRON_SIN_CONSTANCIA para 30703088534 -> fallbackManual + console.warn
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          ok: false,
          code: 'PADRON_SIN_CONSTANCIA',
          entorno: 'HOMO',
          error:
            'Padrón ARCA (30703088534): La CUIT registra una o más actividades económicas que no pertenecen al nomenclador de actividades vigente F. 883 RG AFIP3587/13'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const failRes = await consultarReceptorArca('30703088534');
    assert.equal(failRes.ok, false);
    assert.equal(failRes.fallbackManual, true);
    assert.equal(failRes.code, 'PADRON_SIN_CONSTANCIA');
    assert.equal(failRes.entorno, 'HOMO');
    assert.ok(warns.length >= 1);
    assert.match(String(warns[0][0]), /consultarReceptorArca/);
  } finally {
    globalThis.fetch = fetchOrig;
    console.warn = warnOrig;
  }
});
