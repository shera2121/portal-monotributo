import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarDocumentosCoreAPortalData,
  mapearCajaCoreAMovimientosCuaderno
} from '../src/utils/coreOperativoClient.js';
import { obtenerFechaLocalISO } from '../src/utils/cuadernoVentas.js';
import {
  esDentroUltimos12Meses,
  obtenerOpcionesMesExtracto
} from '../src/utils/ocrMapper.js';
import { toArDateIso, toArTimeHm, toArYearMonth } from '../src/utils/arTime.js';

test('Sprint 1 PWA (1): VEP 01/2027 cargado en Core se expone como VEP_DISPONIBLE con proxy directo e historial legible', () => {
  const portalBase = {
    cliente: {
      CUIT: '20-11111111-2',
      Nombre: 'EDGAR BARRIONUEVO',
      Estado_Pago: 'Sin VEP'
    },
    alertasArca: []
  };

  const coreDocsPayload = {
    ok: true,
    cuit: '20111111112',
    periodo_actual: '2027-01',
    periodo_actual_mm_yyyy: '01/2027',
    vep_actual: {
      id: 'vep-uuid-1',
      periodo: '2027-01',
      periodo_mm_yyyy: '01/2027',
      periodo_label: 'Enero 2027 (01/2027)',
      fecha_vto: '2027-01-20',
      importe: 66020.12,
      estado: 'PENDIENTE',
      estado_visual: 'VEP_DISPONIBLE',
      pdf_url: 'https://drive.google.com/file/d/abc123/view',
      archivo_proxy_path: '/api/portal/core/documentos/vep:vep-uuid-1/archivo',
      comprobante_pago_url: null,
      comprobante_pago_proxy_path: null,
      updated_at: '2027-01-02T14:00:00Z'
    },
    historial_vep: [
      {
        id: 'vep-uuid-1',
        periodo: '2027-01',
        periodo_mm_yyyy: '01/2027',
        periodo_label: 'Enero 2027 (01/2027)',
        fecha_vto: '2027-01-20',
        importe: 66020.12,
        estado: 'PENDIENTE',
        estado_visual: 'VEP_DISPONIBLE',
        pdf_url: 'https://drive.google.com/file/d/abc123/view',
        archivo_proxy_path: '/api/portal/core/documentos/vep:vep-uuid-1/archivo',
        comprobante_pago_url: null,
        comprobante_pago_proxy_path: null,
        updated_at: '2027-01-02T14:00:00Z'
      },
      {
        id: 'vep-uuid-0',
        periodo: '2026-12',
        periodo_mm_yyyy: '12/2026',
        periodo_label: 'Diciembre 2026 (12/2026)',
        fecha_vto: '2026-12-20',
        importe: 66020.12,
        estado: 'PAGADO',
        estado_visual: 'PAGADO',
        pdf_url: 'https://drive.google.com/file/d/dec123/view',
        archivo_proxy_path: '/api/portal/core/documentos/vep:vep-uuid-0/archivo',
        comprobante_pago_url: 'https://drive.google.com/file/d/pago123/view',
        comprobante_pago_proxy_path: '/api/portal/core/documentos/vep-pago:vep-uuid-0/archivo',
        updated_at: '2026-12-18T14:00:00Z'
      }
    ],
    constancia_inscripcion: {
      id: 'doc-c-1',
      tipo: 'CONSTANCIA_INSCRIPCION',
      periodo: '2027-01',
      periodo_mm_yyyy: '01/2027',
      fecha_emision: '2027-01-02',
      fecha_vigencia: '2027-02-01',
      estado: 'VIGENTE',
      vigente: true,
      vencida: false,
      drive_url: 'https://drive.google.com/file/d/const1/view',
      archivo_proxy_path: '/api/portal/core/documentos/doc-c-1/archivo'
    },
    f184: {
      id: 'doc-f184-1',
      tipo: 'F184',
      fecha_emision: '2026-07-10',
      estado: 'VIGENTE',
      motivo: 'Recategorización',
      drive_url: 'https://drive.google.com/file/d/f184/view',
      archivo_proxy_path: '/api/portal/core/documentos/doc-f184-1/archivo'
    },
    f152: {
      id: 'doc-f152-1',
      tipo: 'F152_CREDENCIAL',
      fecha_emision: '2026-07-10',
      estado: 'VIGENTE',
      tipo_credencial: 'F152',
      cur: '910000123456',
      drive_url: 'https://drive.google.com/file/d/f152/view',
      archivo_proxy_path: '/api/portal/core/documentos/doc-f152-1/archivo'
    },
    alertas_dfe: [
      {
        id: 'al-1',
        titulo: 'Notificación DFE',
        detalle: 'Revisar domicilio fiscal',
        prioridad: 'ALTA',
        leida: false,
        created_at: '2027-01-02T01:30:00Z'
      }
    ]
  };

  const merged = aplicarDocumentosCoreAPortalData(portalBase, coreDocsPayload);

  assert.equal(merged.cliente.vepEstadoVisual, 'VEP_DISPONIBLE');
  assert.equal(merged.cliente.Estado_Pago, 'PENDIENTE');
  assert.ok(
    merged.cliente.vepDisponible.urlDescarga.includes('/api/portal/core/documentos/vep:vep-uuid-1/archivo')
  );
  assert.equal(merged.historialVep.length, 2);
  assert.equal(merged.historialVep[0].periodoLabel, 'Enero 2027 (01/2027)');
  assert.equal(merged.historialVep[0].estadoVisual, 'VEP_DISPONIBLE');
  assert.equal(merged.historialVep[0].estadoLabel, 'VEP listo para pagar');
  assert.ok(
    merged.historialVep[0].vep.downloadUrl.includes('/api/portal/core/documentos/vep:vep-uuid-1/archivo')
  );
  assert.equal(merged.historialVep[1].estadoVisual, 'PAGADO');
  assert.ok(
    merged.historialVep[1].comprobantePago.downloadUrl.includes(
      '/api/portal/core/documentos/vep-pago:vep-uuid-0/archivo'
    )
  );

  // Documentos vigentes unificados
  assert.equal(merged.documentosVigentes.constanciaInscripcion.vigente, true);
  assert.equal(merged.documentosVigentes.constanciaInscripcion.fechaVigencia, '01/02/2027');
  assert.equal(merged.documentosVigentes.f184.vigente, true);
  assert.equal(merged.documentosVigentes.f152.cur, '910000123456');

  // Alerta DFE mapeada en fecha AR (2027-01-02T01:30:00Z = 2027-01-01 AR)
  assert.equal(merged.alertasArca[0].titulo, 'Notificación DFE');
  assert.equal(merged.alertasArca[0].origen, 'ARCA / DFE');
  assert.equal(merged.alertasArca[0].fecha, '2027-01-01');
});

test('Sprint 1 PWA (2): Caja nocturna a las 22:30 AR del 31/12/2026 (2027-01-01T01:30:00Z) conserva fecha 2026-12-31 y hora 22:30', () => {
  const movs = mapearCajaCoreAMovimientosCuaderno([
    {
      id: 'caja-noche-1',
      fecha_hora: '2027-01-01T01:30:00Z',
      tipo: 'VENTA',
      medio_cobro: 'EFECTIVO',
      descripcion: 'Venta 22:30 AR',
      importe: 9500,
      estado_facturacion: 'SIN_FACTURAR'
    }
  ]);
  assert.equal(movs.length, 1);
  assert.equal(movs[0].fecha, '2026-12-31');
  assert.equal(movs[0].hora, '22:30');

  const finDeAnioAr = new Date('2027-01-01T01:30:00Z');
  assert.equal(toArDateIso(finDeAnioAr), '2026-12-31');
  assert.equal(toArTimeHm(finDeAnioAr), '22:30');
  assert.equal(toArYearMonth(finDeAnioAr), '2026-12');
  assert.equal(obtenerFechaLocalISO(finDeAnioAr), '2026-12-31');

  const opcionesMes = obtenerOpcionesMesExtracto(finDeAnioAr);
  assert.equal(opcionesMes[1].periodo, '2026-12');
  assert.equal(opcionesMes[0].periodo, '2026-11');

  assert.equal(esDentroUltimos12Meses('2026-01-15', finDeAnioAr), true);
  assert.equal(esDentroUltimos12Meses('2025-12-01', finDeAnioAr), false);
});
