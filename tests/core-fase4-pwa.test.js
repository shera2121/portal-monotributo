import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  aplicarDocumentosCoreAPortalData,
  aplicarPedidosCoreAPortalData,
  fetchArchivoDocumentoCore,
  mapearPedidoCoreAVentaPwa,
  mapearUnidadesCoreAPwa,
  resolverEstadoCanonicPedidoUi
} from '../src/utils/coreOperativoClient.js';
import {
  isFeatureEnabled,
  resolvePlanConfig
} from '../src/utils/planFeatures.js';
import {
  guardarSnapshotPortal,
  leerSnapshotPortal
} from '../src/utils/portalSnapshotCache.js';

test('Fase 4 Paso 0: RECHAZADA muestra Cancelada / Rechazada + motivo_rechazo y nunca Solicitada ni botón PDF', () => {
  const ventaRechazada = mapearPedidoCoreAVentaPwa({
    id: 'ped-rej-2500',
    origen: 'MANUAL_PLAN_B',
    tipo_comprobante: 'FC_C',
    estado: 'RECHAZADA',
    fecha: '2026-12-31',
    periodo: '2026-12',
    receptor_nombre: 'Consumidor Final',
    concepto: 'ventas medias',
    importe: 2500,
    motivo_rechazo: 'importe duplicado'
  });

  assert.equal(ventaRechazada.estadoCore, 'RECHAZADA');
  assert.equal(ventaRechazada.estado, 'Cancelada / Rechazada');
  assert.equal(ventaRechazada.motivoRechazo, 'importe duplicado');

  const uiRech = resolverEstadoCanonicPedidoUi(ventaRechazada);
  assert.equal(uiRech.estadoCore, 'RECHAZADA');
  assert.equal(uiRech.label, 'Cancelada / Rechazada');
  assert.equal(uiRech.motivo, 'importe duplicado');
  assert.equal(uiRech.permitePdf, false);

  const uiPend = resolverEstadoCanonicPedidoUi({ estadoCore: 'PENDIENTE', estado: 'Solicitada' });
  assert.equal(uiPend.estadoCore, 'PENDIENTE');
  assert.equal(uiPend.label, 'Solicitada');
  assert.equal(uiPend.permitePdf, false);

  const uiEmit = resolverEstadoCanonicPedidoUi({
    estadoCore: 'EMITIDA',
    estado: 'Emitida',
    cae: '75521987654321'
  });
  assert.equal(uiEmit.estadoCore, 'EMITIDA');
  assert.equal(uiEmit.label, 'Emitida con CAE');
  assert.equal(uiEmit.permitePdf, true);

  const uiAnul = resolverEstadoCanonicPedidoUi({ estadoCore: 'ANULADA', estado: 'Anulada' });
  assert.equal(uiAnul.estadoCore, 'ANULADA');
  assert.equal(uiAnul.label, 'Anulada');

  // aplicarPedidosCoreAPortalData reemplaza completamente filas viejas pegadas en Solicitada
  const merged = aplicarPedidosCoreAPortalData(
    { ventas: [{ id: 'stale-1', estado: 'Solicitada', importe: 2500 }] },
    [
      {
        id: 'ped-rej-2500',
        estado: 'RECHAZADA',
        motivo_rechazo: 'importe duplicado',
        concepto: 'ventas medias',
        importe: 2500
      }
    ]
  );
  assert.equal(merged.ventas.length, 1);
  assert.equal(merged.ventas[0].estadoCore, 'RECHAZADA');
  assert.equal(merged.ventas[0].motivoRechazo, 'importe duplicado');
});

test('Fase 4 Paso 0 & 4.1: FacturarTab, VentasTab, App y api.js preservan caja_movimiento_ids y quitan botón duplicado Personalizar diseño', () => {
  const facturarSrc = fs.readFileSync(
    path.resolve('src/components/FacturarTab.jsx'),
    'utf8'
  );
  const ventasSrc = fs.readFileSync(
    path.resolve('src/components/VentasTab.jsx'),
    'utf8'
  );
  const apiSrc = fs.readFileSync(path.resolve('src/services/api.js'), 'utf8');
  const appSrc = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8');

  // Últimas 3 solicitudes usa resolverEstadoCanonicPedidoUi y renderiza Cancelada / Rechazada + Motivo:
  assert.ok(facturarSrc.includes('resolverEstadoCanonicPedidoUi'));
  assert.ok(facturarSrc.includes('Cancelada / Rechazada'));
  assert.ok(facturarSrc.includes('Motivo: {estPedido.motivo}'));

  // Botón duplicado Personalizar diseño no se renderiza cuando FacturarTab vive dentro de VentasTab (ocultarSelectorModo)
  assert.ok(facturarSrc.includes('!ocultarSelectorModo ? ('));

  // Vínculo completo de UUID real desde Caja Rápida -> prefill -> FacturarTab -> POST /api/portal/core/pedidos
  assert.ok(appSrc.includes('const resCore = await registrarMovimientoCuaderno'));
  assert.ok(appSrc.includes('coreCajaId: coreUuid'));
  assert.ok(ventasSrc.includes('cajaMovimientoIds: movIds'));
  assert.ok(ventasSrc.includes('cajaMovimientoIds: ids'));
  assert.ok(facturarSrc.includes('caja_movimiento_ids:'));
  assert.ok(apiSrc.includes('payload.movimientosAgrupados'));
});

test('Fase 4 Paso 2 y 3: Unidades Core (COMERCIO|SERVICIOS|ALQUILER) y Documentos Core (archivo real)', async () => {
  const units = mapearUnidadesCoreAPwa([
    { id: 'u1', nombre: 'Kiosco', tipo: 'COMERCIO', es_principal: true, activa: true, punto_venta_arca: 2 },
    { id: 'u2', nombre: 'Depto Alquiler', tipo: 'ALQUILER', es_principal: false, activa: true, punto_venta_arca: 3 }
  ]);
  assert.equal(units.length, 2);
  assert.equal(units[0].rubroCore, 'COMERCIO');
  assert.equal(units[1].rubroCore, 'ALQUILER');
  assert.equal(units[1].tipo, 'SERVICIOS');

  const mergedDocs = aplicarDocumentosCoreAPortalData(
    { cliente: { CUIT: '20111111112' }, alertasArca: [{ id: 'stale' }] },
    {
      ok: true,
      bloqueos: { constancias: true, alertas_dfe: true },
      vep_actual: {
        id: 'obl-1',
        doc_id: 'vep:obl-1',
        estado: 'PAGADO',
        archivo_proxy_path: '/api/portal/core/documentos/vep%3Aobl-1/archivo'
      },
      historial_vep: [{ id: 'obl-1', periodo: '2026-12', estado: 'PAGADO' }],
      constancia_inscripcion: null,
      f184: null,
      f152: null,
      alertas_dfe: [],
      solicitudes: []
    }
  );
  assert.equal(mergedDocs.cliente.Estado_VEP_Mes, 'PAGADO');
  assert.equal(mergedDocs.alertasArca.length, 0);
  assert.equal(mergedDocs.documentosVigentes.constanciasBloqueadas, true);

  const dlRes = await fetchArchivoDocumentoCore({
    docId: 'doc-f152',
    cuit: '20111111112',
    pin: '4321',
    download: true,
    coreApiUrl: 'https://centro-contro-lgr.vercel.app',
    fetchImpl: async (url, init) => {
      assert.ok(String(url).includes('/api/portal/core/documentos/doc-f152/archivo?download=1'));
      assert.equal(init.headers['X-Portal-Cuit'], '20111111112');
      assert.equal(init.headers['X-Portal-Pin'], '4321');
      return new Response(new Blob(['%PDF-1.4\n'], { type: 'application/pdf' }), {
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="F152_Credencial.pdf"'
        }
      });
    }
  });
  assert.equal(dlRes.ok, true);
  assert.equal(dlRes.filename, 'F152_Credencial.pdf');
});

test('Fase 4 Paso 4: Candados de Plan Esencial ($15.000) y bloqueo fail-closed en F5 sin destrabe momentáneo', () => {
  const cfgEsencial = resolvePlanConfig({
    cliente: { CUIT: '20111111112', Plan_Portal: 'BASICO' }
  });

  // Permitido en Plan Esencial
  assert.equal(cfgEsencial.maxUnidadesExplotacion, 1);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaCuadernoCaja'), true);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaDictadoVoz'), true);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaDisenoFactura'), true);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaMercadoPago'), true);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaGastosFijos'), true);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaAsistenteGrIa'), true);

  // Bloqueado en Plan Esencial
  assert.equal(cfgEsencial.maxGastosMes, 0);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaLecturaIaGastos'), false);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaSemaforoTopes'), false);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaConstanciasEstudio'), false);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaSubidaExtractos'), false);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaAlertasDfe'), false);
  assert.equal(isFeatureEnabled(cfgEsencial, 'habilitaWhatsappContador'), false);

  // Anti-destrabe en F5: incluso si el snapshot local tenía un plan Plus viejo,
  // al hidratarse con `_pendienteValidacionCore: true` mantiene bloqueados todos los módulos restringidos.
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      get length() {
        return store.size;
      },
      key: (i) => Array.from(store.keys())[i] ?? null
    }
  };
  try {
    guardarSnapshotPortal('20111111112', {
      cliente: { CUIT: '20111111112', Plan_Portal: 'PLUS' },
      planConfig: {
        codigoPlan: 'PLUS',
        habilitaSemaforoTopes: true,
        habilitaLecturaIaGastos: true,
        habilitaConstanciasEstudio: true,
        habilitaWhatsappContador: true,
        habilitaGastosFijos: true,
        habilitaAsistenteGrIa: true
      }
    });
    const hydrated = leerSnapshotPortal('20111111112');
    assert.equal(hydrated._pendienteValidacionCore, true);
    const cfgHydrated = resolvePlanConfig(hydrated);
    assert.equal(isFeatureEnabled(cfgHydrated, 'habilitaSemaforoTopes'), false);
    assert.equal(isFeatureEnabled(cfgHydrated, 'habilitaLecturaIaGastos'), false);
    assert.equal(isFeatureEnabled(cfgHydrated, 'habilitaConstanciasEstudio'), false);
    assert.equal(isFeatureEnabled(cfgHydrated, 'habilitaWhatsappContador'), false);
    assert.equal(isFeatureEnabled(cfgHydrated, 'habilitaGastosFijos'), true);
    assert.equal(isFeatureEnabled(cfgHydrated, 'habilitaAsistenteGrIa'), true);
  } finally {
    delete globalThis.window;
  }
});
