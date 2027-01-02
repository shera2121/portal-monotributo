import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRECIO_UNITARIO_MAXIMO_BIENES,
  TOPE_CATEGORIA_K_VIGENTE
} from '../src/data/escalasMonotributo.js';
import { formatFechaAR, normalizarCliente } from '../src/utils/fiscalCalculations.js';
import {
  calcularReglasCruzadasMixtas,
  guardarUnidadesCliente,
  leerUnidadesCliente,
  normalizarUnidadesCliente,
  validarPrecioUnitarioComercio
} from '../src/utils/unidadesExplotacion.js';
import {
  ESTADOS_FISCALES,
  MENSAJE_BLOQUEO_FACTURADO_ARCA,
  SUBTIPOS_AJUSTE_EFECTIVO,
  agregarAjusteEfectivoCuaderno,
  agregarMovimientoCuaderno,
  calcularTableroDia,
  cobrarFiadoCuaderno,
  editarMovimientoCuaderno,
  eliminarMovimientoCuaderno,
  leerMovimientosCuaderno,
  marcarMovimientosFacturados
} from '../src/utils/cuadernoVentas.js';
import { generarPdfMovimientosCaja } from '../src/utils/documentHelpers.js';
import { validarCoherenciaRG5616 } from '../src/utils/rg5616.js';
import {
  cerrarCajaDiaria,
  registrarMovimientoCuaderno,
  requestInvoice,
  uploadReceipt
} from '../src/services/api.js';
import { desactivarSesionDemoSessionStorage } from '../src/lib/demoMockData.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

test('Unidades de explotación (1–3 unidades): normalización, límite 3, principal y persistencia', () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage()
  };

  try {
    const cliSingle = normalizarCliente({
      Cliente: 'Comercio Solo',
      CUIT: '20301112223',
      Actividad: 'Venta de cosas muebles',
      Punto_Venta: 4
    });
    const unidadesDefault = normalizarUnidadesCliente(cliSingle);
    assert.equal(unidadesDefault.length, 1);
    assert.equal(unidadesDefault[0].tipo, 'COMERCIO');
    assert.equal(unidadesDefault[0].puntoVentaArca, 4);
    assert.equal(unidadesDefault[0].esPrincipal, true);
    assert.equal(cliSingle.aplicaLimitePrecioUnitario, true);

    // Si alguien intenta escribir en localStorage, leerUnidadesCliente sigue priorizando las del backend
    guardarUnidadesCliente(
      '20301112223',
      [{ id: 'U-HACK', nombreComercial: 'Editada Local', tipo: 'SERVICIOS', puntoVentaArca: 99 }],
      { isDemo: false }
    );
    const cliBackend = normalizarCliente({
      Cliente: 'Comercio Solo',
      CUIT: '20301112223',
      Actividad: 'Venta de cosas muebles',
      Punto_Venta: 4,
      Unidades_Explotacion: [
        { id: 'U-1', nombreComercial: 'Taller', tipo: 'SERVICIOS', puntoVentaArca: 1, esPrincipal: false, superficieM2: 30 },
        { id: 'U-2', nombreComercial: 'Local', tipo: 'COMERCIO', puntoVentaArca: 2, esPrincipal: true, superficieM2: 40 }
      ]
    });

    const leidas = leerUnidadesCliente(cliBackend, { isDemo: false });
    assert.equal(leidas.length, 2);
    assert.equal(leidas[1].nombreComercial, 'Local');
    assert.equal(leidas[1].esPrincipal, true);
  } finally {
    globalThis.window = prevWindow;
  }
});

test('Bloqueo Precio Unitario Máximo ($716.840,77) aplica a COMERCIO, no a SERVICIOS, y valida por ítem en facturación agrupada', () => {
  assert.equal(PRECIO_UNITARIO_MAXIMO_BIENES, 716840.77);

  const comercioExcedido = validarPrecioUnitarioComercio({
    tipoUnidad: 'COMERCIO',
    concepto: 'Productos',
    importe: 720000
  });
  assert.equal(comercioExcedido.ok, false);
  assert.equal(comercioExcedido.excedido, true);

  const comercioOk = validarPrecioUnitarioComercio({
    tipoUnidad: 'COMERCIO',
    concepto: 'Productos',
    importe: 716840.77
  });
  assert.equal(comercioOk.ok, true);

  // Facturación agrupada cuya suma supera $716.840,77 pero cada ítem individual está debajo del tope
  const agrupadaOk = validarPrecioUnitarioComercio({
    tipoUnidad: 'COMERCIO',
    concepto: 'Productos',
    importe: 950000,
    items: [
      { descripcion: 'Venta 1', cantidad: 1, precioUnitario: 480000 },
      { descripcion: 'Venta 2', cantidad: 1, precioUnitario: 470000 }
    ]
  });
  assert.equal(agrupadaOk.ok, true);

  // En SERVICIOS no aplica bloqueo por precio unitario
  const serviciosOk = validarPrecioUnitarioComercio({
    tipoUnidad: 'SERVICIOS',
    concepto: 'Servicios',
    importe: 2500000
  });
  assert.equal(serviciosOk.ok, true);
  assert.equal(serviciosOk.excedido, false);
});

test('Caja Rápida: tablero del día, fiados, cobro digital sin facturar y facturación agrupada (efectivo + digital)', () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage()
  };

  try {
    const cuit = '20309998881';
    agregarMovimientoCuaderno(cuit, {
      id: 'M-1',
      fecha: '2026-12-13',
      importe: 15000,
      medioCobro: 'Efectivo',
      detalle: 'Venta chica efectivo',
      unidadId: 'U-1',
      unidadExplotacion: 'Local',
      tipoUnidad: 'COMERCIO'
    });
    agregarMovimientoCuaderno(cuit, {
      id: 'M-2',
      fecha: '2026-12-13',
      importe: 32000,
      medioCobro: 'Transferencia / QR',
      detalle: 'Venta MP',
      unidadId: 'U-1',
      unidadExplotacion: 'Local',
      tipoUnidad: 'COMERCIO'
    });
    agregarMovimientoCuaderno(cuit, {
      id: 'M-3',
      fecha: '2026-12-13',
      importe: 50000,
      medioCobro: 'A cobrar / Fiado',
      detalle: 'Fiado cliente',
      clienteNombre: 'Carlos',
      unidadId: 'U-1',
      unidadExplotacion: 'Local',
      tipoUnidad: 'COMERCIO'
    });

    let lista = leerMovimientosCuaderno(cuit);
    let tablero = calcularTableroDia(lista, '2026-12-13', 'U-1');

    // Fiado no suma a caja cobrada
    assert.equal(tablero.vendidoHoy, 47000);
    assert.equal(tablero.efectivoEnCaja, 15000);
    assert.equal(tablero.cobradoDigital, 32000);
    assert.equal(tablero.sinFacturarDigitalesCount, 1);
    assert.equal(tablero.fiadosPendientesCount, 1);
    assert.equal(tablero.fiadosTotalMonto, 50000);

    // Cobrar fiado con Tarjeta -> pasa a caja cobrada del día
    const cobroRes = cobrarFiadoCuaderno(cuit, 'M-3', 'Tarjeta');
    assert.equal(cobroRes.movimiento.estadoFiscal, ESTADOS_FISCALES.ANOTADO_CUADERNO);
    assert.equal(cobroRes.movimiento.medioCobro, 'Tarjeta');

    // Facturar agrupados M-1 (Efectivo) + M-2 (Transferencia / QR) con el mismo comprobante
    lista = marcarMovimientosFacturados(cuit, ['M-1', 'M-2'], {
      numeroComprobante: '00003-00000105',
      cae: '76501234567890',
      vtoCae: '23/12/2026'
    });
    const m1 = lista.find((x) => x.id === 'M-1');
    const m2 = lista.find((x) => x.id === 'M-2');
    assert.equal(m1.estadoFiscal, ESTADOS_FISCALES.FACTURADO_ARCA);
    assert.equal(m2.estadoFiscal, ESTADOS_FISCALES.FACTURADO_ARCA);
    assert.equal(m1.numeroComprobante, '00003-00000105');
    assert.equal(m2.numeroComprobante, '00003-00000105');

    tablero = calcularTableroDia(lista, '2026-12-13', 'U-1');
    assert.equal(tablero.facturadoHoy, 47000);
  } finally {
    globalThis.window = prevWindow;
  }
});

test('RG 5616 / RG 5866/2026: Consumidor Final < $10M sin DNI, CUIT o >= $10M exige CondicionIVAReceptorId, y CAE DD/MM/AAAA', () => {
  // 1. Menor a $10.000.000 -> 1 toque sin DNI/CUIT
  const cfOk = validarCoherenciaRG5616({
    tipoComprobante: 'Factura C',
    receptorTipo: 'Consumidor Final',
    receptorDocumento: '',
    importe: 250000
  });
  assert.equal(cfOk.ok, true);
  assert.equal(cfOk.docTipo, 99);
  assert.equal(cfOk.CondicionIVAReceptorId, 5);

  // 2. >= $10.000.000 sin documento -> bloqueado
  const cfSobreTope = validarCoherenciaRG5616({
    tipoComprobante: 'Factura C',
    receptorTipo: 'Consumidor Final',
    receptorDocumento: '',
    importe: 10000000
  });
  assert.equal(cfSobreTope.ok, false);

  // 3. CUIT 11 dígitos sin CondicionIVAReceptorId -> bloqueado aunque receptorTipo diga Consumidor Final (nunca sobreescribe con 5)
  const cuitSinCond = validarCoherenciaRG5616({
    tipoComprobante: 'Factura C',
    receptorTipo: 'Consumidor Final',
    receptorDocumento: '30715482912',
    condicionIvaReceptorId: null,
    condicionIvaDescripcion: '',
    importe: 50000
  });
  assert.equal(cuitSinCond.ok, false);

  // 4. CUIT 11 dígitos con CondicionIVAReceptorId = 1 (Responsable Inscripto) -> respeta ID = 1
  const cuitConRi = validarCoherenciaRG5616({
    tipoComprobante: 'Factura C',
    receptorTipo: 'CUIT / DNI específico',
    receptorDocumento: '30-71548291-2',
    condicionIvaReceptorId: 1,
    condicionIvaDescripcion: 'IVA Responsable Inscripto',
    importe: 12500000
  });
  assert.equal(cuitConRi.ok, true);
  assert.equal(cuitConRi.docTipo, 80);
  assert.equal(cuitConRi.CondicionIVAReceptorId, 1);

  // 5. Vencimiento CAE en formato DD/MM/AAAA
  assert.equal(formatFechaAR('20261223'), '23/12/2026');
  assert.equal(formatFechaAR('2026-12-23'), '23/12/2026');
});

test('Reglas Cruzadas Mixtas: tope unificado Cat K, Radar Actividad Secundaria, Art. 20 diferenciado y parámetros físicos', () => {
  const clienteMixto = normalizarCliente({
    Cliente: 'Mixto Norte',
    CUIT: '20301112223',
    Actividad: 'Servicios',
    Categoria_Actual: 'C',
    Tope_Categoria_Actual: 27591480.84,
    Total_Ventas_Facturadas: 18000000,
    Total_Compras_Gastos: 42000000
  });

  const unidades = [
    {
      id: 'U-1',
      nombreComercial: 'Taller Servicios',
      tipo: 'SERVICIOS',
      puntoVentaArca: 1,
      esPrincipal: true,
      superficieM2: 35,
      energiaKwh: 3800,
      alquilerAnual: 2200000
    },
    {
      id: 'U-2',
      nombreComercial: 'Local Comercio',
      tipo: 'COMERCIO',
      puntoVentaArca: 2,
      esPrincipal: false,
      superficieM2: 30,
      energiaKwh: 3200,
      alquilerAnual: 2100000
    }
  ];

  // Secundaria (COMERCIO: 12M) supera a principal (SERVICIOS: 6M)
  const ventas = [
    { id: 'V1', tipoUnidad: 'SERVICIOS', unidadId: 'U-1', importe: 6000000 },
    { id: 'V2', tipoUnidad: 'COMERCIO', unidadId: 'U-2', importe: 12000000 }
  ];

  const reglas = calcularReglasCruzadasMixtas({
    cliente: clienteMixto,
    unidades,
    ventas,
    comprasGastos: [
      { id: 'G1', categoriaGasto: 'Compra de mercadería', tipoUnidad: 'COMERCIO', unidadId: 'U-2', importe: 30000000 },
      { id: 'G2', categoriaGasto: 'Gastos operativos', tipoUnidad: 'COMPARTIDO', importe: 12000000 }
    ]
  });

  assert.equal(reglas.totalIngresosUnificado, 18000000);
  assert.equal(reglas.topeCatKVigente, TOPE_CATEGORIA_K_VIGENTE);
  assert.equal(reglas.radar.porcentajeComercio, 66.7);
  assert.equal(reglas.radar.porcentajeServicios, 33.3);
  assert.equal(reglas.radar.alertaActividadSecundariaSupera, true);

  // Principal = SERVICIOS -> 40% sobre Cat K ($50.644.335,50), con $42M está en alerta preventiva (>= 75%)
  assert.equal(reglas.art20.porcentajeLimiteTexto, '40%');
  assert.equal(reglas.art20.limiteArt20, Math.round(TOPE_CATEGORIA_K_VIGENTE * 0.4 * 100) / 100);
  assert.equal(reglas.art20.alertaPreventiva, true);

  // Parámetros físicos consolidados: 65m² > 60m² (Cat C), 7000kWh > 6700kWh (Cat C), alquiler $4.3M > $3.816M (Cat C)
  assert.equal(reglas.parametrosFisicos.superficieTotalM2, 65);
  assert.equal(reglas.parametrosFisicos.energiaTotalKwh, 7000);
  assert.equal(reglas.parametrosFisicos.alertaParametrosFisicos, true);
  assert.equal(reglas.parametrosFisicos.categoriaMinimaFisicos, 'E');
});

test('Backend payloads incluyen unidadExplotacion, tipoUnidad, medioCobro y estadoFiscal y Modo Demo hace 0 fetch', async () => {
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  globalThis.window = {
    sessionStorage: createMemoryStorage(),
    localStorage: createMemoryStorage()
  };

  try {
    desactivarSesionDemoSessionStorage();

    const capturados = [];
    globalThis.fetch = async (url, opts) => {
      capturados.push({ url, body: JSON.parse(opts.body) });
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true })
      };
    };

    await requestInvoice({
      cuit: '20301112223',
      pin: '1234',
      payload: {
        tipoComprobante: 'Factura C',
        concepto: 'Productos',
        puntoVenta: 3,
        receptorTipo: 'CUIT / DNI específico',
        receptorDocumento: '30715482912',
        CondicionIVAReceptorId: 1,
        condicionIvaDescripcion: 'IVA Responsable Inscripto',
        condicionVenta: 'Transferencia / Mercado Pago',
        medioCobro: 'Transferencia / QR',
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        estadoFiscal: 'FACTURADO_ARCA',
        importe: 95000,
        descripcion: 'Ventas varias - Caja diaria'
      }
    });

    assert.equal(capturados[0].body.payload.CondicionIVAReceptorId, 1);
    assert.equal(capturados[0].body.payload.unidadExplotacion, 'Local / Comercio');
    assert.equal(capturados[0].body.payload.tipoUnidad, 'COMERCIO');
    assert.equal(capturados[0].body.payload.medioCobro, 'Transferencia / QR');
    assert.equal(capturados[0].body.payload.estadoFiscal, 'FACTURADO_ARCA');

    await uploadReceipt({
      cuit: '20301112223',
      pin: '1234',
      payload: {
        clasificacion: 'Compra / Proveedor',
        categoriaGasto: 'Compra de mercadería',
        unidadExplotacion: 'COMPARTIDO',
        tipoUnidad: 'COMPARTIDO',
        medioCobro: 'Efectivo',
        estadoFiscal: 'COMPROBANTE_GASTO',
        importe: 45000,
        archivoBase64: 'QUJD'
      }
    });

    const uploadBody = capturados[1].body;
    assert.equal(uploadBody.unidadExplotacion, 'COMPARTIDO');
    assert.equal(uploadBody.tipoUnidad, 'COMPARTIDO');
    assert.equal(uploadBody.medioCobro, 'Efectivo');
    assert.equal(uploadBody.estadoFiscal, 'COMPROBANTE_GASTO');

    await registrarMovimientoCuaderno({
      cuit: '20301112223',
      pin: '1234',
      payload: {
        importe: 18000,
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        medioCobro: 'Efectivo',
        estadoFiscal: 'ANOTADO_CUADERNO'
      }
    });
    assert.equal(capturados[2].body.action, 'registrarMovimientoCuaderno');
    assert.equal(capturados[2].body.estadoFiscal, 'ANOTADO_CUADERNO');

    await cerrarCajaDiaria({
      cuit: '20301112223',
      pin: '1234',
      payload: {
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        totalVendidoHoy: 65000
      }
    });
    assert.equal(capturados[3].body.action, 'cerrarCajaDiaria');
    assert.equal(capturados[3].body.estadoFiscal, 'CIERRE_CAJA');

    // Modo Demo: 0 fetch
    let fetchDemo = 0;
    globalThis.fetch = async () => {
      fetchDemo += 1;
      throw new Error('No debe llamar fetch en Demo');
    };
    const resDemo = await registrarMovimientoCuaderno({
      cuit: '20000000000',
      pin: '0000',
      isDemo: true,
      payload: { importe: 5000 }
    });
    assert.equal(resDemo.ok, true);
    assert.equal(resDemo.demo, true);
    assert.equal(fetchDemo, 0);
  } finally {
    desactivarSesionDemoSessionStorage();
    globalThis.window = prevWindow;
    globalThis.fetch = prevFetch;
  }
});

test('Caja Rápida: editar, eliminar con bloqueo FACTURADO_ARCA, ajustes de cambio/retiro y PDF', async () => {
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage()
  };

  try {
    const cuit = '20305556667';
    agregarMovimientoCuaderno(cuit, {
      id: 'E-1',
      fecha: '2026-12-13',
      importe: 10000,
      medioCobro: 'Efectivo',
      detalle: 'Venta editable',
      unidadId: 'U-1',
      tipoUnidad: 'COMERCIO'
    });
    agregarMovimientoCuaderno(cuit, {
      id: 'E-2',
      fecha: '2026-12-13',
      importe: 25000,
      medioCobro: 'Transferencia / QR',
      detalle: 'Venta a eliminar',
      unidadId: 'U-1',
      tipoUnidad: 'COMERCIO'
    });

    // Editar E-1 (aún no facturado)
    const edOk = editarMovimientoCuaderno(cuit, 'E-1', {
      importe: 12000,
      detalle: 'Venta editada',
      medioCobro: 'Efectivo'
    });
    assert.equal(edOk.ok, true);
    assert.equal(edOk.movimiento.importe, 12000);
    assert.equal(edOk.movimiento.detalle, 'Venta editada');

    // Eliminar E-2 (aún no facturado)
    const delOk = eliminarMovimientoCuaderno(cuit, 'E-2');
    assert.equal(delOk.ok, true);

    // Ingreso de cambio (+) $5.000 y Retiro de efectivo (-) $2.000
    agregarAjusteEfectivoCuaderno(cuit, {
      id: 'A-1',
      fecha: '2026-12-13',
      subtipoAjuste: SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO,
      importe: 5000,
      detalle: 'Saldo inicial cambio',
      unidadId: 'U-1'
    });
    agregarAjusteEfectivoCuaderno(cuit, {
      id: 'A-2',
      fecha: '2026-12-13',
      subtipoAjuste: SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA,
      importe: 2000,
      detalle: 'Retiro caja',
      unidadId: 'U-1'
    });

    const movs = leerMovimientosCuaderno(cuit);
    const tablero = calcularTableroDia(movs, '2026-12-13', 'U-1');
    // Vendido Hoy = 12000 (los ajustes NO suman a vendidoHoy)
    assert.equal(tablero.vendidoHoy, 12000);
    // Efectivo en Caja = 12000 + 5000 - 2000 = 15000
    assert.equal(tablero.efectivoEnCaja, 15000);
    assert.equal(tablero.ingresosCambioHoy, 5000);
    assert.equal(tablero.retirosEfectivoHoy, 2000);

    // Sprint 2 (P0-07): Reglas mixtas / tope fiscal ARCA 12m solo computan facturas EMITIDAS
    // (ni ajustes de efectivo ni ventas sin facturar de Caja Rápida inflan el tope fiscal)
    const reglas = calcularReglasCruzadasMixtas({
      cliente: { CUIT: cuit, Categoria_Actual: 'C', Actividad: 'Comercio' },
      unidades: [{ id: 'U-1', nombreComercial: 'Local', tipo: 'COMERCIO', puntoVentaArca: 1, esPrincipal: true }],
      ventas: [],
      comprasGastos: [],
      movimientosCuaderno: movs
    });
    assert.equal(reglas.totalIngresosUnificado, 0);
    assert.equal(reglas.facturacion12mOficial, 0);

    // Facturar E-1 y verificar bloqueo de edición y borrado
    marcarMovimientosFacturados(cuit, ['E-1'], {
      numeroComprobante: '00001-00000010',
      cae: '76500000000001'
    });
    const edBloq = editarMovimientoCuaderno(cuit, 'E-1', { importe: 999 });
    assert.equal(edBloq.ok, false);
    assert.equal(edBloq.bloqueadoArca, true);
    assert.equal(edBloq.error, MENSAJE_BLOQUEO_FACTURADO_ARCA);

    const delBloq = eliminarMovimientoCuaderno(cuit, 'E-1');
    assert.equal(delBloq.ok, false);
    assert.equal(delBloq.bloqueadoArca, true);
    assert.equal(delBloq.error, MENSAJE_BLOQUEO_FACTURADO_ARCA);

    // Exportar PDF de movimientos de Caja
    const pdfBlob = generarPdfMovimientosCaja({
      cliente: { Cliente: 'Local Prueba', CUIT: cuit },
      unidadActiva: { nombreComercial: 'Local', tipo: 'COMERCIO', puntoVentaArca: 1 },
      fechaISO: '2026-12-13',
      tablero,
      movimientos: movs
    });
    assert.ok(pdfBlob instanceof Blob);
    assert.equal(pdfBlob.type, 'application/pdf');
    assert.ok(pdfBlob.size > 500);
  } finally {
    globalThis.window = prevWindow;
  }
});
