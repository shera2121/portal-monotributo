import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ESTADOS_FISCALES,
  SUBTIPOS_AJUSTE_EFECTIVO,
  TIPOS_MOVIMIENTO_CUADERNO
} from '../src/utils/cuadernoVentas.js';
import {
  PORCENTAJE_COLCHON_FINANCIERO,
  calcularResumenFinancieroInicio
} from '../src/utils/resumenFinancieroInicio.js';

const PERIODO = '2026-12';

test('Calcula exactamente el colchón del 15%, reserva de Monotributo y límite libre', () => {
  const cliente = {
    Categoria_Actual: 'C',
    Dia_Vencimiento: 20,
    Importe_Cuota: 80000,
    cuotaDesglose: { impuesto: 20000, sipa: 20000, obraSocial: 25500, iibb: 14500, total: 80000 }
  };

  const ventas = [
    {
      id: 'V-1',
      tipoComprobante: 'Factura C',
      fecha: '2026-12-05',
      periodo: PERIODO,
      condicionVenta: 'Transferencia / Mercado Pago',
      estadoPago: 'Cobrada',
      importe: 600000
    },
    {
      id: 'V-2',
      tipoComprobante: 'Factura C',
      fecha: '2026-12-08',
      periodo: PERIODO,
      condicionVenta: 'Contado',
      estadoPago: 'Cobrada',
      importe: 400000
    }
  ];

  const comprasGastos = [
    {
      id: 'G-1',
      clasificacion: 'Gasto operativo',
      fecha: '2026-12-06',
      periodo: PERIODO,
      importe: 220000
    }
  ];

  const res = calcularResumenFinancieroInicio({
    cliente,
    ventas,
    comprasGastos,
    movimientosCuaderno: [],
    hasComercio: false,
    periodo: PERIODO
  });

  assert.equal(PORCENTAJE_COLCHON_FINANCIERO, 0.15);
  assert.equal(res.totalCobradoMes, 1000000);
  assert.equal(res.efectivoEnCaja, 400000);
  assert.equal(res.bancoBilletera, 600000);
  assert.equal(res.gastosMes, 220000);
  assert.equal(res.reservaMonotributo, 80000);
  assert.equal(res.colchonFinanciero, 150000); // 15% de 1.000.000
  assert.equal(res.reservaYColchon, 230000);
  assert.equal(res.limiteLibre, 550000); // 1.000.000 - 220.000 - 80.000 - 150.000
  assert.equal(res.recomendacion.codigo, 'OK_MONOTRIBUTO_PENDIENTE');
  assert.match(res.recomendacion.texto, /80\.000,00.*150\.000,00.*550\.000,00/);
});

test('Evita doble conteo del Monotributo cuando ya existe un gasto Pago VEP / Monotributo en el mes', () => {
  const cliente = {
    Categoria_Actual: 'C',
    Dia_Vencimiento: 20,
    Importe_Cuota: 80520.12
  };

  const ventas = [
    {
      id: 'V-1',
      tipoComprobante: 'Factura C',
      fecha: '2026-12-05',
      periodo: PERIODO,
      condicionVenta: 'Transferencia / Mercado Pago',
      estadoPago: 'Cobrada',
      importe: 500000
    }
  ];

  const comprasGastos = [
    {
      id: 'G-VEP',
      clasificacion: 'Pago VEP / Monotributo',
      fecha: '2026-12-10',
      periodo: PERIODO,
      importe: 80520.12
    },
    {
      id: 'G-2',
      clasificacion: 'Gasto operativo',
      fecha: '2026-12-11',
      periodo: PERIODO,
      importe: 100000
    }
  ];

  const res = calcularResumenFinancieroInicio({
    cliente,
    ventas,
    comprasGastos,
    hasComercio: false,
    periodo: PERIODO
  });

  assert.equal(res.monotributoYaPagadoEnMes, true);
  assert.equal(res.reservaMonotributo, 0);
  assert.equal(res.gastosMes, 180520.12);
  assert.equal(res.colchonFinanciero, 75000);
  assert.equal(res.limiteLibre, 244479.88);
  assert.equal(res.recomendacion.codigo, 'OK_MONOTRIBUTO_CUBIERTO');
  assert.match(res.recomendacion.texto, /cubriste tus gastos y el Monotributo/i);
});

test('Excluye AJUSTE_EFECTIVO de totalCobradoMes (impactando solo Efectivo en caja) y evita doble conteo caja-ARCA', () => {
  const cliente = { Categoria_Actual: 'B', Importe_Cuota: 0, esExentoCuota: true };

  const ventas = [
    {
      id: 'V-ARCA',
      tipoComprobante: 'Factura C',
      fecha: '2026-12-15',
      periodo: PERIODO,
      condicionVenta: 'Transferencia / Mercado Pago',
      estadoPago: 'Cobrada',
      importe: 100000
    }
  ];

  const movimientosCuaderno = [
    {
      id: 'AJU-1',
      fecha: '2026-12-15',
      importe: 25000,
      tipoMovimiento: TIPOS_MOVIMIENTO_CUADERNO.AJUSTE_EFECTIVO,
      subtipoAjuste: SUBTIPOS_AJUSTE_EFECTIVO.INGRESO_CAMBIO,
      estadoFiscal: ESTADOS_FISCALES.AJUSTE_EFECTIVO
    },
    {
      id: 'AJU-2',
      fecha: '2026-12-15',
      importe: 5000,
      tipoMovimiento: TIPOS_MOVIMIENTO_CUADERNO.AJUSTE_EFECTIVO,
      subtipoAjuste: SUBTIPOS_AJUSTE_EFECTIVO.RETIRO_CAJA,
      estadoFiscal: ESTADOS_FISCALES.AJUSTE_EFECTIVO
    },
    {
      id: 'CUAD-EF',
      fecha: '2026-12-15',
      importe: 40000,
      medioCobro: 'Efectivo',
      estadoFiscal: ESTADOS_FISCALES.ANOTADO_CUADERNO
    },
    {
      id: 'CUAD-DIG-FACT',
      fecha: '2026-12-15',
      importe: 100000,
      medioCobro: 'Transferencia / QR',
      estadoFiscal: ESTADOS_FISCALES.FACTURADO_ARCA // Ya en ventas ARCA -> no se duplica
    },
    {
      id: 'CUAD-FIADO',
      fecha: '2026-12-15',
      importe: 30000,
      medioCobro: 'A cobrar / Fiado',
      estadoFiscal: ESTADOS_FISCALES.FIADO_PENDIENTE
    }
  ];

  const res = calcularResumenFinancieroInicio({
    cliente,
    ventas,
    comprasGastos: [],
    movimientosCuaderno,
    hasComercio: true,
    periodo: PERIODO
  });

  // Efectivo en caja = 40.000 venta efectivo + 25.000 cambio - 5.000 retiro = 60.000
  assert.equal(res.efectivoEnCaja, 60000);
  // Banco/Billetera = 100.000 ARCA (sin duplicar CUAD-DIG-FACT)
  assert.equal(res.bancoBilletera, 100000);
  // Te deben = 30.000 fiado
  assert.equal(res.teDeben, 30000);
  // Total cobrado mes = 100.000 digital ARCA + 40.000 efectivo cuaderno = 140.000 (excluye +25k/-5k ajustes y fiado)
  assert.equal(res.totalCobradoMes, 140000);
  assert.equal(res.colchonFinanciero, 21000); // 15% de 140.000
});

test('Emite los 3 escenarios de recomendación restantes (sin ingresos, déficit con cobrables y déficit sin cobrables)', () => {
  // 1. SIN_INGRESOS
  const sinIngresos = calcularResumenFinancieroInicio({
    cliente: { Categoria_Actual: 'A', Importe_Cuota: 50000 },
    ventas: [],
    comprasGastos: [{ id: 'G-1', fecha: '2026-12-03', periodo: PERIODO, importe: 20000 }],
    periodo: PERIODO
  });
  assert.equal(sinIngresos.totalCobradoMes, 0);
  assert.equal(sinIngresos.recomendacion.codigo, 'SIN_INGRESOS');
  assert.match(sinIngresos.recomendacion.texto, /Registrá tus cobros o facturas del mes/i);

  // 2. DEFICIT_CON_COBRABLES
  const deficitConCobrables = calcularResumenFinancieroInicio({
    cliente: { Categoria_Actual: 'C', Importe_Cuota: 80000 },
    ventas: [
      {
        id: 'V-1',
        tipoComprobante: 'Factura C',
        fecha: '2026-12-05',
        periodo: PERIODO,
        condicionVenta: 'Transferencia / Mercado Pago',
        estadoPago: 'Cobrada',
        importe: 100000
      },
      {
        id: 'V-PEND',
        tipoComprobante: 'Factura C',
        fecha: '2026-12-06',
        periodo: PERIODO,
        condicionVenta: 'Cuenta Corriente',
        estadoPago: 'Pendiente de Cobro',
        montoCancelado: 0,
        importe: 250000
      }
    ],
    comprasGastos: [{ id: 'G-1', fecha: '2026-12-07', periodo: PERIODO, importe: 120000 }],
    periodo: PERIODO
  });
  assert.equal(deficitConCobrables.gastosSuperanCobrado, true);
  assert.equal(deficitConCobrables.teDeben, 250000);
  assert.equal(deficitConCobrables.recomendacion.codigo, 'DEFICIT_CON_COBRABLES');
  assert.equal(deficitConCobrables.recomendacion.accion?.tipo, 'cobros');
  assert.match(deficitConCobrables.recomendacion.texto, /250\.000,00.*reclamar esos pendientes/i);

  // 3. DEFICIT_SIN_COBRABLES
  const deficitSinCobrables = calcularResumenFinancieroInicio({
    cliente: { Categoria_Actual: 'C', Importe_Cuota: 80000 },
    ventas: [
      {
        id: 'V-1',
        tipoComprobante: 'Factura C',
        fecha: '2026-12-05',
        periodo: PERIODO,
        condicionVenta: 'Contado',
        estadoPago: 'Cobrada',
        importe: 100000
      }
    ],
    comprasGastos: [{ id: 'G-1', fecha: '2026-12-07', periodo: PERIODO, importe: 90000 }],
    periodo: PERIODO
  });
  // Gastos 90k + Cuota 80k = 170k vs 100k cobrados => faltante 70k
  assert.equal(deficitSinCobrables.gastosSuperanCobrado, true);
  assert.equal(deficitSinCobrables.faltanteParaCubrir, 70000);
  assert.equal(deficitSinCobrables.recomendacion.codigo, 'DEFICIT_SIN_COBRABLES');
  assert.match(deficitSinCobrables.recomendacion.texto, /70\.000,00.*Frená gastos no esenciales/i);
});

test('InicioTab respeta jerarquía vertical: semáforo compacto -> botones -> Tu plata este mes -> Para revisar hoy -> INFO ARCA', () => {
  const inicioSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'InicioTab.jsx'),
    'utf8'
  );

  const idxSemaforo = inicioSrc.indexOf('TIRA COMPACTA DE MONOTRIBUTO');
  const idxBotones = inicioSrc.indexOf('BOTONES RÁPIDOS PRINCIPALES');
  const idxPlata = inicioSrc.indexOf('Tu plata este mes');
  const idxRevisar = inicioSrc.indexOf('Para revisar hoy');
  const idxInfoArca = inicioSrc.indexOf('<NovedadesBanner novedades={novedades} />');

  assert.ok(idxSemaforo !== -1 && idxBotones > idxSemaforo);
  assert.ok(idxPlata > idxBotones);
  assert.ok(idxRevisar > idxPlata);
  assert.ok(idxInfoArca > idxRevisar);

  assert.match(inicioSrc, /Según los movimientos registrados este mes/);
  assert.match(inicioSrc, /Efectivo en caja/);
  assert.match(inicioSrc, /Banco \/ Billetera/);
  assert.match(inicioSrc, /Te deben/);
  assert.match(inicioSrc, /Tus gastos/);
  assert.match(inicioSrc, /Reserva \+ Colchón 15%/);
  assert.match(inicioSrc, /sin tocar tus pagos ni tu colchón/);
});
