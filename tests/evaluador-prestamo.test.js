import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  REFERENCIA_CFT_ARGENTINA,
  calcularCftEstimadoAnual,
  clasificarNivelCft,
  evaluarPrestamo,
  leerPrestamosCliente,
  guardarPrestamosCliente,
  crearPrestamoActivo,
  registrarPagoCuotaPrestamo,
  deshacerPagoCuotaMes,
  construirUrlWhatsappPrestamo
} from '../src/utils/evaluadorPrestamo.js';

test('calcularCftEstimadoAnual resuelve CFT anual con búsqueda binaria y maneja tasa 0%', () => {
  // 1.000.000 en 12 cuotas de 120.000 => ~6,11% mensual => 103,7% anual efectivo
  const cft = calcularCftEstimadoAnual(1000000, 12, 120000);
  assert.ok(cft >= 103 && cft <= 104.5, `CFT esperado ~103.7%, obtenido ${cft}%`);

  // Sin interés (devuelve igual o menos que lo recibido) => 0%
  assert.equal(calcularCftEstimadoAnual(100000, 10, 10000), 0);
  assert.equal(calcularCftEstimadoAnual(0, 12, 10000), 0);
});

test('evaluarPrestamo usa umbrales reales Argentina Dic. 2026: VERDE <= 135%, AMARILLO 136-195%, ROJO > 195% o > 45% margen', () => {
  assert.equal(REFERENCIA_CFT_ARGENTINA.pisoBancarioPreferencial, 95);
  assert.equal(REFERENCIA_CFT_ARGENTINA.techoBancarioEstandar, 135);
  assert.equal(REFERENCIA_CFT_ARGENTINA.techoMercadoMedioAlto, 195);
  assert.equal(REFERENCIA_CFT_ARGENTINA.techoGastosDeudas, 160);

  assert.equal(clasificarNivelCft(85).label, 'Muy buena tasa (piso bancario)');
  assert.equal(clasificarNivelCft(125).label, 'Tasa bancaria estándar (Argentina)');
  assert.equal(clasificarNivelCft(160).label, 'Tasa media-alta (compará antes con tu banco)');
  assert.equal(clasificarNivelCft(220).label, 'Tasa muy cara (nivel fintech / financiera)');

  const resumenHolgado = {
    totalCobradoMes: 2000000,
    gastosMes: 200000,
    totalReservaYColchon: 350000,
    limiteLibre: 1450000
  };

  // VERDE (piso bancario): 24 cuotas de 50k sobre 1M => CFT ~22.6%
  const verdePiso = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 24,
    valorCuota: 50000,
    destino: 'INVERSION',
    resumenMes: resumenHolgado
  });
  assert.equal(verdePiso.semaforo, 'VERDE');
  assert.equal(verdePiso.nivelCft, 'Muy buena tasa (piso bancario)');
  assert.equal(verdePiso.devolvesPorCada100, 120);
  assert.equal(verdePiso.totalADevolver, 1200000);
  assert.equal(verdePiso.costoExtra, 200000);
  assert.equal(verdePiso.alertaCftOculto, false);
  assert.equal(verdePiso.puedePagarlo, true);
  assert.equal(verdePiso.nuevoLimiteLibre, 1400000);
  assert.match(verdePiso.consejoEstudio, /Podés pagarlo tranquilo/i);

  // VERDE (rango Banco Nación ~125% CFTEA): 12 cuotas de 128.000 sobre 1.000.000 => ~125.6% CFTEA, cuota < 30% margen
  const verdeBancoNacion = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 12,
    valorCuota: 128000,
    destino: 'INVERSION',
    resumenMes: resumenHolgado
  });
  assert.ok(
    verdeBancoNacion.cftEstimadoAnual >= 120 && verdeBancoNacion.cftEstimadoAnual <= 135,
    `CFTEA esperado ~125%, obtenido ${verdeBancoNacion.cftEstimadoAnual}%`
  );
  assert.equal(verdeBancoNacion.semaforo, 'VERDE');
  assert.equal(verdeBancoNacion.nivelCft, 'Tasa bancaria estándar (Argentina)');
  assert.match(verdeBancoNacion.consejoEstudio, /promedio bancario actual/i);

  // AMARILLO por tasa media-alta (~160% CFTEA): 12 cuotas de 138.000 sobre 1.000.000 => ~156% CFTEA
  const amarilloMediaAlta = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 12,
    valorCuota: 138000,
    destino: 'INVERSION',
    resumenMes: resumenHolgado
  });
  assert.ok(
    amarilloMediaAlta.cftEstimadoAnual > 135 && amarilloMediaAlta.cftEstimadoAnual <= 195,
    `CFTEA esperado 136%-195%, obtenido ${amarilloMediaAlta.cftEstimadoAnual}%`
  );
  assert.equal(amarilloMediaAlta.semaforo, 'AMARILLO');
  assert.equal(amarilloMediaAlta.nivelCft, 'Tasa media-alta (compará antes con tu banco)');

  // AMARILLO: mismo préstamo piso pero destino GASTOS_DEUDAS + alerta CFT oculto si declaran 5%
  const amarilloGastos = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 24,
    valorCuota: 50000,
    destino: 'GASTOS_DEUDAS',
    cftInformado: 5,
    resumenMes: resumenHolgado
  });
  assert.equal(amarilloGastos.semaforo, 'AMARILLO');
  assert.equal(amarilloGastos.alertaCftOculto, true);
  assert.match(amarilloGastos.consejoEstudio, /endeudarse para gastos fijos o deudas requiere cuidado/i);

  // ROJO: cuota supera el disponible libre mensual
  const rojoPorCapacidad = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 12,
    valorCuota: 120000,
    destino: 'INVERSION',
    resumenMes: {
      totalCobradoMes: 500000,
      gastosMes: 350000,
      totalReservaYColchon: 100000,
      limiteLibre: 50000
    }
  });
  assert.equal(rojoPorCapacidad.semaforo, 'ROJO');
  assert.equal(rojoPorCapacidad.puedePagarlo, false);
  assert.equal(rojoPorCapacidad.faltanteMensual, 70000);
  assert.match(rojoPorCapacidad.consejoEstudio, /no te alcanza/i);

  // ROJO por peso > 45% del disponible libre aunque tenga tasa baja
  const rojoPorPeso45 = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 24,
    valorCuota: 500000,
    destino: 'INVERSION',
    resumenMes: {
      totalCobradoMes: 1500000,
      gastosMes: 300000,
      totalReservaYColchon: 200000,
      limiteLibre: 1000000
    }
  });
  assert.equal(rojoPorPeso45.semaforo, 'ROJO');
  assert.match(rojoPorPeso45.consejoEstudio, /45%/);

  // ROJO por CFTEA > 195% (fintech/billetera cara): 6 cuotas de 25.000 sobre 100.000 (~242% CFTEA)
  const rojoPorCft = evaluarPrestamo({
    montoRecibido: 100000,
    cantidadCuotas: 6,
    valorCuota: 25000,
    destino: 'INVERSION',
    resumenMes: resumenHolgado
  });
  assert.equal(rojoPorCft.semaforo, 'ROJO');
  assert.ok(rojoPorCft.cftEstimadoAnual > 195);
  assert.equal(rojoPorCft.nivelCft, 'Tasa muy cara (nivel fintech / financiera)');

  // Sin ingresos cargados en el mes: puedePagarlo es null y pide cargar ingresos
  const sinIngresos = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 24,
    valorCuota: 50000,
    destino: 'INVERSION',
    resumenMes: { totalCobradoMes: 0, limiteLibre: 0 }
  });
  assert.equal(sinIngresos.puedePagarlo, null);
  assert.match(sinIngresos.consejoEstudio, /registrá tus ingresos en Inicio/i);
});

test('gestión de préstamos: crear, registrar pago mensual, evitar duplicado, deshacer y finalizar', () => {
  const p = crearPrestamoActivo({
    id: 'PRES-TEST-1',
    nombre: 'Préstamo Banco Test',
    montoRecibido: 300000,
    cantidadCuotas: 2,
    valorCuota: 170000,
    destino: 'INVERSION',
    medioIngreso: 'BANCO',
    fechaIngreso: '2026-12-02',
    registrarIngresoEnCaja: true,
    cuotasYaPagadas: 0
  });
  assert.equal(p.estado, 'ACTIVO');
  assert.equal(p.cuotasPagadas, 0);

  // Pago cuota 1 en 2026-12
  const r1 = registrarPagoCuotaPrestamo(p, {
    fecha: '2026-12-10',
    mesKey: '2026-12',
    medioPago: 'BANCO',
    monto: 170000
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.prestamo.cuotasPagadas, 1);
  assert.equal(r1.prestamo.estado, 'ACTIVO');
  assert.equal(r1.pago.numeroCuota, 1);

  // Evita pago duplicado en el mismo mesKey
  const rDup = registrarPagoCuotaPrestamo(r1.prestamo, {
    fecha: '2026-12-12',
    mesKey: '2026-12',
    medioPago: 'EFECTIVO'
  });
  assert.equal(rDup.ok, false);
  assert.equal(rDup.duplicadoMes, true);

  // Deshacer pago 2026-12 vuelve a 0 pagadas
  const rUndo = deshacerPagoCuotaMes(r1.prestamo, '2026-12');
  assert.equal(rUndo.ok, true);
  assert.equal(rUndo.prestamo.cuotasPagadas, 0);
  assert.equal(rUndo.prestamo.pagos.length, 0);

  // Paga cuota 1 en 2026-12 y cuota 2 en 2027-01 => FINALIZADO
  const rP1 = registrarPagoCuotaPrestamo(rUndo.prestamo, {
    fecha: '2026-12-10',
    mesKey: '2026-12',
    medioPago: 'BANCO'
  });
  const rP2 = registrarPagoCuotaPrestamo(rP1.prestamo, {
    fecha: '2027-01-10',
    mesKey: '2027-01',
    medioPago: 'EFECTIVO'
  });
  assert.equal(rP2.ok, true);
  assert.equal(rP2.prestamo.cuotasPagadas, 2);
  assert.equal(rP2.prestamo.estado, 'FINALIZADO');
});

test('persistencia de préstamos (entorno Node sin window) y WhatsApp URL', () => {
  assert.deepEqual(leerPrestamosCliente('20-12345678-9'), []);
  const guardados = guardarPrestamosCliente('20-12345678-9', [{ id: 'P1' }]);
  assert.equal(guardados.length, 1);

  const url = construirUrlWhatsappPrestamo({
    cliente: { Cliente: 'Juan Perez', CUIT: '20123456789', whatsappEstudio: '3874000000' },
    evaluacion: {
      montoRecibido: 500000,
      cantidadCuotas: 6,
      valorCuota: 95000,
      totalADevolver: 570000,
      cftEstimadoAnual: 52.4,
      destino: 'INVERSION',
      puedePagarlo: true,
      nuevoLimiteLibre: 400000
    },
    nombre: 'Banco Macro'
  });
  assert.match(url, /^https:\/\/wa\.me\/5493874000000\?text=/);
  assert.match(decodeURIComponent(url), /CFT estimado: 52\.4% anual/);
});

test('EvaluadorPrestamoModal posee las 2 solapas, alta de ingreso y pago/deshacer de cuotas', () => {
  const modalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'EvaluadorPrestamoModal.jsx'),
    'utf8'
  );
  assert.match(modalSrc, /Evaluar préstamo/);
  assert.match(modalSrc, /Mis préstamos/);
  assert.match(modalSrc, /Lo saqué — Registrar ingreso y sumar cuota a Reserva/);
  assert.match(modalSrc, /Consultar este préstamo con GR Estudio/);
  assert.match(modalSrc, /Pagar cuota de este mes/);
  assert.match(modalSrc, /Deshacer/);
  assert.match(modalSrc, /Préstamos finalizados/);
  assert.match(modalSrc, /Referencia bancos Argentina \(Dic\. 2026\)/);
  assert.match(modalSrc, /evaluacion\.nivelCft/);
});
