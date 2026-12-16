import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ESTADOS_FISCALES,
  FILTROS_AGRUPACION_DIA,
  agregarAjusteEfectivoCuaderno,
  agregarMovimientoCuaderno,
  construirResumenCierreDiario,
  crearMovimientosDemoIniciales,
  evaluarAgrupacionFacturaDia,
  filtrarVentasAgrupablesDia,
  leerMovimientosCuaderno,
  marcarMovimientosFacturados,
  obtenerFechaLocalISO
} from '../src/utils/cuadernoVentas.js';
import { crearDatosDemoCategoriaC } from '../src/lib/demoMockData.ts';
import { TOPE_CONSUMIDOR_FINAL } from '../src/config.js';

const ROOT_SRC = path.resolve(process.cwd(), 'src');
const leerSrc = (...partes) => fs.readFileSync(path.join(ROOT_SRC, ...partes), 'utf8');

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

test('Agrupación del día: filtra correctamente (Todas, Solo Efectivo, Solo Digital), bloquea RG 5866 >= $10M y evita doble facturación', () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage()
  };

  try {
    const cuit = '20309997771';
    const hoy = '2026-12-16';
    const ayer = '2026-12-15';

    // Ventas de hoy cobradas sin facturar
    agregarMovimientoCuaderno(cuit, {
      id: 'V-EF-1',
      fecha: hoy,
      importe: 12000,
      medioCobro: 'Efectivo',
      detalle: 'Café y medialunas',
      unidadId: 'U-2'
    });
    agregarMovimientoCuaderno(cuit, {
      id: 'V-DIG-1',
      fecha: hoy,
      importe: 35000,
      medioCobro: 'Transferencia / QR',
      detalle: 'Combo mostrador',
      unidadId: 'U-2'
    });
    agregarMovimientoCuaderno(cuit, {
      id: 'V-DIG-2',
      fecha: hoy,
      importe: 18000,
      medioCobro: 'Tarjeta',
      detalle: 'Accesorio',
      unidadId: 'U-2'
    });
    // Fiado pendiente (NO debe entrar)
    agregarMovimientoCuaderno(cuit, {
      id: 'V-FIADO',
      fecha: hoy,
      importe: 9000,
      medioCobro: 'A cobrar / Fiado',
      detalle: 'Fiado',
      unidadId: 'U-2'
    });
    // Venta de ayer (NO debe entrar en agrupación del día de hoy)
    agregarMovimientoCuaderno(cuit, {
      id: 'V-AYER',
      fecha: ayer,
      importe: 50000,
      medioCobro: 'Efectivo',
      detalle: 'Ayer',
      unidadId: 'U-2'
    });
    // Ajuste de efectivo (NO debe entrar)
    agregarAjusteEfectivoCuaderno(cuit, {
      fecha: hoy,
      subtipoAjuste: 'INGRESO_CAMBIO',
      importe: 10000,
      unidadId: 'U-2'
    });

    const movs = leerMovimientosCuaderno(cuit);

    const todas = filtrarVentasAgrupablesDia(movs, {
      fechaISO: hoy,
      unidadId: 'U-2',
      filtro: FILTROS_AGRUPACION_DIA.TODAS
    });
    assert.equal(todas.length, 3);
    const evalTodas = evaluarAgrupacionFacturaDia(todas, {
      fechaISO: hoy,
      filtro: FILTROS_AGRUPACION_DIA.TODAS
    });
    assert.equal(evalTodas.total, 65000);
    assert.equal(evalTodas.superaTopeRG5866, false);
    assert.equal(evalTodas.descripcion, 'Ventas varias del día - 16/12/2026');

    const soloEfectivo = filtrarVentasAgrupablesDia(movs, {
      fechaISO: hoy,
      unidadId: 'U-2',
      filtro: FILTROS_AGRUPACION_DIA.EFECTIVO
    });
    assert.equal(soloEfectivo.length, 1);
    const evalEfectivo = evaluarAgrupacionFacturaDia(soloEfectivo, {
      fechaISO: hoy,
      filtro: FILTROS_AGRUPACION_DIA.EFECTIVO
    });
    assert.equal(evalEfectivo.total, 12000);
    assert.equal(evalEfectivo.condicionVenta, 'Contado');
    assert.match(evalEfectivo.descripcion, /Efectivo/);

    const soloDigital = filtrarVentasAgrupablesDia(movs, {
      fechaISO: hoy,
      unidadId: 'U-2',
      filtro: FILTROS_AGRUPACION_DIA.DIGITAL
    });
    assert.equal(soloDigital.length, 2);
    const evalDigital = evaluarAgrupacionFacturaDia(soloDigital, {
      fechaISO: hoy,
      filtro: FILTROS_AGRUPACION_DIA.DIGITAL
    });
    assert.equal(evalDigital.total, 53000);
    assert.equal(evalDigital.condicionVenta, 'Transferencia / Mercado Pago');
    assert.match(evalDigital.descripcion, /Medios Digitales/);

    // Marcado como facturado tras emitir Factura C => desaparecen de "Sin facturar" (cero doble facturación)
    const actualizados = marcarMovimientosFacturados(cuit, evalDigital.movimientosCajaOrigenIds, {
      numeroComprobante: '0003-00000112',
      cae: '76501122334455'
    });
    const marcadas = actualizados.filter((m) => evalDigital.ids.includes(m.id));
    assert.equal(marcadas.length, 2);
    for (const m of marcadas) {
      assert.equal(m.estadoFiscal, ESTADOS_FISCALES.FACTURADO_ARCA);
      assert.equal(m.facturado, true);
      assert.equal(m.numeroFactura, '0003-00000112');
    }
    const digitalesDespues = filtrarVentasAgrupablesDia(actualizados, {
      fechaISO: hoy,
      unidadId: 'U-2',
      filtro: FILTROS_AGRUPACION_DIA.DIGITAL
    });
    assert.equal(digitalesDespues.length, 0);

    // Bloqueo RG 5866 cuando total >= $ 10.000.000
    const evalExcedido = evaluarAgrupacionFacturaDia(
      [
        { id: 'BIG-1', importe: 6000000, medioCobro: 'Transferencia / QR', detalle: 'Lote 1' },
        { id: 'BIG-2', importe: 4000000, medioCobro: 'Tarjeta', detalle: 'Lote 2' }
      ],
      { fechaISO: hoy, filtro: FILTROS_AGRUPACION_DIA.DIGITAL }
    );
    assert.equal(evalExcedido.total, TOPE_CONSUMIDOR_FINAL);
    assert.equal(evalExcedido.superaTopeRG5866, true);
    assert.match(evalExcedido.mensajeTopeRG5866, /10\.000\.000.*RG 5866/);
  } finally {
    globalThis.window = prevWindow;
  }
});

test('Modo Demo asigna la fecha de hoy al Cuaderno de Caja (incluyendo sesiones previas vencidas) y Resumen Cierre de Caja refleja las 3 operaciones', () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage()
  };

  try {
    const hoyISO = obtenerFechaLocalISO(new Date());
    const demoCatC = crearDatosDemoCategoriaC();
    assert.ok(Array.isArray(demoCatC.cuadernoCaja));
    assert.equal(demoCatC.cuadernoCaja.filter((m) => m.fecha === hoyISO).length, 4);

    // Simular datos demo guardados de un día anterior en sessionStorage
    const cuitDemo = '20000000000';
    const movsViejos = crearMovimientosDemoIniciales(new Date(2026, 0, 10));
    globalThis.window.sessionStorage.setItem(
      `gr_cuaderno_ventas_v1_${cuitDemo}`,
      JSON.stringify(movsViejos)
    );

    const leidosHoy = leerMovimientosCuaderno(cuitDemo, { isDemo: true });
    assert.equal(leidosHoy.length, 4);
    assert.ok(leidosHoy.every((m) => m.fecha === hoyISO));

    const unidadComercio = demoCatC.cliente.unidadesExplotacion.find((u) => u.tipo === 'COMERCIO');
    const cierre = construirResumenCierreDiario(leidosHoy, hoyISO, unidadComercio);
    assert.equal(cierre.cantidadOperaciones, 3);
    assert.equal(cierre.totalEfectivo, 14200);
    assert.equal(cierre.totalDigital, 65300);
    assert.equal(cierre.totalVendidoHoy, 79500);
    assert.equal(cierre.totalAnotadoSinFacturar, 79500);
  } finally {
    globalThis.window = prevWindow;
  }
});

test('CajaRapidaPanel y FacturarTab exponen UI de Agrupar del día en 1 Factura C con resguardos ARCA', () => {
  const cajaSrc = leerSrc('components', 'CajaRapidaPanel.jsx');
  assert.match(cajaSrc, /Agrupar del día en 1 Factura C/);
  assert.match(cajaSrc, /Todas sin facturar/);
  assert.match(cajaSrc, /Solo Efectivo/);
  assert.match(cajaSrc, /Solo Digital \(Transferencia \/ MP \/ Tarjeta\)/);
  assert.match(
    cajaSrc,
    /Solo para ventas a Consumidor Final que no pidieron factura individual\. Si un cliente pidió factura con CUIT\/DNI, facturala aparte\./
  );
  assert.match(cajaSrc, /Ir a Factura C con este total/);
  assert.match(cajaSrc, /movimientosCajaOrigenIds/);

  const facturarSrc = leerSrc('components', 'FacturarTab.jsx');
  assert.match(facturarSrc, /movimientosCajaOrigenIds/);
  assert.match(facturarSrc, /pendienteWsaa/);
});
