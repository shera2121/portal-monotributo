/**
 * ============================================================================
 * MODO DEMO AISLADO EN CLIENTE — PORTAL MONOTRIBUTO GR ESTUDIO
 * ============================================================================
 * - 100% aislado en el navegador (sessionStorage), sin tocar Apps Script,
 *   planillas de producción ni Google Drive.
 * - Credenciales reservadas: CUIT 20000000000 (20-00000000-0) / PIN 0000.
 * - Perfil realista: Monotributista Categoría C al día, semáforo en verde.
 */

import { TOPE_CATEGORIA_K_VIGENTE } from '../data/escalasMonotributo.js';

export const DEMO_SESSION_STORAGE_KEY = 'gr_portal_demo_session_v1';
export const DEMO_DB_SESSION_KEY = 'gr_portal_demo_db_session_v1';
export const DEMO_FACTURAS_DRAFTS_KEY = 'gr_portal_demo_facturas_drafts_v1';
export const DEMO_FACTURAS_QUEUE_KEY = 'gr_portal_demo_facturas_queue_v1';
export const DEMO_ARCA_HIST_KEY = 'gr_portal_demo_arca_hist_v1';
export const DEMO_FORMATO_COMPROBANTE_KEY = 'gr_portal_demo_formato_v1';

export const DEMO_RESERVED_CREDENTIALS = {
  cuit: '20000000000',
  cuitFormateado: '20-00000000-0',
  pin: '0000'
};

export const DEMO_SIMULATED_ACTION_MESSAGE =
  'Modo Demo: acción simulada (no impacta en planillas ni Drive)';

export interface DemoSessionRecord {
  isDemo: true;
  cuit: string;
  pin: string;
  startedAt: string;
}

function getSafeSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Entorno sin sessionStorage disponible (ej. tests Node)
  }
  return null;
}

export function esCredencialDemoReservada(cuit: unknown, pin: unknown): boolean {
  const cuitLimpio = String(cuit ?? '').replace(/\D/g, '');
  const pinLimpio = String(pin ?? '').trim();
  return (
    cuitLimpio === DEMO_RESERVED_CREDENTIALS.cuit &&
    pinLimpio === DEMO_RESERVED_CREDENTIALS.pin
  );
}

export function leerSesionDemoSessionStorage(): DemoSessionRecord | null {
  const st = getSafeSessionStorage();
  if (!st) return null;
  try {
    const raw = st.getItem(DEMO_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoSessionRecord>;
    if (parsed && parsed.isDemo === true) {
      return {
        isDemo: true,
        cuit: DEMO_RESERVED_CREDENTIALS.cuit,
        pin: DEMO_RESERVED_CREDENTIALS.pin,
        startedAt: String(parsed.startedAt || new Date().toISOString())
      };
    }
  } catch {
    // Ignorar JSON corrupto
  }
  return null;
}

export function activarSesionDemoSessionStorage(): DemoSessionRecord {
  const rec: DemoSessionRecord = {
    isDemo: true,
    cuit: DEMO_RESERVED_CREDENTIALS.cuit,
    pin: DEMO_RESERVED_CREDENTIALS.pin,
    startedAt: new Date().toISOString()
  };
  const st = getSafeSessionStorage();
  if (st) {
    try {
      st.setItem(DEMO_SESSION_STORAGE_KEY, JSON.stringify(rec));
    } catch {
      // Ignorar cuota
    }
  }
  return rec;
}

export function desactivarSesionDemoSessionStorage(): void {
  const st = getSafeSessionStorage();
  if (!st) return;
  try {
    st.removeItem(DEMO_SESSION_STORAGE_KEY);
    st.removeItem(DEMO_DB_SESSION_KEY);
    st.removeItem(`gr_cuaderno_ventas_v1_${DEMO_RESERVED_CREDENTIALS.cuit}`);
    st.removeItem('gr_portal_demo_mp_v1');
    st.removeItem(`gr_mp_mov_links_v1_${DEMO_RESERVED_CREDENTIALS.cuit}`);
    st.removeItem(DEMO_FACTURAS_DRAFTS_KEY);
    st.removeItem(DEMO_FACTURAS_QUEUE_KEY);
    st.removeItem(DEMO_ARCA_HIST_KEY);
    st.removeItem(`${DEMO_ARCA_HIST_KEY}_meta`);
    st.removeItem(DEMO_FORMATO_COMPROBANTE_KEY);
  } catch {
    // Ignorar
  }
}

export function estaEnSesionDemoActiva(): boolean {
  return Boolean(leerSesionDemoSessionStorage()?.isDemo === true);
}

export function leerDbDemoSessionStorage<T = Record<string, unknown>>(): T | null {
  const st = getSafeSessionStorage();
  if (!st) return null;
  try {
    const raw = st.getItem(DEMO_DB_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function guardarDbDemoSessionStorage(db: unknown): void {
  const st = getSafeSessionStorage();
  if (!st) return;
  try {
    st.setItem(DEMO_DB_SESSION_KEY, JSON.stringify(db));
  } catch {
    // Ignorar cuota
  }
}

function obtenerProximoVencimientoISO(): string {
  const hoy = new Date();
  const anio = hoy.getFullYear();
  const mes = hoy.getMonth(); // 0..11
  const dia = hoy.getDate();
  const objetivo = dia <= 20 ? new Date(anio, mes, 20) : new Date(anio, mes + 1, 20);
  const y = objetivo.getFullYear();
  const m = String(objetivo.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-20`;
}

function obtenerFechaLocalHoyISO(): string {
  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = String(hoy.getMonth() + 1).padStart(2, '0');
  const d = String(hoy.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function obtenerPeriodoActualYM(): string {
  return obtenerFechaLocalHoyISO().slice(0, 7);
}

/**
 * Dataset realista de un Monotributista Categoría C al día (Servicios — Salta),
 * con semáforo en verde, comprobantes emitidos/recibidos, vencimientos y novedades.
 */
export function crearDatosDemoCategoriaC() {
  const fechaHoy = obtenerFechaLocalHoyISO();
  const periodoActual = fechaHoy.slice(0, 7);
  const proximoVto = obtenerProximoVencimientoISO();

  return {
    isDemo: true,
    _demo: true,

    cliente: {
      Cliente: 'FERNÁNDEZ LUCAS MATÍAS',
      NombreFantasia: 'Norte Creativo · Consultoría & Diseño',
      CUIT: DEMO_RESERVED_CREDENTIALS.cuit,
      Chat_ID: DEMO_RESERVED_CREDENTIALS.pin,
      PIN: DEMO_RESERVED_CREDENTIALS.pin,
      Localidad: 'Salta Capital, Salta',
      Actividad: 'Servicios',
      Categoria_Actual: 'C',
      Importe_Cuota: 80520.12,
      Dia_Vencimiento: 20,
      Fecha_Proximo_Vencimiento: proximoVto,
      Estado_Pago: 'PAGADO',
      condicionPrevisionalFiscal: 'General',
      aplicaIibbUnificado: 'SI',
      cuotaDesglose: {
        impuesto: 18246.87,
        sipa: 22078.7,
        obraSocial: 25694.55,
        iibb: 14500,
        total: 80520.12
      },
      Tope_Categoria_Actual: 27591480.84,
      Tope_Maximo_Monotributo: TOPE_CATEGORIA_K_VIGENTE,
      Limite_Compras_Art20_CatK: Math.round(TOPE_CATEGORIA_K_VIGENTE * 0.4 * 100) / 100,
      Total_Ventas_Facturadas: 15420000,
      Total_Compras_Gastos: 6890000,
      Ultimo_Comprobante_Bot: '🟢 DENTRO DEL LÍMITE',
      Modalidad_ARCA: 'MANUAL_WEB',
      arcaModo: 'COLA_ESTUDIO',
      Punto_Venta: 2,
      unidadesExplotacion: [
        {
          id: 'U-1',
          nombreComercial: 'Servicios / Taller',
          tipo: 'SERVICIOS',
          puntoVentaArca: 2,
          esPrincipal: true,
          superficieM2: 24,
          energiaKwh: 2100,
          alquilerAnual: 1440000
        },
        {
          id: 'U-2',
          nombreComercial: 'Local / Comercio',
          tipo: 'COMERCIO',
          puntoVentaArca: 3,
          esPrincipal: false,
          superficieM2: 28,
          energiaKwh: 2800,
          alquilerAnual: 1800000
        }
      ],
      Link_Privado: '',
      vepDisponible: null,
      vepSolicitadoPendiente: false,
      solicitudVepPendiente: null,
      constanciaDisponible: {
        tipo: 'Constancia de Opción Monotributo e Inscripción ARCA',
        vigente: true,
        fechaEmision: `${periodoActual}-02`,
        vigenciaHasta: proximoVto,
        periodo: `${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
        codigoCorrelativo: 'SOL-CMT-DEMO-001',
        urlPdf: ''
      },
      documentosVigentes: {
        constanciaInscripcion: {
          tipo: 'Constancia de Opción Monotributo e Inscripción ARCA',
          vigente: true,
          fechaEmision: `${periodoActual}-02`,
          periodo: `${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
          codigoCorrelativo: 'SOL-CMT-DEMO-001',
          urlPdf: ''
        },
        f184: {
          vigente: true,
          fileId: 'DEMO-F184',
          url: '',
          urlPdf: '',
          downloadUrl: '',
          fechaActualizacion: `02/${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
          motivo: 'Recategorización',
          codigoCorrelativo: 'SOL-184-DEMO-001',
          solicitudPendiente: false
        },
        f152: {
          vigente: true,
          fileId: 'DEMO-F152',
          url: '',
          urlPdf: '',
          downloadUrl: '',
          fechaActualizacion: `02/${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
          tipoCredencial: 'F152',
          cur: '00200000000099123456',
          codigoCorrelativo: 'SOL-152-DEMO-001',
          solicitudPendiente: false
        }
      },
      historialVep: [
        {
          periodo: `${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
          periodoYm: periodoActual,
          impuesto: 'Monotributo',
          importe: 66020.12,
          estadoPago: 'PAGADO',
          vep: null,
          comprobantePago: {
            fileId: 'DEMO-PAGO-ACT',
            url: '',
            urlPdf: '',
            downloadUrl: '',
            fechaPago: `18/${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
            fechaCargaPago: `18/${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)} 14:30`,
            importePagado: 66020.12,
            medioPago: 'PagoMisCuentas (Demo)'
          }
        }
      ],
      ultimaConstanciaPago: {
        periodo: `${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
        periodoYm: periodoActual,
        fileId: 'DEMO-PAGO-ACT',
        url: '',
        urlPdf: '',
        downloadUrl: '',
        fechaPago: `18/${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)}`,
        fechaCargaPago: `18/${periodoActual.slice(5, 7)}/${periodoActual.slice(0, 4)} 14:30`,
        importePagado: 66020.12,
        medioPago: 'PagoMisCuentas (Demo)'
      },
      plan: 'ELITE',
      planPortal: 'ELITE',
      planInfo: {
        codigo: 'ELITE',
        nombre: 'Plan Integral (Demo sin restricciones)',
        estadoCuenta: 'Activo',
        limites: {
          maxFacturasMes: null,
          maxGastosMes: null,
          maxExtractosMes: null,
          maxClientesAgenda: null
        },
        usoActual: {
          periodo: periodoActual,
          facturasMes: 5,
          gastosMes: 6
        },
        features: {
          dictadoVoz: true,
          presupuestosMarca: true,
          disenoFactura: true,
          mercadoPago: true,
          simulador: true,
          reclamoWhatsapp: true,
          lecturaIaGastos: true
        }
      }
    },

    consentimiento: {
      aceptado: true,
      requerido: false,
      estado: 'ACEPTADO',
      versionTerminos: '2.1',
      versionPrivacidad: '2.1',
      fechaAceptacion: `${periodoActual}-01T09:00:00-03:00`
    },

    cuadernoCaja: [
      {
        id: 'CUAD-DEMO-1',
        fecha: fechaHoy,
        hora: '09:40',
        importe: 38500,
        detalle: 'Venta mostrador — repuestos y accesorios',
        medioCobro: 'Transferencia / QR',
        estadoFiscal: 'ANOTADO_CUADERNO',
        facturado: false,
        unidadId: 'U-2',
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        puntoVentaArca: 3,
        fechaCobro: fechaHoy
      },
      {
        id: 'CUAD-DEMO-2',
        fecha: fechaHoy,
        hora: '10:15',
        importe: 14200,
        detalle: 'Insumos varios',
        medioCobro: 'Efectivo',
        estadoFiscal: 'ANOTADO_CUADERNO',
        facturado: false,
        unidadId: 'U-2',
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        puntoVentaArca: 3,
        fechaCobro: fechaHoy
      },
      {
        id: 'CUAD-DEMO-3',
        fecha: fechaHoy,
        hora: '11:05',
        importe: 26800,
        detalle: 'Venta con tarjeta débito',
        medioCobro: 'Tarjeta',
        estadoFiscal: 'ANOTADO_CUADERNO',
        facturado: false,
        unidadId: 'U-2',
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        puntoVentaArca: 3,
        fechaCobro: fechaHoy
      },
      {
        id: 'CUAD-DEMO-4',
        fecha: fechaHoy,
        hora: '11:30',
        importe: 45000,
        detalle: 'Seña pedido mostrador (Juan Pérez)',
        medioCobro: 'A cobrar / Fiado',
        estadoFiscal: 'FIADO_PENDIENTE',
        facturado: false,
        unidadId: 'U-2',
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        puntoVentaArca: 3,
        clienteNombre: 'Juan Pérez',
        fechaCobro: ''
      }
    ],

    resumen12Meses: {
      periodoDesde: '2026-01',
      periodoHasta: periodoActual,
      ventasAcumuladas: 15420000,
      comprasGastosAcumulados: 6890000,
      cantidadVentas: 34,
      cantidadCompras: 41,
      ultimaActualizacion: `${periodoActual}-10 09:30`
    },

    ventas: [
      {
        id: 'DEMO-V-105',
        tipoComprobante: 'Factura C',
        numeroComprobante: '0002-00000219',
        cae: '76491820451230',
        vtoCae: proximoVto,
        fecha: `${periodoActual}-08`,
        periodo: periodoActual,
        concepto: 'Servicios',
        fechaDesde: `${periodoActual}-01`,
        fechaHasta: `${periodoActual}-08`,
        receptorTipo: 'CUIT / DNI específico',
        receptorDocumento: '30-71548291-2',
        receptorNombre: 'Bodega Valle Calchaquí S.R.L.',
        condicionIva: 'IVA Responsable Inscripto',
        condicionIvaReceptorId: 1,
        condicionVenta: 'Transferencia / Mercado Pago',
        descripcion: 'Gestión mensual de campañas digitales y diseño de piezas',
        importe: 780000,
        unidadId: 'U-1',
        unidadExplotacion: 'Servicios / Taller',
        tipoUnidad: 'SERVICIOS',
        medioCobro: 'Transferencia / QR',
        estadoFiscal: 'FACTURADO_ARCA',
        estadoPago: 'Cobrada',
        montoCancelado: 780000,
        estado: 'Emitida / Con CAE',
        motivoObservacion: '',
        archivoUrl: ''
      },
      {
        id: 'DEMO-V-104',
        tipoComprobante: 'Factura C',
        numeroComprobante: '0002-00000218',
        cae: '76488712309451',
        vtoCae: proximoVto,
        fecha: `${periodoActual}-05`,
        periodo: periodoActual,
        concepto: 'Servicios',
        fechaDesde: `${periodoActual}-01`,
        fechaHasta: `${periodoActual}-05`,
        receptorTipo: 'CUIT / DNI específico',
        receptorDocumento: '30-70984512-9',
        receptorNombre: 'Hotel Colonial Salta S.A.',
        condicionIva: 'IVA Responsable Inscripto',
        condicionIvaReceptorId: 1,
        condicionVenta: 'Cuenta Corriente',
        descripcion: 'Rediseño de identidad visual y catálogo digital temporada alta',
        importe: 920000,
        unidadId: 'U-1',
        unidadExplotacion: 'Servicios / Taller',
        tipoUnidad: 'SERVICIOS',
        medioCobro: 'Cuenta Corriente',
        estadoFiscal: 'FACTURADO_ARCA',
        estadoPago: 'Pendiente de Cobro',
        montoCancelado: 300000,
        estado: 'Emitida / Con CAE',
        motivoObservacion: '',
        archivoUrl: ''
      },
      {
        id: 'DEMO-V-103',
        tipoComprobante: 'Nota de Crédito C',
        numeroComprobante: '0002-00000019',
        cae: '76471029384712',
        fecha: '2026-11-24',
        periodo: '2026-11',
        concepto: 'Servicios',
        fechaDesde: '2026-11-01',
        fechaHasta: '2026-11-30',
        receptorTipo: 'CUIT / DNI específico',
        receptorDocumento: '27-31884512-6',
        receptorNombre: 'Estudio Jurídico Belgrano',
        condicionIva: 'Responsable Monotributo',
        condicionIvaReceptorId: 6,
        condicionVenta: 'Transferencia / Mercado Pago',
        descripcion: 'Bonificación por ajuste de pauta mensual',
        importe: 140000,
        estadoPago: 'Cobrada',
        montoCancelado: 140000,
        estado: 'Emitida / Con CAE',
        motivoObservacion: '',
        archivoUrl: ''
      },
      {
        id: 'DEMO-V-102',
        tipoComprobante: 'Factura C',
        numeroComprobante: '0002-00000212',
        cae: '76460192837465',
        fecha: '2026-11-12',
        periodo: '2026-11',
        concepto: 'Servicios',
        fechaDesde: '2026-11-01',
        fechaHasta: '2026-11-12',
        receptorTipo: 'Consumidor Final',
        receptorDocumento: '',
        receptorNombre: 'Consumidor Final',
        condicionIva: 'Consumidor Final',
        condicionIvaReceptorId: 5,
        condicionVenta: 'Contado',
        descripcion: 'Consultoría puntual en optimización de tienda online',
        importe: 350000,
        estadoPago: 'Cobrada',
        montoCancelado: 350000,
        estado: 'Emitida / Con CAE',
        motivoObservacion: '',
        archivoUrl: ''
      }
    ],

    comprasGastos: [
      {
        id: 'DEMO-C-205',
        clasificacion: 'Gasto operativo',
        tipoComprobante: 'Factura A',
        fecha: `${periodoActual}-06`,
        periodo: periodoActual,
        importe: 62400,
        categoriaGasto: 'Gastos operativos',
        unidadId: 'U-1',
        unidadExplotacion: 'Servicios / Taller',
        tipoUnidad: 'SERVICIOS',
        medioCobro: 'Transferencia / QR',
        estadoFiscal: 'COMPROBANTE_GASTO',
        proveedor: 'TELECOM ARGENTINA S.A.',
        cuitEmisor: '30-63945373-8',
        numeroComprobante: '0144-09821455',
        observacion: 'Internet fibra óptica oficina — período actual',
        estadoPago: 'Pagado',
        montoCancelado: 62400,
        estado: 'Registrado',
        motivoObservacion: '',
        archivoNombre: 'telecom_fibra_demo.pdf',
        archivoTamano: 142100,
        archivoTipo: 'application/pdf',
        archivoUrl: '',
        fechaCarga: `${periodoActual}-07T11:20:00-03:00`
      },
      {
        id: 'DEMO-C-204',
        clasificacion: 'Gasto operativo',
        tipoComprobante: 'Factura B',
        fecha: `${periodoActual}-04`,
        periodo: periodoActual,
        importe: 48950,
        proveedor: 'EDESA S.A.',
        cuitEmisor: '30-68897442-1',
        numeroComprobante: '0012-00491022',
        observacion: 'Energía eléctrica oficina Salta',
        estadoPago: 'Pendiente de Pago',
        montoCancelado: 0,
        estado: 'Registrado',
        motivoObservacion: '',
        archivoNombre: 'edesa_demo.pdf',
        archivoTamano: 168400,
        archivoTipo: 'application/pdf',
        archivoUrl: '',
        fechaCarga: `${periodoActual}-05T09:10:00-03:00`
      },
      {
        id: 'DEMO-C-203',
        clasificacion: 'Compra / Proveedor',
        tipoComprobante: 'Factura C',
        fecha: '2026-11-26',
        periodo: '2026-11',
        importe: 185000,
        categoriaGasto: 'Compra de mercadería',
        unidadId: 'U-2',
        unidadExplotacion: 'Local / Comercio',
        tipoUnidad: 'COMERCIO',
        medioCobro: 'Transferencia / QR',
        estadoFiscal: 'COMPROBANTE_GASTO',
        proveedor: 'IMPRENTA DEL NORTE S.R.L.',
        cuitEmisor: '30-71203948-5',
        numeroComprobante: '0004-00018290',
        observacion: 'Insumos gráficos y papelería comercial',
        estadoPago: 'Pagado',
        montoCancelado: 185000,
        estado: 'Registrado',
        motivoObservacion: '',
        archivoNombre: 'imprenta_norte_demo.jpg',
        archivoTamano: 215000,
        archivoTipo: 'image/jpeg',
        archivoUrl: '',
        fechaCarga: '2026-11-27T14:40:00-03:00'
      },
      {
        id: 'DEMO-C-202',
        clasificacion: 'Pago VEP / Monotributo',
        tipoComprobante: 'Comprobante VEP',
        fecha: '2026-11-18',
        periodo: '2026-11',
        importe: 80520.12,
        proveedor: 'ARCA — Monotributo Unificado Salta',
        cuitEmisor: '33-69345023-9',
        numeroComprobante: 'VEP-202611-0091',
        observacion: 'Cuota mensual Cat. C abonada en término',
        estadoPago: 'Pagado',
        montoCancelado: 80520.12,
        estado: 'Registrado',
        motivoObservacion: '',
        archivoNombre: 'vep_monotributo_catC.pdf',
        archivoTamano: 98200,
        archivoTipo: 'application/pdf',
        archivoUrl: '',
        fechaCarga: '2026-11-18T16:05:00-03:00'
      }
    ],

    pendientesDemo: [
      {
        fila: 101,
        fechaComp: `${periodoActual}-05`,
        tipoComp: 'Factura C',
        nroComp: '0002-00000218',
        cuitContraparte: '30709845129',
        razonSocial: 'Hotel Colonial Salta S.A.',
        importeTotal: 920000,
        importeCancelado: 300000,
        saldoPendiente: 620000,
        estadoPago: 'Pago Parcial',
        tipoMovimiento: 'HABER',
        linkPdf: ''
      },
      {
        fila: 102,
        fechaComp: `${periodoActual}-04`,
        tipoComp: 'Factura B',
        nroComp: '0012-00491022',
        cuitContraparte: '30688974421',
        razonSocial: 'EDESA S.A.',
        importeTotal: 48950,
        importeCancelado: 0,
        saldoPendiente: 48950,
        estadoPago: 'Pendiente de Pago',
        tipoMovimiento: 'DEBE',
        linkPdf: ''
      }
    ],

    solicitudesTramites: [
      {
        id: 'DEMO-SOL-01',
        cuit: DEMO_RESERVED_CREDENTIALS.cuit,
        fecha: `${periodoActual}-02`,
        tipo: 'Constancia de Monotributo',
        impuesto: 'Monotributo',
        periodo: periodoActual,
        detalle: 'Constancia de Opción Cat. C vigente',
        estado: 'Enviado',
        observaciones: 'Disponible para descarga y presentación bancaria (Demo).'
      }
    ],

    alertasArca: [
      {
        id: 'DEMO-AL-01',
        fecha: `${periodoActual}-09`,
        origen: 'GR Estudio Impositivo Digital',
        titulo: 'Cuota Monotributo Cat. C al día',
        detalle:
          'Tu situación fiscal se encuentra en regla (55,9% del tope anual de Categoría C). Próximo vencimiento: día 20.',
        prioridad: 'Normal',
        leida: false
      },
      {
        id: 'DEMO-AL-02',
        fecha: `${periodoActual}-03`,
        origen: 'Domicilio Fiscal Electrónico (ARCA)',
        titulo: 'Sin intimaciones ni novedades urgentes',
        detalle:
          'Ventanilla electrónica controlada por el estudio sin requerimientos pendientes.',
        prioridad: 'Normal',
        leida: true
      }
    ],

    novedades: [
      {
        id: 'DEMO-NOV-01',
        activo: true,
        etiqueta: 'VENCIMIENTOS',
        titulo: 'Próximo vencimiento Monotributo Unificado Salta: día 20',
        descripcion:
          'Recordá tener saldo disponible si adheriste al débito automático o solicitá tu VEP en 1 toque desde el inicio.',
        textoBoton: '',
        enlaceUrl: '',
        estilo: 'petroleo'
      },
      {
        id: 'DEMO-NOV-02',
        activo: true,
        etiqueta: 'ESTUDIO DIGITAL',
        titulo: 'Subí tus tickets y facturas desde WhatsApp o la cámara',
        descripcion:
          'Nuestra IA lee automáticamente CUIT, fecha e importe y actualiza tu semáforo de recategorización al instante.',
        textoBoton: '',
        enlaceUrl: '',
        estilo: 'verde'
      }
    ]
  };
}

/**
 * Simula la lectura OCR de un comprobante en Modo Demo con el mismo formato
 * de respuesta que el backend real de Apps Script (analyzeReceipt).
 */
export function simularLecturaOcrDemo(payload: {
  archivoNombre?: string;
  archivoTipo?: string;
} = {}) {
  const hoy = new Date();
  const fechaHoy = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(
    hoy.getDate()
  ).padStart(2, '0')}`;
  const periodo = fechaHoy.slice(0, 7);
  const nombre = String(payload?.archivoNombre || '').toLowerCase();

  const esExtracto =
    payload?.archivoTipo === 'text/csv' ||
    /\.csv$|extracto|resumen|movimientos|mercadopago|mercado.?pago|galicia|santander|macro|bbva/.test(
      nombre
    );

  if (esExtracto) {
    const entidad = nombre.includes('macro')
      ? 'Banco Macro'
      : nombre.includes('galicia')
        ? 'Banco Galicia'
        : nombre.includes('santander')
          ? 'Banco Santander'
          : nombre.includes('bbva')
            ? 'BBVA'
            : 'Mercado Pago';
    return {
      ok: true,
      demo: true,
      isDemo: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
      datos: {
        clasificacion: 'Resumen Bancario / Mercado Pago',
        tipoOperacion: 'CONCILIACION',
        entidad,
        proveedor: entidad,
        periodo,
        cantidadMovimientos: 34,
        fecha: fechaHoy,
        retencionesDetectadas: [
          {
            tipo: entidad === 'Mercado Pago' ? 'SIRCUPA' : 'SIRCREB',
            jurisdiccion: '917 - Salta',
            fecha: fechaHoy,
            importe: 3250,
            descripcion:
              entidad === 'Mercado Pago'
                ? 'Retención SIRCUPA IIBB Salta (Demo)'
                : 'Retención SIRCREB IIBB Salta (Demo)'
          },
          {
            tipo: entidad === 'Mercado Pago' ? 'SIRCUPA' : 'SIRCREB',
            jurisdiccion: '917 - Salta',
            fecha: fechaHoy,
            importe: 1600,
            descripcion: 'Retención acreditaciones bancarias (Demo)'
          }
        ],
        observacion: `Período ${periodo} — 34 movimientos detectados (Demo)`
      }
    };
  }

  if (/\bvep\b|monotributo|arca|afip/i.test(nombre)) {
    return {
      ok: true,
      demo: true,
      isDemo: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
      datos: {
        clasificacion: 'Pago VEP / Monotributo',
        tipoComprobante: 'VEP',
        tipoOperacion: 'Pago Impuesto',
        fecha: fechaHoy,
        importe: 80520.12,
        proveedor: 'ARCA — Monotributo Unificado',
        cuitEmisor: '33-69345023-9',
        numeroComprobante: '0000-48291034',
        observacion: `VEP Monotributo período ${periodo} (lectura demo simulada)`
      }
    };
  }

  if (/ticket|super|mercado|farmacia|estacion|ypf|shell/i.test(nombre)) {
    return {
      ok: true,
      demo: true,
      isDemo: true,
      mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
      datos: {
        clasificacion: 'Ticket / Otro',
        tipoComprobante: 'Ticket Factura B',
        tipoOperacion: 'Compra / Gasto',
        fecha: fechaHoy,
        importe: 32450,
        proveedor: 'ESTACIÓN DE SERVICIO NORTE S.R.L.',
        cuitEmisor: '30-71122334-5',
        puntoVenta: 4,
        numero: 18492,
        cae: '76480911223344',
        netoGravado: 26818.18,
        iva21: 5631.82,
        iva105: 0,
        otrosTributos: 0,
        observacion: 'Combustible y gastos de movilidad (lectura demo simulada)'
      }
    };
  }

  return {
    ok: true,
    demo: true,
    isDemo: true,
    mensaje: DEMO_SIMULATED_ACTION_MESSAGE,
    datos: {
      clasificacion: 'Gasto operativo',
      tipoComprobante: 'Factura A',
      tipoOperacion: 'Compra / Gasto',
      fecha: fechaHoy,
      importe: 78650,
      proveedor: 'TELECOM ARGENTINA S.A.',
      cuitEmisor: '30-63945373-8',
      numeroComprobante: '0144-09124877',
      cae: '76471829304512',
      netoGravado: 65000,
      iva21: 13650,
      iva105: 0,
      otrosTributos: 0,
      percepcionIIBB: 2275,
      percepcionIVA: 0,
      jurisdiccionIIBB: '917 - Salta',
      retencionesDetectadas: [],
      observacion: 'Servicio de internet fibra óptica y telefonía (lectura demo simulada)'
    }
  };
}
