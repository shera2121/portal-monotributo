import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  aplicarGastosCoreAPortalData,
  aplicarPedidosCoreAPortalData,
  mapearCajaCoreAMovimientosCuaderno
} from '../src/utils/coreOperativoClient.js';
import {
  MENSAJE_ERROR_PDF_DRIVE,
  descargarPdfComprobanteDesdeVenta,
  generarPdfComprobanteDesdeVenta,
  obtenerBlobPdfComprobante,
  resolverAccionPdfComprobante
} from '../src/utils/facturaPdfActions.js';
import { calcularResumenMensualGastos } from '../src/utils/gastosResumen.js';
import { calcularResumenFinancieroInicio } from '../src/utils/resumenFinancieroInicio.js';

test('Hotfix 3.1: pedido 00002-00000016 con pdf_drive_id descarga PDF real vía fetch->Blob y ante error es fail-closed (NUNCA _Diseñada.pdf)', async () => {
  const pedidoDespachado = {
    id: '7f94cb25-e54e-42ee-ae5f-786c783c50a3',
    origen: 'MANUAL_PLAN_B',
    tipo_comprobante: 'FC_C',
    estado: 'EMITIDA',
    fecha: '2026-12-31',
    periodo: '2026-12',
    receptor_nombre: 'Consumidor Final',
    concepto: 'Ventas varias del día - 31/12/2026 (Efectivo)',
    importe: 17600,
    pto_vta: 2,
    nro_comprobante: 16,
    numero_formateado: '00002-00000016',
    cae: null,
    pdf_drive_id: '1t0f42RjKFx3YLFVRc3HqN-RB9lwGGyt7',
    pdf_url_real: 'https://drive.google.com/file/d/1t0f42RjKFx3YLFVRc3HqN-RB9lwGGyt7/view?usp=sharing',
    tiene_pdf_real: true
  };

  const merged = aplicarPedidosCoreAPortalData({ ventas: [] }, [pedidoDespachado]);
  const venta = merged.ventas[0];

  assert.equal(venta.corePedidoId, '7f94cb25-e54e-42ee-ae5f-786c783c50a3');
  assert.equal(venta.ptoVta, 2);
  assert.equal(venta.nroComprobante, 16);
  assert.equal(venta.numeroComprobante, '00002-00000016');
  assert.equal(venta.pdfDriveId, '1t0f42RjKFx3YLFVRc3HqN-RB9lwGGyt7');

  const accion = resolverAccionPdfComprobante(venta);
  assert.equal(accion.modo, 'PDF_REAL_DRIVE');
  assert.equal(
    accion.pdfProxyPath,
    '/api/portal/core/pedidos/7f94cb25-e54e-42ee-ae5f-786c783c50a3/pdf'
  );

  // 1) Éxito: descarga Blob %PDF-1.4 con headers X-Portal-Cuit + X-Portal-Pin y nombre Factura_C_00002-00000016.pdf
  let calledProxyUrl = '';
  let capturedHeaders = {};
  const pdfRealBytes = new Blob(['%PDF-1.4\n%real-drive-pdf\n%%EOF'], { type: 'application/pdf' });
  const blobRes = await obtenerBlobPdfComprobante({
    item: venta,
    cliente: { CUIT: '20111111112' },
    sesion: { cuit: '20111111112', pin: '4321' },
    download: true,
    coreApiUrl: 'https://centro-contro-lgr.vercel.app',
    fetchImpl: async (url, init) => {
      calledProxyUrl = String(url);
      capturedHeaders = init.headers;
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="Factura_C_00002-00000016.pdf"'
        }),
        blob: async () => pdfRealBytes
      };
    }
  });
  assert.equal(
    calledProxyUrl,
    'https://centro-contro-lgr.vercel.app/api/portal/core/pedidos/7f94cb25-e54e-42ee-ae5f-786c783c50a3/pdf?download=1'
  );
  assert.equal(capturedHeaders['X-Portal-Cuit'], '20111111112');
  assert.equal(capturedHeaders['X-Portal-Pin'], '4321');
  assert.equal(blobRes.source, 'PDF_REAL_DRIVE');
  assert.equal(blobRes.filename, 'Factura_C_00002-00000016.pdf');
  assert.ok(!blobRes.filename.includes('Diseñada'));

  // 2) Fail-closed ante error de red / HTTP 500: lanza error claro y NUNCA genera _Diseñada.pdf
  await assert.rejects(
    () =>
      descargarPdfComprobanteDesdeVenta({
        item: venta,
        cliente: { CUIT: '20111111112' },
        sesion: { cuit: '20111111112', pin: '4321' },
        coreApiUrl: 'https://centro-contro-lgr.vercel.app',
        fetchImpl: async () => {
          throw new Error('Network down');
        }
      }),
    new RegExp(MENSAJE_ERROR_PDF_DRIVE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  );

  // 3) generarPdfComprobanteDesdeVenta también bloquea PDF_REAL_DRIVE (cero bypass posible)
  await assert.rejects(
    () => generarPdfComprobanteDesdeVenta({ item: venta, cliente: { CUIT: '20111111112' } }),
    new RegExp(MENSAJE_ERROR_PDF_DRIVE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  );

  // 4) Pedido PENDIENTE sin PDF ni CAE -> bloqueado (nunca genera _Diseñada.pdf con 00001-00000001)
  const pedidoPendiente = {
    id: 'ped-uuid-17',
    origen: 'MANUAL_PLAN_B',
    tipo_comprobante: 'FC_C',
    estado: 'PENDIENTE',
    fecha: '2026-12-31',
    periodo: '2026-12',
    concepto: 'Pedido pendiente',
    importe: 5000,
    tiene_pdf_real: false
  };
  const ventaPend = aplicarPedidosCoreAPortalData({ ventas: [] }, [pedidoPendiente]).ventas[0];
  const accPend = resolverAccionPdfComprobante(ventaPend);
  assert.equal(accPend.modo, 'PENDIENTE_ESTUDIO');
  await assert.rejects(
    () => generarPdfComprobanteDesdeVenta({ item: ventaPend, cliente: { CUIT: '20111111112' } }),
    /Pendiente de emisión por el estudio/
  );

  // 5) Auditoría estática anti-bypass: HistorialTab.jsx no debe llamar a generarComprobantePDF ni inventar 00001-00000001
  const histSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/HistorialTab.jsx'),
    'utf8'
  );
  assert.ok(!histSrc.includes('generarComprobantePDF('));
  assert.ok(!histSrc.includes("'00001-00000001'"));
});

test('Fase 3 PWA: reconciliación Caja Rápida (VENTA vs INGRESO_CAMBIO/RETIRO sin doble conteo en Tu plata y transición PEDIDA -> FACTURADA)', () => {
  const cajaAntes = [
    {
      id: 'mov-1',
      tipo: 'VENTA',
      medio_cobro: 'EFECTIVO',
      descripcion: 'Venta mostrador',
      importe: 17600,
      estado_facturacion: 'PEDIDA',
      pedido_id: 'ped-16',
      fecha_hora: '2026-12-31T14:00:00.000Z',
      anulado: false
    },
    {
      id: 'mov-2',
      tipo: 'VENTA',
      medio_cobro: 'EFECTIVO',
      descripcion: 'Venta sin facturar',
      importe: 5000,
      estado_facturacion: 'SIN_FACTURAR',
      pedido_id: null,
      fecha_hora: '2026-12-31T15:00:00.000Z',
      anulado: false
    },
    {
      id: 'mov-3',
      tipo: 'INGRESO_CAMBIO',
      medio_cobro: 'CAJA',
      descripcion: 'Cambio billetes chicos',
      importe: 10000,
      estado_facturacion: 'SOLO_CAJA',
      pedido_id: null,
      fecha_hora: '2026-12-31T09:00:00.000Z',
      anulado: false
    },
    {
      id: 'mov-4',
      tipo: 'RETIRO_EFECTIVO',
      medio_cobro: 'CAJA',
      descripcion: 'Retiro personal',
      importe: 2000,
      estado_facturacion: 'SOLO_CAJA',
      pedido_id: null,
      fecha_hora: '2026-12-31T16:00:00.000Z',
      anulado: false
    }
  ];

  const movsPedida = mapearCajaCoreAMovimientosCuaderno(cajaAntes);
  assert.equal(movsPedida[0].estadoFiscal, 'FACTURA_PEDIDA');
  assert.equal(movsPedida[1].estadoFiscal, 'ANOTADO_CUADERNO');
  assert.equal(movsPedida[2].estadoFiscal, 'AJUSTE_EFECTIVO');
  assert.equal(movsPedida[3].estadoFiscal, 'AJUSTE_EFECTIVO');

  // Tras despacho en estudio -> mov-1 pasa a FACTURADA y aparece en ventas EMITIDA
  const cajaDespues = cajaAntes.map((m) =>
    m.id === 'mov-1' ? { ...m, estado_facturacion: 'FACTURADA' } : m
  );
  const movsFacturada = mapearCajaCoreAMovimientosCuaderno(cajaDespues);
  assert.equal(movsFacturada[0].estadoFiscal, 'FACTURADO_ARCA');

  const ventasEmitidas = aplicarPedidosCoreAPortalData({ ventas: [] }, [
    {
      id: 'ped-16',
      origen: 'MANUAL_PLAN_B',
      tipo_comprobante: 'FC_C',
      estado: 'EMITIDA',
      fecha: '2026-12-31',
      periodo: '2026-12',
      concepto: 'Venta mostrador',
      importe: 17600,
      medio_cobro: 'Efectivo',
      pto_vta: 2,
      nro_comprobante: 16,
      tiene_pdf_real: true
    }
  ]).ventas;

  const gastosCore = aplicarGastosCoreAPortalData(
    { comprasGastos: [], planInfo: { limites: {}, usoMes: {} }, cliente: {} },
    {
      gastos: [
        {
          id: 'g-hon',
          origen: 'HONORARIO_AUTO',
          fecha: '2026-12-31',
          periodo: '2026-12',
          numero_comprobante: 'HON-122026',
          proveedor: 'GR Estudio',
          categoria: 'Honorarios Profesionales',
          imputacion: 'GASTO_NEGOCIO',
          importe: 45000,
          consume_cuota_ocr: false,
          estado: 'ACTIVO'
        },
        {
          id: 'g-anulado',
          origen: 'OCR',
          fecha: '2026-12-20',
          periodo: '2026-12',
          proveedor: 'Ignorar Anulado',
          imputacion: 'MERCADERIA',
          importe: 99999,
          consume_cuota_ocr: true,
          estado: 'ANULADO'
        }
      ],
      cupo_ocr: { periodo_iso: '2026-12', usados_mes: 3, max_gastos_ocr: 60, ilimitado: false, restantes: 57 }
    }
  );

  // Cupo OCR real desde Postgres (3/60) y gasto ANULADO excluido
  assert.equal(gastosCore.planInfo.usoMes.gastosMes, 3);
  assert.equal(gastosCore.planInfo.limites.maxGastosMes, 60);
  assert.equal(gastosCore.comprasGastos.length, 1);
  assert.equal(calcularResumenMensualGastos(gastosCore.comprasGastos, '2026-12').totalOperativos, 45000);

  // Cuadre exacto en Tu plata: 17600 (facturada 1 sola vez) + 5000 (sin facturar) = 22600 (NO 40200, ni suma cambio 10000!)
  const tuPlata = calcularResumenFinancieroInicio({
    cliente: { CUIT: '20111111112', Importe_Cuota: 0 },
    ventas: ventasEmitidas,
    comprasGastos: gastosCore.comprasGastos,
    movimientosCuaderno: movsFacturada,
    periodo: '2026-12'
  });
  assert.equal(tuPlata.totalCobradoMes, 22600);
});
