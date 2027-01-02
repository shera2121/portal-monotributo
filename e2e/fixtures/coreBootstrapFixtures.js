/**
 * Fixtures E2E fieles 1 a 1 al serializador real de `CentroControlGR`
 * (`core-bootstrap-service.ts` + `core-clientes-service.ts` + `core-documentos-service.ts`).
 */

export const TEST_CUIT = '20111111112';
export const TEST_PIN = '1234';

export const PLANES_COMPARATIVA_CORE = [
  {
    codigoPlan: 'BASICO',
    codigoCore: 'ESENCIAL',
    nombreVisible: 'Plan Esencial',
    activo: true,
    ordenVisual: 1,
    honorarioMensualArs: 15000,
    maxUnidadesExplotacion: 1,
    maxFacturasMes: null,
    maxGastosMes: 0,
    maxExtractosMes: 0,
    habilitaFacturacion: true,
    habilitaMercadoPago: true,
    habilitaDictadoVoz: true,
    habilitaDisenoFactura: true,
    habilitaPresupuestosPdf: true,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaModoPc: true,
    habilitaGastosFijos: true,
    habilitaAsistenteGrIa: true,
    habilitaWhatsappContador: false,
    habilitaSemaforoTopes: false,
    habilitaSimuladorFacturacion: false,
    habilitaEvaluadorPrestamos: false,
    habilitaInformeMensual: false,
    habilitaConstanciasEstudio: false,
    habilitaSubidaExtractos: false,
    habilitaAlertasDfe: false,
    habilitaLecturaIaGastos: false,
    habilitaGestionIntegralDgr: false
  },
  {
    codigoPlan: 'PLUS',
    codigoCore: 'PLUS',
    nombreVisible: 'Plan Plus',
    activo: true,
    ordenVisual: 2,
    honorarioMensualArs: 45000,
    maxUnidadesExplotacion: 2,
    maxFacturasMes: null,
    maxGastosMes: 60,
    maxExtractosMes: 0,
    habilitaFacturacion: true,
    habilitaMercadoPago: true,
    habilitaDictadoVoz: true,
    habilitaDisenoFactura: true,
    habilitaPresupuestosPdf: true,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaModoPc: true,
    habilitaGastosFijos: true,
    habilitaAsistenteGrIa: true,
    habilitaWhatsappContador: true,
    habilitaSemaforoTopes: true,
    habilitaSimuladorFacturacion: true,
    habilitaEvaluadorPrestamos: true,
    habilitaInformeMensual: true,
    habilitaConstanciasEstudio: true,
    habilitaSubidaExtractos: false,
    habilitaAlertasDfe: false,
    habilitaLecturaIaGastos: true,
    habilitaGestionIntegralDgr: false
  },
  {
    codigoPlan: 'ELITE',
    codigoCore: 'INTEGRAL',
    nombreVisible: 'Plan Integral',
    activo: true,
    ordenVisual: 3,
    honorarioMensualArs: 0,
    maxUnidadesExplotacion: 3,
    maxFacturasMes: null,
    maxGastosMes: null,
    maxExtractosMes: null,
    habilitaFacturacion: true,
    habilitaMercadoPago: true,
    habilitaDictadoVoz: true,
    habilitaDisenoFactura: true,
    habilitaPresupuestosPdf: true,
    habilitaCuadernoCaja: true,
    habilitaAgruparVentasDia: true,
    habilitaModoPc: true,
    habilitaGastosFijos: true,
    habilitaAsistenteGrIa: true,
    habilitaWhatsappContador: true,
    habilitaSemaforoTopes: true,
    habilitaSimuladorFacturacion: true,
    habilitaEvaluadorPrestamos: true,
    habilitaInformeMensual: true,
    habilitaConstanciasEstudio: true,
    habilitaSubidaExtractos: true,
    habilitaAlertasDfe: true,
    habilitaLecturaIaGastos: true,
    habilitaGestionIntegralDgr: true
  }
];

function buildModulosCore(planComp) {
  return {
    habilita_facturacion: planComp.habilitaFacturacion,
    habilita_mp_lectura: planComp.habilitaMercadoPago,
    habilita_voz: planComp.habilitaDictadoVoz,
    habilita_marca_ticket: planComp.habilitaDisenoFactura,
    habilita_gastos_fijos: planComp.habilitaGastosFijos,
    habilita_asistente_ia: planComp.habilitaAsistenteGrIa,
    habilita_whatsapp_estudio: planComp.habilitaWhatsappContador,
    habilita_semaforo: planComp.habilitaSemaforoTopes,
    habilita_constancias: planComp.habilitaConstanciasEstudio,
    habilita_extractos_banco: planComp.habilitaSubidaExtractos,
    habilita_alertas_dfe: planComp.habilitaAlertasDfe,
    habilita_lectura_ia_gastos: planComp.habilitaLecturaIaGastos,
    habilita_gestion_integral_dgr: planComp.habilitaGestionIntegralDgr
  };
}

export function buildBootstrapFixture({
  planCore = 'PLUS',
  moraSoloLectura = false,
  vepEstado = 'VEP_DISPONIBLE', // 'SIN_VEP' | 'VEP_DISPONIBLE' | 'PAGADO'
  consentimientoAceptado = true,
  unidades = null,
  overridesCamel = {}
} = {}) {
  const planIdx = planCore === 'ESENCIAL' ? 0 : planCore === 'INTEGRAL' ? 2 : 1;
  const planCompBase = PLANES_COMPARATIVA_CORE[planIdx];
  const planComp = { ...planCompBase, ...overridesCamel };
  const modulosCore = buildModulosCore(planComp);

  const unidadesFinal =
    unidades ||
    (planCore === 'ESENCIAL'
      ? [
          {
            id: '11111111-1111-4111-8111-111111111111',
            cliente_cuit: TEST_CUIT,
            tipo: 'COMERCIO',
            nombre: 'Kiosco Central',
            punto_venta_arca: 2,
            es_principal: true,
            superficie_m2: 28,
            energia_kwh: 1400,
            alquiler_anual: 0,
            locador_exclusivo_reli: false,
            activa: true
          }
        ]
      : planCore === 'PLUS'
        ? [
            {
              id: '11111111-1111-4111-8111-111111111111',
              cliente_cuit: TEST_CUIT,
              tipo: 'COMERCIO',
              nombre: 'Kiosco Central',
              punto_venta_arca: 2,
              es_principal: true,
              superficie_m2: 28,
              energia_kwh: 1400,
              alquiler_anual: 0,
              locador_exclusivo_reli: false,
              activa: true
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              cliente_cuit: TEST_CUIT,
              tipo: 'SERVICIOS',
              nombre: 'Consultoría Digital',
              punto_venta_arca: 1,
              es_principal: false,
              superficie_m2: 0,
              energia_kwh: 0,
              alquiler_anual: 0,
              locador_exclusivo_reli: false,
              activa: true
            }
          ]
        : [
            {
              id: '11111111-1111-4111-8111-111111111111',
              cliente_cuit: TEST_CUIT,
              tipo: 'SERVICIOS',
              nombre: 'Consultoría Digital',
              punto_venta_arca: 1,
              es_principal: true,
              superficie_m2: 0,
              energia_kwh: 0,
              alquiler_anual: 0,
              locador_exclusivo_reli: false,
              activa: true
            },
            {
              id: '22222222-2222-4222-8222-222222222222',
              cliente_cuit: TEST_CUIT,
              tipo: 'COMERCIO',
              nombre: 'Kiosco Central',
              punto_venta_arca: 2,
              es_principal: false,
              superficie_m2: 28,
              energia_kwh: 1400,
              alquiler_anual: 0,
              locador_exclusivo_reli: false,
              activa: true
            },
            {
              id: '33333333-3333-4333-8333-333333333333',
              cliente_cuit: TEST_CUIT,
              tipo: 'ALQUILER',
              nombre: 'Depto Mitre 450',
              punto_venta_arca: 3,
              es_principal: false,
              superficie_m2: 0,
              energia_kwh: 0,
              alquiler_anual: 0,
              locador_exclusivo_reli: true,
              activa: true
            }
          ]);

  const vepObj =
    vepEstado === 'SIN_VEP'
      ? null
      : {
          id: 'obl-vep-2027-01',
          doc_id: 'vep:obl-vep-2027-01',
          periodo: '2027-01',
          periodo_mm_yyyy: '01/2027',
          periodo_label: 'Enero 2027 (01/2027)',
          fecha_vto: '2027-01-20',
          importe: 66020.12,
          estado: vepEstado === 'PAGADO' ? 'PAGADO' : 'PENDIENTE',
          estado_visual: vepEstado,
          pdf_url: 'https://drive.google.com/file/d/fakevep123/view',
          archivo_proxy_path: '/api/portal/core/documentos/vep:obl-vep-2027-01/archivo',
          comprobante_pago_url:
            vepEstado === 'PAGADO' ? 'https://drive.google.com/file/d/fakepago123/view' : null,
          comprobante_pago_proxy_path:
            vepEstado === 'PAGADO'
              ? '/api/portal/core/documentos/vep-pago:obl-vep-2027-01/archivo'
              : null,
          updated_at: '2027-01-02T14:00:00Z'
        };

  return {
    ok: true,
    source: 'gr-estudio-core',
    fetched_at: '2027-01-02T15:00:00Z',
    estado: {
      ok: true,
      cliente: {
        cuit: TEST_CUIT,
        razon_social: 'EDGAR BARRIONUEVO',
        categoria_monotributo: 'C',
        plan_codigo: planCore,
        plan_nombre: planComp.nombreVisible,
        tarifa_vigente: planComp.honorarioMensualArs || 45000,
        dia_vto_honorarios: 10,
        prorroga_vto: null,
        medio_pago_cuota: 'VEP_MANUAL',
        debito_rechazado_mes: false,
        acceso_pwa_suspendido: false,
        max_unidades: planComp.maxUnidadesExplotacion,
        max_gastos_ocr: planCore === 'INTEGRAL' ? 9999 : planComp.maxGastosMes ?? 0
      },
      modulos: modulosCore,
      modulos_pwa: planComp,
      honorarios: {
        periodo_actual: '01/2027',
        periodo_iso: '2027-01',
        estado: moraSoloLectura ? 'VENCIDO' : 'PAGADO',
        importe: planComp.honorarioMensualArs || 45000,
        periodos_impagos: moraSoloLectura ? ['12/2026', '01/2027'] : [],
        mora_estado: moraSoloLectura ? 'SOLO_LECTURA_DIA_20' : 'AL_DIA',
        solo_lectura_mora: moraSoloLectura,
        fecha_ar: '2027-01-22'
      },
      unidades: unidadesFinal.map((u) => ({
        id: u.id,
        tipo: u.tipo,
        nombre: u.nombre,
        es_principal: u.es_principal,
        activa: true
      })),
      gastos_honorarios: [],
      uso_mes: {
        periodo_iso: '2027-01',
        gastos_ocr_activos: planCore === 'PLUS' ? 12 : 0,
        facturas_emitidas_mes: 3
      }
    },
    cliente_perfil: {
      cuit: TEST_CUIT,
      razon_social: 'EDGAR BARRIONUEVO',
      condicion_iva: 'MONOTRIBUTO',
      estado_cliente: 'ACTIVO',
      categoria_monotributo: 'C',
      actividad_principal: 'Comercio / Venta de Bienes',
      es_monotributo_unificado_salta: true,
      tiene_cm: false,
      tiene_iibb_salta: false,
      email: 'edgar@example.com',
      telefono_whatsapp: '3874000000'
    },
    unidades: unidadesFinal,
    unidades_meta: {
      usadas: unidadesFinal.length,
      max_unidades: planComp.maxUnidadesExplotacion,
      puede_agregar: unidadesFinal.length < planComp.maxUnidadesExplotacion,
      plan_sugerido: null
    },
    pedidos: [
      {
        id: 'ped-emitida-1',
        cliente_cuit: TEST_CUIT,
        unidad_id: unidadesFinal[0].id,
        unidad_tipo: unidadesFinal[0].tipo,
        unidad_nombre: unidadesFinal[0].nombre,
        origen: 'MANUAL_PLAN_B',
        tipo_comprobante: 'FC_C',
        pto_vta: 2,
        nro_comprobante: 16,
        receptor_cuit: '30703088534',
        receptor_nombre: 'MercadoLibre S.R.L.',
        concepto: 'Venta insumos de oficina',
        importe: 17600,
        estado: 'EMITIDA',
        cae: '76543210987654',
        cae_vto: '2027-01-12',
        pdf_drive_id: '1t0f42RjKFx3YLFVRc3HqN-RB9lwGGyt7',
        pdf_url_real: 'https://drive.google.com/file/d/1t0f42RjKFx3YLFVRc3HqN-RB9lwGGyt7/view',
        created_at: '2027-01-02T14:00:00Z',
        metadata: { condicionVenta: 'Transferencia / Mercado Pago', condicionIvaDescripcion: 'IVA Responsable Inscripto' }
      }
    ],
    gastos: [
      {
        id: 'gasto-1',
        cliente_cuit: TEST_CUIT,
        origen: 'MANUAL',
        fecha: '2027-01-02',
        periodo: '2027-01',
        numero_comprobante: '0003-00001122',
        proveedor: 'Distribuidora del Norte',
        categoria: 'Compra de mercadería',
        imputacion: 'MERCADERIA',
        importe: 25400,
        consume_cuota_ocr: false,
        estado: 'ACTIVO',
        drive_file_id: null,
        pdf_url: null,
        metadata: { estadoPago: 'Pagado' }
      }
    ],
    gastos_totales: {
      MERCADERIA: 25400,
      GASTO_NEGOCIO: 0,
      PERSONAL: 0,
      BIEN_USO: 0,
      total_negocio: 25400
    },
    cupo_ocr: {
      periodo_iso: '2027-01',
      usados_mes: planCore === 'PLUS' ? 12 : 0,
      max_gastos_ocr: planCore === 'INTEGRAL' ? 9999 : planComp.maxGastosMes ?? 0,
      ilimitado: planCore === 'INTEGRAL',
      restantes: planCore === 'PLUS' ? 48 : planCore === 'ESENCIAL' ? 0 : null
    },
    caja: [
      {
        id: 'caja-1',
        cliente_cuit: TEST_CUIT,
        unidad_id: unidadesFinal[0].id,
        fecha_hora: '2027-01-02T14:15:00Z',
        tipo: 'VENTA',
        descripcion: 'Venta mostrador kiosco',
        importe: 14500,
        medio_cobro: 'EFECTIVO',
        estado_facturacion: 'SIN_FACTURAR',
        pedido_id: null,
        cierre_id: null,
        anulado: false
      }
    ],
    caja_resumen: {
      vendido_hoy: 14500,
      efectivo_neto: 14500,
      digital_hoy: 0,
      fiados_pendientes: 0
    },
    documentos: {
      ok: true,
      cuit: TEST_CUIT,
      periodo_actual: '2027-01',
      periodo_actual_mm_yyyy: '01/2027',
      bloqueos: {
        constancias: !planComp.habilitaConstanciasEstudio,
        alertas_dfe: !planComp.habilitaAlertasDfe,
        motivo_constancias: planComp.habilitaConstanciasEstudio
          ? null
          : 'Disponible desde Plan Plus',
        motivo_alertas_dfe: planComp.habilitaAlertasDfe
          ? null
          : 'Exclusivo Plan Integral'
      },
      vep_actual: vepObj,
      historial_vep: vepObj ? [vepObj] : [],
      constancia_inscripcion: planComp.habilitaConstanciasEstudio
        ? {
            id: 'doc-const-1',
            tipo: 'CONSTANCIA_INSCRIPCION',
            periodo: '2027-01',
            periodo_mm_yyyy: '01/2027',
            fecha_emision: '2027-01-02',
            estado: 'VIGENTE',
            vigente: true,
            vencida: false,
            drive_url: 'https://drive.google.com/file/d/const123/view',
            archivo_proxy_path: '/api/portal/core/documentos/doc-const-1/archivo'
          }
        : null,
      f184: planComp.habilitaConstanciasEstudio
        ? {
            id: 'doc-f184-1',
            tipo: 'F184',
            fecha_emision: '2026-08-15',
            estado: 'VIGENTE',
            motivo: 'Recategorización',
            drive_url: 'https://drive.google.com/file/d/f184/view',
            archivo_proxy_path: '/api/portal/core/documentos/doc-f184-1/archivo'
          }
        : null,
      f152: planComp.habilitaConstanciasEstudio
        ? {
            id: 'doc-f152-1',
            tipo: 'F152_CREDENCIAL',
            fecha_emision: '2026-08-15',
            estado: 'VIGENTE',
            tipo_credencial: 'F152',
            cur: '910000123456',
            drive_url: 'https://drive.google.com/file/d/f152/view',
            archivo_proxy_path: '/api/portal/core/documentos/doc-f152-1/archivo'
          }
        : null,
      alertas_dfe: planComp.habilitaAlertasDfe
        ? [
            {
              id: 'al-dfe-1',
              asunto: 'Aviso DFE recategorización',
              organismo: 'ARCA / DFE',
              detalle: 'Revisar parámetros semestrales.',
              prioridad: 'MEDIA',
              leida: false,
              created_at: '2027-01-02T12:00:00Z'
            }
          ]
        : [],
      solicitudes: []
    },
    consentimiento: consentimientoAceptado
      ? {
          requerido: false,
          aceptado: true,
          vigente: true,
          estado: 'ACEPTADO',
          version: '2.1',
          versionVigente: '2.1',
          versionAceptada: '2.1',
          fecha: '2027-01-02T12:00:00Z',
          fechaAceptacion: '2027-01-02T12:00:00Z',
          fechaRevocacion: null,
          pdfUrl: null
        }
      : {
          requerido: true,
          aceptado: false,
          vigente: false,
          estado: 'PENDIENTE',
          version: null,
          versionVigente: '2.1',
          versionAceptada: null,
          fecha: null,
          fechaAceptacion: null,
          fechaRevocacion: null,
          pdfUrl: null
        },
    planes_comparativa: PLANES_COMPARATIVA_CORE,
    novedades: []
  };
}
