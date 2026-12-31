import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarRespuestaPortal } from '../src/services/api.js';
import {
  evaluarMoraAutomaticaAR,
  resolveMoraStatus
} from '../src/utils/planFeatures.js';

// ============================================================================
// A3: Exclusión de comprobantes ANULADO (ej. HON-122026 revertido) en PWA
// ============================================================================
test('A3: normalizarRespuestaPortal excluye HON-122026 marcado como ANULADO en comprasGastos', () => {
  const payload = {
    cliente: {
      Cliente: 'Cliente QA Salta',
      CUIT: '20111111112',
      Chat_ID: '999888',
      Plan_Portal: 'PLUS',
      Estado: 'Activo',
      estadoHonorarios: 'VENCIDO'
    },
    comprasGastos: [
      {
        id: 'C-10',
        cuit: '20111111112',
        cliente: 'Cliente QA Salta',
        tipoComprobante: 'Honorarios Profesionales',
        numeroComprobante: 'HON-122026',
        proveedor: 'GR Estudio',
        importe: 45000,
        estado: 'ANULADO',
        fecha: '2026-12-31'
      },
      {
        id: 'C-11',
        cuit: '20111111112',
        cliente: 'Cliente QA Salta',
        tipoComprobante: 'Factura C',
        numeroComprobante: '0001-00000050',
        proveedor: 'Libreria Norte',
        importe: 8500,
        estado: 'Registrado',
        fecha: '2026-12-31'
      }
    ],
    ventas: []
  };

  const norm = normalizarRespuestaPortal(payload, '20111111112', '999888');
  assert.ok(norm, 'normalizarRespuestaPortal debe retornar un objeto válido');
  assert.equal(norm.comprasGastos.length, 1);
  assert.equal(norm.comprasGastos[0].numeroComprobante, '0001-00000050');
  assert.equal(norm.comprasGastos[0].importe, 8500);
});

// ============================================================================
// A4: Preservación de moraInfo/soloLecturaMora en normalizarRespuestaPortal
//     y matriz determinística día 19 / 20 / 31 en America/Argentina/Buenos_Aires
// ============================================================================
test('A4: normalizarRespuestaPortal preserva moraEstado, soloLecturaMora y moraInfo del backend', () => {
  const payload = {
    cliente: {
      Cliente: 'Cliente QA Salta',
      CUIT: '20111111112',
      Chat_ID: '999888',
      Plan_Portal: 'PLUS',
      Estado: 'Activo',
      estadoHonorarios: 'VENCIDO',
      vencimientoPlan: '',
      planInfo: {
        codigo: 'PLUS',
        nombre: 'Plan Plus',
        moraEstado: 'SOLO_LECTURA_DIA_20',
        soloLecturaMora: true,
        moraInfo: {
          estado: 'SOLO_LECTURA_DIA_20',
          soloLecturaMora: true,
          avisoMora: false,
          pagadoMes: false,
          prorrogadoHasta: null,
          motivo: 'Honorarios 2026-12 impagos al día 31.'
        }
      }
    },
    moraEstado: 'SOLO_LECTURA_DIA_20',
    soloLecturaMora: true,
    ventas: [],
    comprasGastos: []
  };

  const norm = normalizarRespuestaPortal(payload, '20111111112', '999888');
  assert.equal(norm.soloLecturaMora, true);
  assert.equal(norm.moraEstado, 'SOLO_LECTURA_DIA_20');
  assert.equal(norm.cliente.soloLecturaMora, true);
  assert.equal(norm.cliente.planInfo.soloLecturaMora, true);

  const mora = resolveMoraStatus(norm, { esSesionDemo: false });
  assert.equal(mora.soloLecturaMora, true);
  assert.equal(mora.estado, 'SOLO_LECTURA_DIA_20');

  // En Modo Demo nunca debe bloquear
  const moraDemo = resolveMoraStatus(norm, { esSesionDemo: true });
  assert.equal(moraDemo.soloLecturaMora, false);
  assert.equal(moraDemo.estado, 'AL_DIA');
});

test('A4: matriz exacta de evaluarMoraAutomaticaAR en America/Argentina/Buenos_Aires (UTC-3)', () => {
  // 1) Día 19 impago sin prórroga -> false (AVISO_DIA_15)
  const d19 = evaluarMoraAutomaticaAR({
    estadoHonorarios: 'VENCIDO',
    vencimientoPlan: '',
    now: new Date('2026-12-19T18:00:00Z')
  });
  assert.equal(d19.soloLecturaMora, false);
  assert.equal(d19.estado, 'AVISO_DIA_15');

  // 2) Día 20 impago sin prórroga -> true (SOLO_LECTURA_DIA_20)
  const d20 = evaluarMoraAutomaticaAR({
    estadoHonorarios: 'VENCIDO',
    vencimientoPlan: '',
    now: new Date('2026-12-20T03:05:00Z') // 00:05 AR del día 20
  });
  assert.equal(d20.soloLecturaMora, true);
  assert.equal(d20.estado, 'SOLO_LECTURA_DIA_20');

  // 3) Día 31 impago sin prórroga -> true (SOLO_LECTURA_DIA_20)
  const d31SinProrroga = evaluarMoraAutomaticaAR({
    estadoHonorarios: 'VENCIDO',
    vencimientoPlan: '',
    now: new Date('2026-12-31T15:00:00Z')
  });
  assert.equal(d31SinProrroga.soloLecturaMora, true);
  assert.equal(d31SinProrroga.estado, 'SOLO_LECTURA_DIA_20');

  // 4) Día 31 impago con prórroga futura (>= hoyAR) -> false (AL_DIA)
  const d31ProrrogaFutura = evaluarMoraAutomaticaAR({
    estadoHonorarios: 'VENCIDO',
    vencimientoPlan: '15/01/2027',
    now: new Date('2026-12-31T15:00:00Z')
  });
  assert.equal(d31ProrrogaFutura.soloLecturaMora, false);
  assert.equal(d31ProrrogaFutura.estado, 'AL_DIA');
  assert.equal(d31ProrrogaFutura.prorrogadoHasta, '2027-01-15');

  // 5) Día 31 impago con prórroga vencida (< hoyAR) -> true (SOLO_LECTURA_DIA_20)
  const d31ProrrogaVencida = evaluarMoraAutomaticaAR({
    estadoHonorarios: 'VENCIDO',
    vencimientoPlan: '20/12/2026',
    now: new Date('2026-12-31T15:00:00Z')
  });
  assert.equal(d31ProrrogaVencida.soloLecturaMora, true);
  assert.equal(d31ProrrogaVencida.estado, 'SOLO_LECTURA_DIA_20');

  // 6) Día 31 pagado -> false (AL_DIA)
  const d31Pagado = evaluarMoraAutomaticaAR({
    estadoHonorarios: 'PAGADO',
    vencimientoPlan: '',
    now: new Date('2026-12-31T15:00:00Z')
  });
  assert.equal(d31Pagado.soloLecturaMora, false);
  assert.equal(d31Pagado.estado, 'AL_DIA');
});

test('A4: resolveMoraStatus activa SOLO_LECTURA_DIA_20 fail-closed aunque falte moraInfo en payload', () => {
  const payloadSinMoraInfo = {
    cliente: {
      CUIT: '20111111112',
      estadoHonorarios: 'VENCIDO',
      vencimientoPlan: ''
    }
  };
  const status = resolveMoraStatus(payloadSinMoraInfo, {
    esSesionDemo: false,
    now: new Date('2026-12-31T15:00:00Z')
  });
  assert.equal(status.soloLecturaMora, true);
  assert.equal(status.estado, 'SOLO_LECTURA_DIA_20');
});
