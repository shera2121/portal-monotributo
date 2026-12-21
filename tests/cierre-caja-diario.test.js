import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CIERRES_CAJA_STORAGE_PREFIX,
  ESTADOS_FISCALES,
  SUBTIPOS_AJUSTE_EFECTIVO,
  TIPOS_MOVIMIENTO_CUADERNO,
  calcularTableroDia,
  construirResumenCierreDiario,
  guardarMovimientosCuaderno,
  leerCierresCaja,
  leerMovimientosCuaderno,
  obtenerCierreCajaActivoDia,
  perteneceAUnidad,
  reabrirCajaLocal,
  registrarCierreCajaLocal
} from '../src/utils/cuadernoVentas.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function leerSrc(...segmentos) {
  return fs.readFileSync(path.join(__dirname, '..', 'src', ...segmentos), 'utf8');
}

function crearMockStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear()
  };
}

function conMockWindow(fn) {
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: crearMockStorage(),
    sessionStorage: crearMockStorage()
  };
  try {
    return fn(globalThis.window);
  } finally {
    globalThis.window = prevWindow;
  }
}

test('Arqueo exacto multi-medio: efectivo, cambio, retiro, transferencia, tarjeta, fiado, ANULADA_NC y FACTURA_PEDIDA', () => {
  const fecha = '2026-12-21';
  const unidad = { id: 'U-1', nombreComercial: 'Kiosco Centro', tipo: 'COMERCIO', puntoVentaArca: 2 };
  const movs = [
    // Ventas cobradas activas
    {
      id: 'V-1',
      fecha,
      importe: 15000,
      medioCobro: 'Efectivo',
      estadoFiscal: ESTADOS_FISCALES.FACTURADO_ARCA,
      unidadId: 'U-1'
    },
    {
      id: 'V-2',
      fecha,
      importe: 8000,
      medioCobro: 'Efectivo',
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
      unidadId: 'U-1'
    },
    {
      id: 'V-3',
      fecha,
      importe: 22000,
      medioCobro: 'Transferencia / QR',
      estadoFiscal: ESTADOS_FISCALES.FACTURA_PEDIDA,
      unidadId: 'U-1'
    },
    {
      id: 'V-4',
      fecha,
      importe: 12500,
      medioCobro: 'Tarjeta',
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
      unidadId: 'U-1'
    },
    // Venta anulada con NC C (NO debe sumar a ventas, efectivo ni cantidadOperaciones)
    {
      id: 'V-NC',
      fecha,
      importe: 9900,
      medioCobro: 'Efectivo',
      estadoFiscal: ESTADOS_FISCALES.ANULADA_NC,
      unidadId: 'U-1'
    },
    // Ajustes de efectivo
    {
      id: 'A-IN',
      fecha,
      tipoMovimiento: TIPOS_MOVIMIENTO_CUADERNO.AJUSTE_EFECTIVO,
      subtipoAjuste: SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO,
      importe: 5000,
      estadoFiscal: ESTADOS_FISCALES.AJUSTE_EFECTIVO,
      unidadId: 'U-1'
    },
    {
      id: 'A-OUT',
      fecha,
      tipoMovimiento: TIPOS_MOVIMIENTO_CUADERNO.AJUSTE_EFECTIVO,
      subtipoAjuste: SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA,
      importe: 3000,
      estadoFiscal: ESTADOS_FISCALES.AJUSTE_EFECTIVO,
      unidadId: 'U-1'
    },
    // Fiado de HOY (NO debe sumar a efectivo ni digital)
    {
      id: 'F-HOY',
      fecha,
      importe: 10000,
      medioCobro: 'A cobrar / Fiado',
      estadoFiscal: ESTADOS_FISCALES.FIADO_PENDIENTE,
      unidadId: 'U-1'
    },
    // Fiado de día ANTERIOR (sí suma al acumulado, no al pendiente de hoy)
    {
      id: 'F-OLD',
      fecha: '2026-12-18',
      importe: 7000,
      medioCobro: 'A cobrar / Fiado',
      estadoFiscal: ESTADOS_FISCALES.FIADO_PENDIENTE,
      unidadId: 'U-1'
    }
  ];

  const tablero = calcularTableroDia(movs, fecha, unidad.id, unidad.nombreComercial);
  assert.equal(tablero.ventasEfectivoHoy, 23000);
  assert.equal(tablero.ingresosCambioHoy, 5000);
  assert.equal(tablero.retirosEfectivoHoy, 3000);
  assert.equal(tablero.efectivoEnCaja, 25000);
  assert.equal(tablero.cobradoTransferenciaMp, 22000);
  assert.equal(tablero.cobradoTarjetaDebito, 12500);
  assert.equal(tablero.cobradoDigital, 34500);
  assert.equal(tablero.vendidoHoy, 57500);
  assert.equal(tablero.totalNetoCaja, 59500); // 25000 efectivo neto + 34500 digital
  assert.equal(tablero.totalNetoCaja, tablero.efectivoEnCaja + tablero.cobradoDigital);

  // Estado fiscal mutuamente excluyente (cuadra exacto con vendidoHoy)
  assert.equal(tablero.facturadoHoy, 15000);
  assert.equal(tablero.facturaPedidaHoy, 22000);
  assert.equal(tablero.anotadoSinFacturarHoy, 20500);
  assert.equal(tablero.pendienteFacturarHoy, 42500);
  assert.equal(tablero.facturadoHoy + tablero.pendienteFacturarHoy, tablero.vendidoHoy);

  // ANULADA_NC excluida de cantidadVentasActivas pero informada aparte
  assert.equal(tablero.cantidadVentasActivas, 4);
  assert.equal(tablero.anuladasNcHoyCount, 1);
  assert.equal(tablero.anuladasNcHoyMonto, 9900);

  // Fiados separados: hoy vs acumulado
  assert.equal(tablero.fiadosHoyCount, 1);
  assert.equal(tablero.fiadosHoyMonto, 10000);
  assert.equal(tablero.fiadosPendientesCount, 2);
  assert.equal(tablero.fiadosTotalMonto, 17000);

  // Resumen de cierre diario
  const resumen = construirResumenCierreDiario(movs, fecha, unidad);
  assert.equal(resumen.cantidadOperaciones, 4);
  assert.equal(resumen.efectivoNeto, 25000);
  assert.equal(resumen.transferenciaMp, 22000);
  assert.equal(resumen.tarjetaDebito, 12500);
  assert.equal(resumen.totalNetoCaja, 59500);
  assert.equal(resumen.totalFacturaPedida, 22000);
  assert.equal(resumen.totalPendienteFacturar, 42500);
  assert.equal(resumen.pendienteCobroHoyMonto, 10000);
  assert.equal(resumen.fiadosPendientesMonto, 17000);
  assert.equal(resumen.anuladasNcHoyCount, 1);
  assert.equal(resumen.anuladasNcHoyMonto, 9900);
});

test('Aislamiento estricto por unidadId y por CUIT (sin filtración de registros legacy)', () => {
  conMockWindow(() => {
    const fecha = '2026-12-21';
    const movs = [
      {
        id: 'U1-1',
        fecha,
        importe: 10000,
        medioCobro: 'Efectivo',
        estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
        unidadId: 'U-1',
        unidadExplotacion: 'Local Centro'
      },
      {
        id: 'U2-1',
        fecha,
        importe: 45000,
        medioCobro: 'Transferencia / QR',
        estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
        unidadId: 'U-2',
        unidadExplotacion: 'Sucursal Norte'
      },
      {
        id: 'LEGACY-1',
        fecha,
        importe: 5000,
        medioCobro: 'Efectivo',
        estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO
        // Sin unidadId ni unidadExplotacion
      }
    ];

    assert.equal(perteneceAUnidad(movs[2], 'U-2', 'Sucursal Norte'), false);
    assert.equal(perteneceAUnidad(movs[2], 'U-1', 'Local Centro'), true);

    const resumenU2 = construirResumenCierreDiario(movs, fecha, {
      id: 'U-2',
      nombreComercial: 'Sucursal Norte',
      tipo: 'COMERCIO'
    });
    assert.equal(resumenU2.cantidadOperaciones, 1);
    assert.equal(resumenU2.totalVendidoHoy, 45000);
    assert.equal(resumenU2.totalEfectivo, 0);
    assert.equal(resumenU2.transferenciaMp, 45000);

    // Aislamiento por CUIT en localStorage
    registrarCierreCajaLocal('20-11111111-1', resumenU2, { ahora: new Date(2026, 11, 21, 19, 30) });
    assert.equal(leerCierresCaja('20-11111111-1').length, 1);
    assert.equal(leerCierresCaja('20-22222222-2').length, 0);
    assert.ok(
      globalThis.window.localStorage.getItem(`${CIERRES_CAJA_STORAGE_PREFIX}20111111111`)
    );
  });
});

test('Ciclo persistente completo: cerrar caja, verificar hora, reabrir e historial multi-día', () => {
  conMockWindow(() => {
    const cuit = '20-90000001-5';
    const unidad = { id: 'U-1', nombreComercial: 'Almacén Don Pepe', tipo: 'COMERCIO' };

    // Guardar un cierre de día anterior en el historial
    const resumenAyer = construirResumenCierreDiario(
      [
        {
          id: 'AYER-1',
          fecha: '2026-12-20',
          importe: 18000,
          medioCobro: 'Efectivo',
          estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
          unidadId: 'U-1'
        }
      ],
      '2026-12-20',
      unidad
    );
    registrarCierreCajaLocal(cuit, resumenAyer, { ahora: new Date(2026, 11, 20, 20, 15) });

    // Guardar movimientos de hoy y cerrar
    const hoy = '2026-12-21';
    guardarMovimientosCuaderno(cuit, [
      {
        id: 'HOY-1',
        fecha: hoy,
        importe: 30000,
        medioCobro: 'Efectivo',
        estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO,
        unidadId: 'U-1'
      },
      {
        id: 'HOY-F',
        fecha: hoy,
        importe: 6000,
        medioCobro: 'A cobrar / Fiado',
        estadoFiscal: ESTADOS_FISCALES.FIADO_PENDIENTE,
        unidadId: 'U-1'
      }
    ]);
    const resumenHoy = construirResumenCierreDiario(leerMovimientosCuaderno(cuit), hoy, unidad);
    const { cierre } = registrarCierreCajaLocal(cuit, resumenHoy, {
      observacion: 'Caja cuadrada',
      diferenciaArqueo: -200,
      ahora: new Date(2026, 11, 21, 18, 45)
    });

    assert.equal(cierre.horaCierre, '18:45');
    assert.equal(cierre.estado, 'CERRADA');
    assert.equal(cierre.observacion, 'Caja cuadrada');
    assert.equal(cierre.diferenciaArqueo, -200);

    // Movimientos de hoy quedan marcados cerradoEnCaja (excepto fiado)
    const movsDespues = leerMovimientosCuaderno(cuit);
    assert.equal(movsDespues.find((m) => m.id === 'HOY-1').cerradoEnCaja, true);
    assert.notEqual(movsDespues.find((m) => m.id === 'HOY-F').cerradoEnCaja, true);

    // Cierre activo de hoy se recupera
    const cierres = leerCierresCaja(cuit);
    assert.equal(cierres.length, 2);
    assert.equal(cierres[0].fecha, hoy); // Orden descendente
    const activo = obtenerCierreCajaActivoDia(cierres, hoy, 'U-1');
    assert.ok(activo);
    assert.equal(activo.horaCierre, '18:45');

    // Reabrir caja
    const reopen = reabrirCajaLocal(cuit, hoy, 'U-1', { ahora: new Date(2026, 11, 21, 19, 0) });
    assert.equal(reopen.reabierto, true);
    assert.equal(obtenerCierreCajaActivoDia(reopen.cierres, hoy, 'U-1'), null);
    assert.equal(reopen.movimientos.find((m) => m.id === 'HOY-1').cerradoEnCaja, false);

    // Volver a cerrar actualiza la entrada del mismo día/unidad sin duplicar
    const recierre = registrarCierreCajaLocal(cuit, resumenHoy, {
      ahora: new Date(2026, 11, 21, 21, 5)
    });
    assert.equal(recierre.cierres.length, 2);
    assert.equal(recierre.cierre.horaCierre, '21:05');
    assert.equal(obtenerCierreCajaActivoDia(recierre.cierres, hoy, 'U-1').estado, 'CERRADA');
  });
});

test('CajaRapidaPanel expone indicador Caja cerrada hoy, Ver detalle, Reabrir caja, Historial y ErrorBoundary', () => {
  const cajaSrc = leerSrc('components', 'CajaRapidaPanel.jsx');
  assert.match(cajaSrc, /Caja cerrada hoy/);
  assert.match(cajaSrc, /Ver detalle/);
  assert.match(cajaSrc, /Reabrir caja/);
  assert.match(cajaSrc, /Historial de cierres/);
  assert.match(cajaSrc, /<ErrorBoundary/);
  assert.match(cajaSrc, /Transferencia \/ MP/);
  assert.match(cajaSrc, /Tarjeta \/ Débito/);
  assert.match(cajaSrc, /Efectivo neto en caja/);
  assert.match(cajaSrc, /No suma a efectivo ni billetera en mano/);
  assert.match(cajaSrc, /Cierre de Caja · \{resumenCierre\.unidadExplotacion\}/);
});
