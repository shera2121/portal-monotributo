import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  CLASIFICACIONES_COMPROBANTE,
  CLASIFICACIONES_GASTOS_COMUNES
} from '../src/utils/ocrMapper.js';
import {
  MEDIOS_PAGO_MONO,
  esDebitoRechazadoMes,
  normalizarMedioPagoMono,
  resolverEstadoVisualCuota
} from '../src/utils/medioPagoMono.js';
import {
  BURBUJA_AUTO_HIDE_MOBILE_MS,
  debeMostrarBurbujaAsistente,
  responderConsultaAsistente
} from '../src/utils/asistenteContableGR.js';
import { construirContextoAsistenteApp } from '../src/utils/contextoAsistenteApp.js';

test('Gastos excluye Pago VEP y Pago Honorarios de 2. Clasificación y enlaza a Mi Monotributo', () => {
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Pago VEP / Monotributo'), false);
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Pago Honorarios'), false);
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Compra / Proveedor'), true);
  assert.equal(CLASIFICACIONES_GASTOS_COMUNES.includes('Gasto operativo'), true);

  // Compatibilidad OCR/tests históricos intacta
  assert.equal(CLASIFICACIONES_COMPROBANTE.includes('Pago VEP / Monotributo'), true);
  assert.equal(CLASIFICACIONES_COMPROBANTE.includes('Pago Honorarios'), true);

  const cargarSrc = fs.readFileSync(path.resolve('src/components/CargarComprobanteTab.jsx'), 'utf8');
  assert.match(cargarSrc, /CLASIFICACIONES_GASTOS_COMUNES/);
  assert.match(cargarSrc, /Informalo en Mi Monotributo/);
});

test('Burbuja móvil de Asistente GR soporta auto-ocultado en 5-6s', () => {
  assert.ok(BURBUJA_AUTO_HIDE_MOBILE_MS >= 5000 && BURBUJA_AUTO_HIDE_MOBILE_MS <= 6000);
  assert.equal(debeMostrarBurbujaAsistente({ abierto: false, ocultarBoton: false, burbujaCerrada: false, burbujaAutoOculta: false }), true);
  assert.equal(debeMostrarBurbujaAsistente({ abierto: false, ocultarBoton: false, burbujaCerrada: false, burbujaAutoOculta: true }), false);
});

test('medioPagoMono: resuelve VEP por defecto, Débito CBU/Tarjeta activo, Rechazado y Pagado', () => {
  assert.equal(normalizarMedioPagoMono({}), MEDIOS_PAGO_MONO.VEP);
  assert.equal(normalizarMedioPagoMono({ Medio_Pago_Mono: 'DEBITO_AUTOMATICO_CBU' }), MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_CBU);
  assert.equal(normalizarMedioPagoMono({ medioPagoMono: 'DEBITO_AUTOMATICO_TARJETA' }), MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_TARJETA);

  const vepPend = resolverEstadoVisualCuota({ Estado_Pago: 'PENDIENTE' });
  assert.equal(vepPend.label, 'Pendiente / No pagado');
  assert.equal(vepPend.esDebitoActivo, false);

  const debCbu = resolverEstadoVisualCuota({
    Estado_Pago: 'PENDIENTE',
    medioPagoMono: 'DEBITO_AUTOMATICO_CBU'
  });
  assert.equal(debCbu.esDebitoActivo, true);
  assert.match(debCbu.label, /Débito automático activo \(CBU\)/);

  const debRech = resolverEstadoVisualCuota({
    Estado_Pago: 'PENDIENTE',
    medioPagoMono: 'DEBITO_AUTOMATICO_TARJETA',
    debitoRechazadoMes: true
  });
  assert.equal(esDebitoRechazadoMes({ debitoRechazadoMes: true }), true);
  assert.equal(debRech.debitoRechazado, true);
  assert.equal(debRech.esDebitoActivo, false);
  assert.match(debRech.label, /Débito rechazado/);

  const debPagado = resolverEstadoVisualCuota({
    Estado_Pago: 'PAGADO',
    medioPagoMono: 'DEBITO_AUTOMATICO_CBU',
    debitoRechazadoMes: true
  });
  assert.equal(debPagado.pagado, true);
  assert.equal(debPagado.debitoRechazado, false);
});

test('contextoAsistenteApp y Asistente GR reflejan Débito Automático y rescate', () => {
  const ctxDebito = construirContextoAsistenteApp({
    cliente: {
      Cliente: 'Cliente Debito',
      Categoria_Actual: 'C',
      Importe_Cuota: 80520,
      Dia_Vencimiento: 20,
      Estado_Pago: 'PENDIENTE',
      medioPagoMono: 'DEBITO_AUTOMATICO_CBU',
      debitoRechazadoMes: false
    }
  });
  assert.equal(ctxDebito.cuotaMonotributo.medioPagoMono, 'DEBITO_AUTOMATICO_CBU');
  assert.equal(ctxDebito.cuotaMonotributo.esDebitoAutomatico, true);
  assert.equal(ctxDebito.cuotaMonotributo.debitoRechazadoMes, false);

  const r1 = responderConsultaAsistente('tengo debito automatico tengo que generar VEP?', {
    contextoApp: ctxDebito
  });
  assert.match(r1.texto, /Débito automático activo/i);
  assert.match(r1.texto, /No generes un VEP manual/i);

  const ctxRech = construirContextoAsistenteApp({
    cliente: {
      Cliente: 'Cliente Debito',
      Categoria_Actual: 'C',
      Importe_Cuota: 80520,
      Dia_Vencimiento: 20,
      Estado_Pago: 'PENDIENTE',
      medioPagoMono: 'DEBITO_AUTOMATICO_TARJETA',
      debitoRechazadoMes: true
    }
  });
  const r2 = responderConsultaAsistente('mi debito automatico fue rechazado que hago', {
    contextoApp: ctxRech
  });
  assert.match(r2.texto, /Débito rechazado/i);
  assert.match(r2.texto, /VEP de rescate/i);
});
