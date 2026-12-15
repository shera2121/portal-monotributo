import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  PLANTILLAS_GASTOS_FIJOS,
  crearGastoFijo,
  deshacerPagoGastoFijoMes,
  editarGastoFijo,
  eliminarGastoFijo,
  estaGastoFijoPagadoEnMes,
  guardarGastosFijosCliente,
  leerGastosFijosCliente,
  marcarGastoFijoPagadoMes,
  normalizarClasificacionGastoFijo
} from '../src/utils/gastosFijos.js';

test('crearGastoFijo, plantillas rápidas y normalización de clasificación', () => {
  assert.ok(PLANTILLAS_GASTOS_FIJOS.length >= 5);
  assert.equal(normalizarClasificacionGastoFijo('Gastos operativos'), 'Gasto operativo');
  assert.equal(normalizarClasificacionGastoFijo('Honorarios Estudio'), 'Pago Honorarios');
  assert.equal(normalizarClasificacionGastoFijo('Pago Honorarios'), 'Pago Honorarios');

  const gf = crearGastoFijo({
    id: 'GF-1',
    nombre: '  Alquiler local  ',
    monto: 220000,
    clasificacionGasto: 'Gastos operativos'
  });

  assert.equal(gf.id, 'GF-1');
  assert.equal(gf.nombre, 'Alquiler local');
  assert.equal(gf.monto, 220000);
  assert.equal(gf.clasificacionGasto, 'Gasto operativo');
  assert.equal(gf.activo, true);
  assert.deepEqual(gf.pagosPorMes, {});
});

test('marcarGastoFijoPagadoMes (con y sin boleta), deshacer pago y reinicio automático al cambiar de mesKey', () => {
  const base = crearGastoFijo({
    id: 'GF-ALQ',
    nombre: 'Alquiler',
    monto: 180000,
    clasificacionGasto: 'Gasto operativo'
  });

  // Pago con boleta en diciembre 2026
  const pagadoConBoleta = marcarGastoFijoPagadoMes(base, {
    mesKey: '2026-12',
    viaComprobante: true,
    fecha: '2026-12-05'
  });
  assert.equal(estaGastoFijoPagadoEnMes(pagadoConBoleta, '2026-12'), true);
  assert.equal(pagadoConBoleta.pagosPorMes['2026-12'].viaComprobante, true);
  assert.equal(pagadoConBoleta.pagosPorMes['2026-12'].medioPago, undefined);

  // Reinicio automático el mes siguiente: en 2027-01 figura pendiente automáticamente
  assert.equal(estaGastoFijoPagadoEnMes(pagadoConBoleta, '2027-01'), false);

  // Pago sin boleta en enero 2027 por EFECTIVO
  const pagadoSinBoleta = marcarGastoFijoPagadoMes(pagadoConBoleta, {
    mesKey: '2027-01',
    viaComprobante: false,
    medioPago: 'EFECTIVO',
    fecha: '2027-01-03'
  });
  assert.equal(estaGastoFijoPagadoEnMes(pagadoSinBoleta, '2027-01'), true);
  assert.equal(pagadoSinBoleta.pagosPorMes['2027-01'].viaComprobante, false);
  assert.equal(pagadoSinBoleta.pagosPorMes['2027-01'].medioPago, 'EFECTIVO');

  // Deshacer pago de enero mantiene diciembre intacto
  const revertido = deshacerPagoGastoFijoMes(pagadoSinBoleta, '2027-01');
  assert.equal(estaGastoFijoPagadoEnMes(revertido, '2027-01'), false);
  assert.equal(estaGastoFijoPagadoEnMes(revertido, '2026-12'), true);
});

test('editarGastoFijo, eliminarGastoFijo y persistencia segura sin window', () => {
  assert.deepEqual(leerGastosFijosCliente('20-12345678-9'), []);
  const gf1 = crearGastoFijo({ id: 'GF-1', nombre: 'Luz', monto: 45000 });
  const gf2 = crearGastoFijo({ id: 'GF-2', nombre: 'Internet', monto: 30000 });

  const editada = editarGastoFijo([gf1, gf2], 'GF-1', { monto: 52000 });
  assert.equal(editada[0].monto, 52000);
  assert.equal(editada[1].monto, 30000);

  const filtrada = eliminarGastoFijo(editada, 'GF-2');
  assert.equal(filtrada.length, 1);
  assert.equal(filtrada[0].id, 'GF-1');

  const guardada = guardarGastosFijosCliente('20-12345678-9', filtrada);
  assert.equal(guardada.length, 1);
});

test('UI: GastosFijosModal, EvaluadorPrestamoModal (retoques) y CargarComprobanteTab integran los flujos pedidos', () => {
  const modalGastosSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'GastosFijosModal.jsx'),
    'utf8'
  );
  assert.match(modalGastosSrc, /Gastos fijos mensuales/);
  assert.match(modalGastosSrc, /Pagar y subir boleta/);
  assert.match(modalGastosSrc, /Pagado sin boleta/);
  assert.match(modalGastosSrc, /Deshacer/);

  const modalPrestamosSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'EvaluadorPrestamoModal.jsx'),
    'utf8'
  );
  assert.match(modalPrestamosSrc, /Evaluá si te conviene sin mezclar tus ventas/);
  assert.match(modalPrestamosSrc, /placeholder="Otro"/);

  const cargarSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'CargarComprobanteTab.jsx'),
    'utf8'
  );
  assert.match(cargarSrc, /gastoFijoPrecargado/);
  assert.match(cargarSrc, /onGastoFijoPagadoConBoleta/);
});
