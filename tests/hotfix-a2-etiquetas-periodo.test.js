import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarRespuestaPortal } from '../src/services/api.js';
import {
  formatearEtiquetaBadgeCuotaVep,
  formatearMesesImpagosHonorarios,
  formatearTituloHonorariosPeriodo
} from '../src/utils/fiscalCalculations.js';
import { resolveMoraStatus } from '../src/utils/planFeatures.js';

test('Hotfix A.2: badge superior ARCA muestra período explícito y diferencia VEP de Honorarios', () => {
  assert.equal(
    formatearEtiquetaBadgeCuotaVep({ label: 'Vencido', pagado: false, exento: false }, '12/2026'),
    'VEP 12/2026 vencido'
  );
  assert.equal(
    formatearEtiquetaBadgeCuotaVep({ label: 'Pagado', pagado: true, exento: false }, '12/2026'),
    'VEP 12/2026 pagado'
  );
  assert.equal(
    formatearEtiquetaBadgeCuotaVep({ label: 'Pendiente / No pagado', pagado: false, exento: false }, '2026-12'),
    'VEP 12/2026 pendiente'
  );
  assert.equal(
    formatearEtiquetaBadgeCuotaVep({ label: 'EXENTO ($0)', pagado: true, exento: true }, '12/2026'),
    'EXENTO ($0)'
  );
});

test('Hotfix A.2: título de Honorarios del estudio incluye período y día/mes de vencimiento + meses impagos', () => {
  assert.equal(
    formatearTituloHonorariosPeriodo('12/2026', 10),
    'HONORARIOS DEL ESTUDIO · PERÍODO 12/2026 (VTO. 10/12)'
  );
  assert.equal(
    formatearMesesImpagosHonorarios(['11/2026', '12/2026'], '12/2026'),
    'Meses impagos: 11/2026, 12/2026'
  );
  assert.equal(formatearMesesImpagosHonorarios(['12/2026'], '12/2026'), '');
});

test('Hotfix A.2: normalizarRespuestaPortal preserva periodoActual, honorariosPeriodosImpagos, excluye HON-122026 ANULADO y activa SOLO_LECTURA_DIA_20', () => {
  const payload = {
    cliente: {
      Cliente: 'edgar barrionuevo',
      CUIT: '20111111112',
      Chat_ID: '4321',
      Plan_Portal: 'PLUS',
      Estado: 'Activo',
      periodoActual: '12/2026',
      honorariosPeriodoActual: '12/2026',
      estadoHonorarios: 'VENCIDO',
      honorariosPeriodosImpagos: ['11/2026', '12/2026'],
      vencimientoPlan: '',
      moraEstado: 'SOLO_LECTURA_DIA_20',
      soloLecturaMora: true
    },
    comprasGastos: [
      {
        id: 'C-14',
        cuit: '20111111112',
        cliente: 'edgar barrionuevo',
        tipoComprobante: 'Honorarios Profesionales',
        numeroComprobante: 'HON-122026',
        proveedor: 'GR Estudio',
        importe: 45000,
        estado: 'ANULADO',
        fecha: '2026-12-31'
      }
    ],
    ventas: []
  };

  const norm = normalizarRespuestaPortal(payload, '20111111112', '4321');
  assert.equal(norm.cliente.honorariosPeriodoActual, '12/2026');
  assert.deepEqual(norm.cliente.honorariosPeriodosImpagos, ['11/2026', '12/2026']);
  assert.equal(norm.comprasGastos.length, 0);

  const mora = resolveMoraStatus(norm, {
    esSesionDemo: false,
    now: new Date('2026-12-31T15:00:00Z')
  });
  assert.equal(mora.soloLecturaMora, true);
  assert.equal(mora.estado, 'SOLO_LECTURA_DIA_20');
});
