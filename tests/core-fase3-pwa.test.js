import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarGastosCoreAPortalData,
  aplicarPedidosCoreAPortalData,
  mapearCajaCoreAMovimientosCuaderno
} from '../src/utils/coreOperativoClient.js';
import {
  descargarPdfComprobanteDesdeVenta,
  generarPdfComprobanteDesdeVenta,
  resolverAccionPdfComprobante
} from '../src/utils/facturaPdfActions.js';
import { calcularResumenMensualGastos } from '../src/utils/gastosResumen.js';
import { calcularResumenFinancieroInicio } from '../src/utils/resumenFinancieroInicio.js';

test('Fase 3 PWA: pedido MANUAL_PLAN_B con pdf_url_real descarga PDF real de Drive y NUNCA genera _Diseñada.pdf', async () => {
  const pedidoDespachado = {
    id: 'ped-uuid-16',
    origen: 'MANUAL_PLAN_B',
    tipo_comprobante: 'FC_C',
    estado: 'EMITIDA',
    fecha: '2026-12-31',
    periodo: '2026-12',
    receptor_nombre: 'Consumidor Final',
    concepto: 'Ventas varias del día',
    importe: 17600,
    pto_vta: 2,
    nro_comprobante: 16,
    numero_formateado: '00002-00000016',
    cae: null,
    pdf_drive_id: '1t0f42RjKFx3YLFVRc3HqN-RB9lwGGyt7',
    pdf_url_real: 'https://drive.google.com/file/d/1t0f42RjKFx3YLFVRc3HqN-RB9lwGGyt7/view',
    tiene_pdf_real: true
  };

  const merged = aplicarPedidosCoreAPortalData({ ventas: [] }, [pedidoDespachado]);
  const venta = merged.ventas[0];

  const accion = resolverAccionPdfComprobante(venta);
  assert.equal(accion.modo, 'PDF_REAL_DRIVE');
  assert.equal(accion.pdfProxyPath, '/api/portal/core/pedidos/ped-uuid-16/pdf');

  // Verificar que descargarPdfComprobanteDesdeVenta llama al proxy autenticado y NO genera _Diseñada.pdf
  let calledProxyUrl = '';
  let openedUrl = '';
  const prevWindow = globalThis.window;
  globalThis.window = {
    open: (url) => {
      openedUrl = String(url);
    }
  };
  try {
    const resUrl = await descargarPdfComprobanteDesdeVenta({
      item: venta,
      cliente: { CUIT: '20111111112' },
      sesion: { cuit: '20111111112', pin: '4321' },
      coreApiUrl: 'https://centro-contro-lgr.vercel.app',
      fetchImpl: async (url) => {
        calledProxyUrl = String(url);
        return { ok: false, status: 500, json: async () => ({ error: 'test fallback url' }) };
      }
    });
    assert.match(calledProxyUrl, /\/api\/portal\/core\/pedidos\/ped-uuid-16\/pdf\?download=1/);
    assert.equal(resUrl.source, 'PDF_REAL_DRIVE_URL');
    assert.equal(openedUrl, pedidoDespachado.pdf_url_real);
    assert.ok(!String(resUrl.filename || '').includes('Diseñada'));
  } finally {
    globalThis.window = prevWindow;
  }

  // Pedido PENDIENTE sin PDF ni CAE -> bloqueado (nunca genera _Diseñada.pdf con numeración ficticia)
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
