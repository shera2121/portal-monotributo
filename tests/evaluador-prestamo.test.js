import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  calcularCftEstimadoAnual,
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

test('evaluarPrestamo calcula devolvesPorCada100, alertaCftOculto y veredictos VERDE/AMARILLO/ROJO', () => {
  const resumenHolgado = {
    totalCobradoMes: 2000000,
    gastosMes: 200000,
    totalReservaYColchon: 350000,
    limiteLibre: 1450000
  };

  // VERDE: cuota chica (10% del disponible), CFT <= 65% (24 cuotas de 50k sobre 1M => CFT ~22.6%), destino INVERSION
  const verde = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 24,
    valorCuota: 50000,
    destino: 'INVERSION',
    resumenMes: resumenHolgado
  });
  assert.equal(verde.semaforo, 'VERDE');
  assert.equal(verde.devolvesPorCada100, 120);
  assert.equal(verde.totalADevolver, 1200000);
  assert.equal(verde.costoExtra, 200000);
  assert.equal(verde.alertaCftOculto, false);
  assert.equal(verde.puedePagarlo, true);
  assert.equal(verde.nuevoLimiteLibre, 1400000);
  assert.match(verde.consejoEstudio, /Podés pagarlo tranquilo/i);

  // AMARILLO: mismo préstamo razonable pero destino GASTOS_DEUDAS + alerta CFT oculto si declaran 5%
  const amarillo = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 24,
    valorCuota: 50000,
    destino: 'GASTOS_DEUDAS',
    cftInformado: 5,
    resumenMes: resumenHolgado
  });
  assert.equal(amarillo.semaforo, 'AMARILLO');
  assert.equal(amarillo.alertaCftOculto, true);
  assert.match(amarillo.consejoEstudio, /evaluá bien el CFT/i);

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

  // ROJO por CFT > 110% incluso con disponible suficiente
  const rojoPorCft = evaluarPrestamo({
    montoRecibido: 100000,
    cantidadCuotas: 6,
    valorCuota: 25000,
    destino: 'INVERSION',
    resumenMes: resumenHolgado
  });
  assert.equal(rojoPorCft.semaforo, 'ROJO');
  assert.ok(rojoPorCft.cftEstimadoAnual > 110);

  // Sin ingresos cargados en el mes: puedePagarlo es null y pide cargar ingresos
  const sinIngresos = evaluarPrestamo({
    montoRecibido: 1000000,
    cantidadCuotas: 24,
    valorCuota: 50000,
    destino: 'INVERSION',
    resumenMes: { totalCobradoMes: 0, limiteLibre: 0 }
  });
  assert.equal(sinIngresos.puedePagarlo, null);
  assert.match(sinIngresos.consejoEstudio, /Registrá tus cobros del mes/i);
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
});
