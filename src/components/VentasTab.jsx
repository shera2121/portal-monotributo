import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  FileSpreadsheet,
  Lock,
  Moon,
  Palette,
  Receipt,
  Sun,
  Users,
  Wallet
} from 'lucide-react';
import { ARCA_DIRECT_MODE } from '../config.js';
import { toArDateIso } from '../utils/arTime.js';
import {
  mapearMedioCobroACondicionVenta,
  reconciliarMovimientosConVentasArca
} from '../utils/cuadernoVentas.js';
import {
  ESTADOS_PRESUPUESTO,
  construirVentaDesdePresupuesto,
  leerAnulacionesLocales,
  liberarAnulacionPedidaLocal,
  reconciliarAnulacionesConVentas,
  reconciliarPresupuestosConVentas,
  registrarAnulacionEmitidaLocal,
  registrarAnulacionPedidaLocal,
  resolverModalidadFacturacion
} from '../utils/flujoComercial.js';
import {
  actualizarPresupuestoCliente,
  guardarDisenoCliente,
  leerDisenoCliente,
  leerPresupuestosCliente
} from '../utils/marcaDiseno.js';
import {
  findMinPlanForFeature,
  isFeatureEnabled,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';
import {
  construirMovimientoCuadernoDesdeCobroMp,
  construirPrefillFacturaAgrupadaDesdeCobrosMp,
  construirPrefillFacturaDesdeCobroMp,
  obtenerMpPaymentIdDeMovimiento,
  vincularMovimientoCuadernoAMp,
  yaExisteCobroMpEnMovimientos
} from '../utils/mercadoPagoBridge.js';
import {
  cancelarFacturaColaArca,
  eliminarBorradorFactura,
  encolarFacturaArca,
  guardarBorradorFactura,
  listarBorradoresYColaFacturas,
  reintentarFacturaColaArca,
  updateMpPaymentState
} from '../services/api.js';
import {
  MSG_EN_COLA_ARCA,
  construirPrefillDesdeFacturaDuplicada
} from '../utils/borradoresColaFacturas.js';
import AnularFacturaModal from './AnularFacturaModal.jsx';
import BorradoresColaFacturasPanel from './BorradoresColaFacturasPanel.jsx';
import CajaRapidaPanel from './CajaRapidaPanel.jsx';
import ClientesTab from './ClientesTab.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import FacturarTab from './FacturarTab.jsx';
import HistorialTab from './HistorialTab.jsx';
import MarcaDisenoModal from './MarcaDisenoModal.jsx';
import PendientesTab from './PendientesTab.jsx';
import SelectorUnidadesBar from './SelectorUnidadesBar.jsx';

export default function VentasTab({
  cliente = null,
  planInfo = null,
  ventas = [],
  comprasGastos = [],
  solicitudesDocumentos = [],
  sesionPin = '',
  unidades = [],
  unidadActiva = null,
  onSeleccionarUnidad,
  movimientosCuaderno = [],
  subTabExterna = '',
  subTabNonce = 0,
  onAgregarMovimientoCuaderno,
  onAgregarAjusteEfectivoCuaderno,
  onEditarMovimientoCuaderno,
  onEliminarMovimientoCuaderno,
  onCobrarFiadoCuaderno,
  onMarcarMovimientosFacturados,
  onMarcarMovimientosFacturaPedida,
  onLiberarMovimientoFacturaPedida,
  onMarcarMovimientosAnulacionPedida,
  onMarcarMovimientosAnuladosNc,
  onLiberarMovimientosAnulacionPedida,
  onReconciliarMovimientosCuaderno,
  onCerrarCajaDiaria,
  onReabrirCajaDiaria = null,
  isDemo = false,
  soloLecturaMora = false,
  onNotificarAlertaEstudio,
  onSolicitarFactura,
  onGuardarPdfEstilizado,
  onPendientesActualizados,
  onRefrescar,
  actualizando = false,
  onAbrirUpgradePlan,
  onAbrirImportarHistorialArca = null,
  tema = 'light',
  onToggleTema = null,
  onToast
}) {
  const defaultVistaPorUnidad = (unidad) =>
    unidad?.tipo === 'COMERCIO' ? 'caja' : 'factura';

  const [vista, setVista] = useState(() => defaultVistaPorUnidad(unidadActiva));
  const [cajaSubTab, setCajaSubTab] = useState('caja');
  const [prefillVenta, setPrefillVenta] = useState(null);
  const [clientePreseleccionado, setClientePreseleccionado] = useState(null);
  const [modalDisenoGlobal, setModalDisenoGlobal] = useState(false);
  const [disenoVersion, setDisenoVersion] = useState(0);
  const [facturaAAnular, setFacturaAAnular] = useState(null);
  const [anulacionesMapa, setAnulacionesMapa] = useState(() =>
    leerAnulacionesLocales(cliente?.CUIT)
  );
  const [mpRefreshNonce, setMpRefreshNonce] = useState(0);
  const [draftsFacturas, setDraftsFacturas] = useState([]);
  const [colaArcaItems, setColaArcaItems] = useState([]);
  const [procesandoBorradorColaId, setProcesandoBorradorColaId] = useState('');

  const cargarBorradoresYCola = async () => {
    const cuitCli = cliente?.CUIT || '';
    if (!cuitCli) {
      setDraftsFacturas([]);
      setColaArcaItems([]);
      return;
    }
    const res = await listarBorradoresYColaFacturas({
      cuit: cuitCli,
      pin: sesionPin,
      isDemo
    });
    if (res?.ok) {
      setDraftsFacturas(Array.isArray(res.drafts) ? res.drafts : []);
      setColaArcaItems(Array.isArray(res.queue) ? res.queue : []);
    }
  };

  useEffect(() => {
    void cargarBorradoresYCola();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente?.CUIT, sesionPin, isDemo]);

  const queuedMpPaymentIds = Array.from(
    new Set(
      (Array.isArray(colaArcaItems) ? colaArcaItems : [])
        .filter((it) => it && it.status === 'EN_COLA_ARCA')
        .flatMap((it) => {
          const p = it.payload || {};
          const arr = Array.isArray(p.mpPaymentIds) ? p.mpPaymentIds : [];
          return p.mpPaymentId ? [p.mpPaymentId, ...arr] : arr;
        })
        .map((x) => String(x || '').trim())
        .filter(Boolean)
    )
  );

  const handleFacturarCobrosMpAgrupados = (cobros = []) => {
    const prefill = construirPrefillFacturaAgrupadaDesdeCobrosMp(cobros);
    if (!prefill) return;
    setPrefillVenta(prefill);
    setVista('factura');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleDuplicarFactura = (factura) => {
    if (!factura) return;
    const prefill = construirPrefillDesdeFacturaDuplicada(factura);
    setPrefillVenta(prefill);
    setVista('factura');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const bloquearAccionMora = (accionLabel = 'esta operación') => {
    if (!isDemo && soloLecturaMora) {
      onToast?.(
        `Tu cuenta está en modo solo lectura (día 20). Regularizá tus honorarios para realizar ${accionLabel}.`,
        'error'
      );
      return true;
    }
    return false;
  };

  const handleGuardarBorrador = async ({ id, payload }) => {
    if (bloquearAccionMora('guardar borradores')) return null;
    const res = await guardarBorradorFactura({
      cuit: cliente?.CUIT || '',
      pin: sesionPin,
      id,
      payload,
      isDemo
    });
    await cargarBorradoresYCola();
    return res?.draft || null;
  };

  const handleEliminarBorrador = async ({ id, silencioso = false }) => {
    if (!id) return;
    if (bloquearAccionMora('modificar borradores')) return;
    setProcesandoBorradorColaId(id);
    try {
      await eliminarBorradorFactura({
        cuit: cliente?.CUIT || '',
        pin: sesionPin,
        id,
        isDemo
      });
      setDraftsFacturas((prev) => prev.filter((d) => d.id !== id));
      if (!silencioso) onToast?.('Borrador eliminado.');
    } catch (err) {
      if (!silencioso) onToast?.(err?.message || 'No se pudo eliminar el borrador.', 'error');
    } finally {
      setProcesandoBorradorColaId('');
    }
  };

  const handleEditarBorrador = (draft) => {
    if (!draft?.payload) return;
    if (bloquearAccionMora('editar borradores')) return;
    setPrefillVenta({
      ...draft.payload,
      borradorId: draft.id,
      origenTipo: 'BORRADOR'
    });
    setVista('factura');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleEncolarFacturaArca = async ({ clientRequestId, payload, lastError }) => {
    if (bloquearAccionMora('encolar facturas')) return null;
    const res = await encolarFacturaArca({
      cuit: cliente?.CUIT || '',
      pin: sesionPin,
      clientRequestId,
      payload,
      lastError,
      isDemo
    });
    await cargarBorradoresYCola();
    onToast?.(MSG_EN_COLA_ARCA, 'info');
    return res?.queueItem || null;
  };

  const handleReintentarCola = async (item) => {
    if (!item?.clientRequestId) return;
    if (bloquearAccionMora('reintentar la cola ARCA')) return;
    setProcesandoBorradorColaId(item.clientRequestId);
    try {
      const res = await reintentarFacturaColaArca({
        cuit: cliente?.CUIT || '',
        pin: sesionPin,
        clientRequestId: item.clientRequestId,
        isDemo
      });
      if (res?.status === 'EMITIDA') {
        onToast?.(
          res.message ||
            `Factura C ${res.nroFormateado || ''} emitida (CAE: ${res.cae || ''}).`,
          'success'
        );
        setMpRefreshNonce((n) => n + 1);
        onRefrescar?.();
      } else {
        onToast?.(res?.message || MSG_EN_COLA_ARCA, 'error');
      }
      await cargarBorradoresYCola();
    } catch (err) {
      onToast?.(err?.message || 'No se pudo reintentar la factura.', 'error');
    } finally {
      setProcesandoBorradorColaId('');
    }
  };

  const handleCancelarCola = async (item) => {
    if (!item?.clientRequestId) return;
    if (bloquearAccionMora('modificar la cola ARCA')) return;
    setProcesandoBorradorColaId(item.clientRequestId);
    try {
      await cancelarFacturaColaArca({
        cuit: cliente?.CUIT || '',
        pin: sesionPin,
        clientRequestId: item.clientRequestId,
        isDemo
      });
      setColaArcaItems((prev) =>
        prev.filter((it) => it.clientRequestId !== item.clientRequestId)
      );
      onToast?.('Factura quitada de la cola.');
    } catch (err) {
      onToast?.(err?.message || 'No se pudo cancelar de la cola.', 'error');
    } finally {
      setProcesandoBorradorColaId('');
    }
  };

  const handleEditarColaRevision = (item) => {
    if (!item?.payload) return;
    setPrefillVenta({
      ...item.payload,
      origenTipo: 'REVISION_COLA'
    });
    setVista('factura');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const esComercio = unidadActiva?.tipo === 'COMERCIO';
  const modalidadFacturacion = resolverModalidadFacturacion(cliente, {
    arcaDirectModeGlobal: ARCA_DIRECT_MODE
  });
  const planCfg = resolvePlanConfig({ ...(planInfo || {}), planInfo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo });
  const permiteCuadernoCaja = isFeatureEnabled(planCfg, 'habilitaCuadernoCaja', {
    esSesionDemo: isDemo
  });
  const permitePresupuestos = isFeatureEnabled(planCfg, 'habilitaPresupuestosPdf', {
    esSesionDemo: isDemo
  });
  const permiteDisenoFactura = isFeatureEnabled(planCfg, 'habilitaDisenoFactura', {
    esSesionDemo: isDemo
  });
  const minPlanCaja = findMinPlanForFeature(planesComparativa, 'habilitaCuadernoCaja', planCfg);
  const minPlanPresupuestos = findMinPlanForFeature(planesComparativa, 'habilitaPresupuestosPdf', planCfg);
  const minPlanDiseno = findMinPlanForFeature(planesComparativa, 'habilitaDisenoFactura', planCfg);

  // Sincronizar vista predeterminada al cambiar unidad activa (COMERCIO -> Caja Rápida, SERVICIOS -> Factura C)
  useEffect(() => {
    setVista(defaultVistaPorUnidad(unidadActiva));
  }, [unidadActiva?.id, unidadActiva?.tipo]);

  // Reconciliación automática al llegar ventas actualizadas desde el backend:
  // si una factura manual pasó a Emitida/CAE, actualiza ventas y presupuestos en "Factura pedida".
  useEffect(() => {
    const cuitCli = cliente?.CUIT || '';
    if (!cuitCli || !Array.isArray(ventas) || ventas.length === 0) return;

    const { cambios: cambiosPres } = reconciliarPresupuestosConVentas(
      leerPresupuestosCliente(cuitCli),
      ventas
    );
    if (cambiosPres.length > 0) {
      cambiosPres.forEach((c) => {
        actualizarPresupuestoCliente(
          cuitCli,
          c.id,
          c.destrabado
            ? { estado: c.estado, solicitudVinculada: null }
            : { estado: ESTADOS_PRESUPUESTO.FACTURADO, facturaVinculada: c.facturaVinculada }
        );
      });
    }

    if (onReconciliarMovimientosCuaderno) {
      onReconciliarMovimientosCuaderno(ventas);
    } else {
      reconciliarMovimientosConVentasArca(cuitCli, ventas);
    }

    const { mapa: mapaRec } = reconciliarAnulacionesConVentas(cuitCli, ventas);
    setAnulacionesMapa(mapaRec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ventas, cliente?.CUIT]);

  const handleAnulacionCompletada = (info = {}) => {
    const cuitCli = cliente?.CUIT || '';
    const nroFac = String(info.numeroFactura || '').trim();
    if (!nroFac) return;
    const mpPayIdVinculado = String(
      info?.mpPaymentId || facturaAAnular?._mpPaymentId || ''
    ).trim();
    if (info.tipo === 'EMITIDA') {
      const nuevoMapa = registrarAnulacionEmitidaLocal(cuitCli, info);
      setAnulacionesMapa(nuevoMapa);
      onMarcarMovimientosAnuladosNc?.({
        numeroComprobante: nroFac,
        cae: info.caeFactura || '',
        ncNumero: info.ncNumero || '',
        ncCae: info.ncCae || ''
      });
      // Marcar presupuesto vinculado como Anulada (NC C) si existe
      leerPresupuestosCliente(cuitCli).forEach((pres) => {
        if (String(pres?.facturaVinculada?.numeroComprobante || '').trim() === nroFac) {
          actualizarPresupuestoCliente(cuitCli, pres.id, {
            anuladaNc: true,
            ncNumero: info.ncNumero || '',
            anulacionPedida: false
          });
        }
      });
    } else if (info.tipo === 'PEDIDA') {
      const nuevoMapa = registrarAnulacionPedidaLocal(cuitCli, info);
      setAnulacionesMapa(nuevoMapa);
      onMarcarMovimientosAnulacionPedida?.({
        numeroComprobante: nroFac,
        cae: info.caeFactura || '',
        requestId: info.requestId || ''
      });
      leerPresupuestosCliente(cuitCli).forEach((pres) => {
        if (String(pres?.facturaVinculada?.numeroComprobante || '').trim() === nroFac) {
          actualizarPresupuestoCliente(cuitCli, pres.id, {
            anulacionPedida: true
          });
        }
      });
    }

    const mpIdsVinculados = Array.from(
      new Set(
        [
          ...(Array.isArray(facturaAAnular?._mpPaymentIds) ? facturaAAnular._mpPaymentIds : []),
          ...(Array.isArray(info?.mpPaymentIds) ? info.mpPaymentIds : []),
          mpPayIdVinculado
        ]
          .map((x) => String(x || '').trim())
          .filter(Boolean)
      )
    );

    // Notificar a Mercado Pago tanto si vienen mpPaymentIds explícitos como por índice inverso (cbteNro/cae)
    // para garantizar rollback a PENDIENTE al anular con NC C desde cualquier pantalla (Historial, Facturar, Caja)
    if (cuitCli && (mpIdsVinculados.length > 0 || (info.tipo === 'EMITIDA' && nroFac))) {
      const ncNroFmt = String(info.ncNumero || '').trim();
      const pvNc = Number((ncNroFmt.match(/^(\d{1,5})-/) || [])[1]) || Number(facturaAAnular?.puntoVenta) || 1;
      const debeReabrirPorNc = info.tipo === 'EMITIDA';
      updateMpPaymentState({
        cuit: cuitCli,
        pin: sesionPin,
        paymentId: mpIdsVinculados[0] || '',
        paymentIds: mpIdsVinculados,
        facturaAsociada: nroFac,
        caeFactura: info.caeFactura || facturaAAnular?.cae || '',
        action: 'REGISTER_CREDIT_NOTE',
        reopenOnCreditNote: debeReabrirPorNc,
        creditNote: {
          cbteTipo: 13,
          tipoComprobante: 'Nota de Crédito C',
          ptoVta: pvNc,
          cbteNro: ncNroFmt,
          cae: info.ncCae || '',
          caeVto: info.ncVtoCae || '',
          fecha: toArDateIso(new Date()),
          importe: Number(facturaAAnular?.importe) || 0,
          motivo: info.motivo || '',
          requestId: info.requestId || '',
          estado: info.tipo === 'EMITIDA' ? 'EMITIDA' : 'PEDIDA',
          facturaAsociada: nroFac
        },
        isDemo
      })
        .then((resMp) => {
          if (resMp && resMp.ok === false) {
            if (mpIdsVinculados.length > 0) {
              onToast?.(resMp.error || 'No se pudo vincular la Nota de Crédito al cobro de Mercado Pago.', 'error');
            }
          } else if (debeReabrirPorNc && Number(resMp?.count || 0) > 0) {
            const cant = Number(resMp.count);
            onToast?.(
              cant === 1
                ? 'Nota de Crédito emitida: el cobro de Mercado Pago volvió a Pendientes.'
                : `Nota de Crédito emitida: los ${cant} cobros de Mercado Pago volvieron a Pendientes.`,
              'success'
            );
          }
        })
        .catch(() => {
          if (mpIdsVinculados.length > 0) {
            onToast?.('No se pudo vincular la Nota de Crédito al cobro de Mercado Pago.', 'error');
          }
        })
        .finally(() => {
          setMpRefreshNonce((n) => n + 1);
        });
    }

    onRefrescar?.();
  };

  const handleDestrabarAnulacion = (numeroFactura = '', cae = '') => {
    const cuitCli = cliente?.CUIT || '';
    const nuevoMapa = liberarAnulacionPedidaLocal(cuitCli, numeroFactura);
    setAnulacionesMapa(nuevoMapa);
    onLiberarMovimientosAnulacionPedida?.({ numeroComprobante: numeroFactura, cae });
    leerPresupuestosCliente(cuitCli).forEach((pres) => {
      if (String(pres?.facturaVinculada?.numeroComprobante || '').trim() === String(numeroFactura || '').trim()) {
        actualizarPresupuestoCliente(cuitCli, pres.id, { anulacionPedida: false });
      }
    });
    onToast?.('Listo: se destrabó el pedido de anulación.', 'info');
  };

  const handleAnularDesdeMovimiento = (mov) => {
    if (!mov) return;
    const nroMov = String(mov.numeroComprobante || mov.numeroFactura || '').trim();
    const matchVenta = (Array.isArray(ventas) ? ventas : []).find(
      (v) =>
        (mov.cae && String(v.cae || '').trim() === String(mov.cae).trim()) ||
        (nroMov && String(v.numeroComprobante || '').trim() === nroMov)
    );
    if (matchVenta) {
      setFacturaAAnular(matchVenta);
      return;
    }
    if (nroMov) {
      setFacturaAAnular({
        tipoComprobante: 'Factura C',
        cbteTipo: 11,
        numeroComprobante: nroMov,
        puntoVenta: mov.puntoVentaArca || unidadActiva?.puntoVentaArca || 1,
        fecha: mov.fecha,
        receptorNombre: mov.clienteNombre || 'Consumidor Final',
        receptorDocumento: mov.receptorDocumento || '',
        importe: mov.importe,
        cae: mov.cae || '',
        estado: 'Emitida'
      });
    }
  };

  // Navegación directa desde alertas accionables de Inicio
  useEffect(() => {
    if (!subTabExterna) return;
    if (subTabExterna === 'fiados' || subTabExterna === 'caja') {
      const targetSubTab = subTabExterna === 'fiados' ? 'pendientes' : 'caja';
      if (permiteCuadernoCaja) {
        setVista('caja');
        setCajaSubTab(targetSubTab);
      } else {
        const unidadComercio = (Array.isArray(unidades) ? unidades : []).find(
          (u) => u?.tipo === 'COMERCIO'
        );
        if (unidadComercio && onSeleccionarUnidad) {
          onSeleccionarUnidad(unidadComercio);
          setVista('caja');
          setCajaSubTab(targetSubTab);
        } else {
          setVista('factura');
        }
      }
    } else {
      setVista(subTabExterna);
    }
  }, [subTabExterna, subTabNonce, permiteCuadernoCaja, esComercio, unidades, onSeleccionarUnidad]);

  // Caja Rápida disponible siempre que el plan habilite habilitaCuadernoCaja (Comercio o Servicios)
  const vistaEfectiva =
    vista === 'caja' && !permiteCuadernoCaja ? 'factura' : vista;

  const handleFacturarMovimientoIndividual = (mov) => {
    if (!mov) return;
    const mpPayId = obtenerMpPaymentIdDeMovimiento(cliente?.CUIT, mov, { isDemo });
    const movRealId = String(mov.coreCajaId || mov.coreId || mov.id || '').trim();
    const movIds = movRealId ? [movRealId] : [];
    setPrefillVenta({
      importe: mov.importe,
      descripcion: mov.detalle || 'Venta de mostrador',
      condicionVenta: mov.condicionVentaSugerida || mapearMedioCobroACondicionVenta(mov.medioCobro),
      medioCobro: mov.medioCobro || 'Contado',
      receptorNombre: mov.clienteNombre || '',
      receptorDocumento: mov.receptorDocumento || '',
      receptorDomicilio: mov.receptorDomicilio || '',
      condicionIvaReceptorId: mov.condicionIvaReceptorId || null,
      condicionIvaDescripcion: mov.condicionIvaDescripcion || '',
      presupuestoOrigenId: mov.presupuestoOrigenId || '',
      presupuestoOrigenNumero: mov.presupuestoOrigenNumero || '',
      ...(mpPayId ? { mpPaymentId: mpPayId, mpPaymentIds: [mpPayId] } : {}),
      items: [
        {
          descripcion: mov.detalle || 'Venta de mostrador',
          cantidad: 1,
          precioUnitario: Number(mov.importe) || 0
        }
      ],
      movimientosIds: movIds,
      movimientosCajaOrigenIds: movIds,
      cajaMovimientoIds: movIds
    });
    setVista('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFacturarCobroMp = (cobro) => {
    if (!cobro) return;
    const prefill = construirPrefillFacturaDesdeCobroMp(cobro);
    setPrefillVenta({ ...prefill, _prefillNonce: Date.now() });
    setVista('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePasarCobroMpACaja = async (cobro) => {
    if (!cobro?.id) return;
    if (yaExisteCobroMpEnMovimientos(movimientosCuaderno, cobro.id, { cuit: cliente?.CUIT, isDemo })) {
      onToast?.('Este cobro de Mercado Pago ya está anotado en Caja Rápida.', 'info');
      return;
    }
    const payload = construirMovimientoCuadernoDesdeCobroMp(cobro, unidadActiva);
    const nuevo = await onAgregarMovimientoCuaderno?.(payload);
    if (nuevo?.id) {
      vincularMovimientoCuadernoAMp(cliente?.CUIT, nuevo.id, cobro.id, { isDemo });
    }
  };

  const handleIrANuevaFactura = () => {
    setPrefillVenta(null);
    setClientePreseleccionado(null);
    setVista('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAprobarPresupuestoComoVenta = async (pres, opciones = {}) => {
    if (!pres) return null;
    const payloadVenta = construirVentaDesdePresupuesto(pres, {
      unidadActiva,
      medioCobro: opciones.medioCobro || 'Transferencia / QR',
      esSena: Boolean(opciones.esSena),
      importeSena: opciones.importe
    });
    const nuevaVenta = await onAgregarMovimientoCuaderno?.(payloadVenta);
    if (nuevaVenta?.id) {
      actualizarPresupuestoCliente(cliente?.CUIT, pres.id, {
        estado: ESTADOS_PRESUPUESTO.APROBADO,
        ventaVinculadaId: nuevaVenta.id
      });
    }
    return nuevaVenta;
  };

  const handleLiberarPresupuestoFacturaPedida = (pres) => {
    if (!pres) return;
    if (pres.ventaVinculadaId) {
      onLiberarMovimientoFacturaPedida?.(pres.ventaVinculadaId);
    }
  };

  const handleFacturarAgrupados = (movs = [], meta = null) => {
    if (!Array.isArray(movs) || movs.length === 0) return;
    const total = Math.round(
      movs.reduce((acc, m) => acc + (Number(m.importe) || 0), 0) * 100
    ) / 100;
    const tieneDigital = movs.some((m) =>
      /transferencia|qr|tarjeta|mp|mercado/i.test(String(m.medioCobro || ''))
    );
    const ids =
      Array.isArray(meta?.movimientosCajaOrigenIds) && meta.movimientosCajaOrigenIds.length > 0
        ? meta.movimientosCajaOrigenIds
        : movs.map((m) => String(m.coreCajaId || m.coreId || m.id || '').trim()).filter(Boolean);
    const mpIds = Array.from(
      new Set(
        movs
          .map((m) => obtenerMpPaymentIdDeMovimiento(cliente?.CUIT, m, { isDemo }))
          .filter(Boolean)
      )
    );

    setPrefillVenta({
      importe: total,
      descripcion: meta?.descripcion || 'Ventas varias - Caja diaria',
      condicionVenta:
        meta?.condicionVenta || (tieneDigital ? 'Transferencia / Mercado Pago' : 'Contado'),
      medioCobro:
        meta?.medioCobro || (tieneDigital ? 'Mixto (Efectivo / Digital)' : 'Efectivo'),
      ...(mpIds.length > 0 ? { mpPaymentId: mpIds[0], mpPaymentIds: mpIds } : {}),
      items:
        Array.isArray(meta?.items) && meta.items.length > 0
          ? meta.items
          : movs.map((m) => ({
              descripcion: m.detalle || `Venta ${m.medioCobro || 'Caja'}`,
              cantidad: 1,
              precioUnitario: Number(m.importe) || 0
            })),
      movimientosIds: ids,
      movimientosCajaOrigenIds: ids,
      cajaMovimientoIds: ids
    });
    setVista('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const botonesVista = [
    ...(permiteCuadernoCaja || esComercio
      ? [{ id: 'caja', label: 'Caja Rápida', Icon: BookOpen }]
      : []),
    { id: 'factura', label: 'Factura C', Icon: Receipt },
    { id: 'presupuesto', label: 'Presupuestos', Icon: FileSpreadsheet },
    { id: 'clientes', label: 'Clientes', Icon: Users },
    { id: 'pendientes', label: 'Cobros', Icon: Wallet },
    { id: 'historial', label: 'Historial', Icon: Clock }
  ];

  return (
    <div className="space-y-4">
      <SelectorUnidadesBar
        unidades={unidades}
        unidadActivaId={unidadActiva?.id || ''}
        onSeleccionarUnidad={onSeleccionarUnidad}
      />

      {/* Cabecera compacta + control segmentado táctil */}
      <div className="bg-white dark:bg-night-card rounded-2xl border border-slate-200/80 dark:border-white/10 shadow-sm p-3 space-y-2.5 transition-colors">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-black text-petroleo dark:text-hueso leading-tight truncate">
              Facturación y Ventas
            </h2>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              Emití Factura C, gestioná tu caja y compartí comprobantes
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleTema && (
              <button
                type="button"
                onClick={onToggleTema}
                title={tema === 'dark' ? 'Cambiar a Modo Día' : 'Cambiar a Modo Noche'}
                aria-label={tema === 'dark' ? 'Cambiar a Modo Día' : 'Cambiar a Modo Noche'}
                className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-night-elevated text-petroleo dark:text-hueso flex items-center justify-center transition"
              >
                {tema === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!permiteDisenoFactura) {
                  onAbrirUpgradePlan?.({
                    motivo: `El diseño de comprobantes con tu logo y colores está ${minPlanDiseno.label.toLowerCase()}.`,
                    recursoBloqueado: 'Diseño de comprobantes con tu marca'
                  });
                  return;
                }
                setModalDisenoGlobal(true);
              }}
              title={
                permiteDisenoFactura
                  ? 'Personalizar diseño de mis comprobantes'
                  : `Diseño de comprobantes (${minPlanDiseno.label})`
              }
              className="min-h-[40px] px-3 py-2 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 border border-hueso-border dark:border-white/15 bg-hueso/80 dark:bg-night-elevated hover:bg-hueso dark:hover:bg-white/10 text-petroleo dark:text-hueso transition"
            >
              {permiteDisenoFactura ? (
                <Palette className="w-3.5 h-3.5 text-ladrillo shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              )}
              <span className="hidden sm:inline">Personalizar diseño</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1 rounded-2xl bg-slate-100 dark:bg-night-bg/80 border border-slate-200/70 dark:border-white/5">
          {botonesVista.map(({ id, label, Icon }) => {
            const activa = vistaEfectiva === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'caja' && !permiteCuadernoCaja) {
                    onAbrirUpgradePlan?.({
                      motivo: `El Cuaderno de Caja Rápida está ${minPlanCaja.label.toLowerCase()}.`,
                      recursoBloqueado: 'Cuaderno de Caja Rápida'
                    });
                    return;
                  }
                  if (id === 'presupuesto' && !permitePresupuestos) {
                    onAbrirUpgradePlan?.({
                      motivo: `Los presupuestos personalizados con tu marca y logo están ${minPlanPresupuestos.label.toLowerCase()}.`,
                      recursoBloqueado: 'Presupuestos con marca'
                    });
                    return;
                  }
                  setVista(id);
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 transition active:scale-[0.98] ${
                  activa
                    ? 'bg-petroleo dark:bg-[#176b80] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-petroleo dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <BorradoresColaFacturasPanel
        drafts={draftsFacturas}
        queueItems={colaArcaItems}
        procesandoId={procesandoBorradorColaId}
        onEditarBorrador={handleEditarBorrador}
        onEliminarBorrador={(d) => handleEliminarBorrador({ id: d.id })}
        onReintentarCola={handleReintentarCola}
        onCancelarCola={handleCancelarCola}
        onEditarColaRevision={handleEditarColaRevision}
      />

      {permiteCuadernoCaja && vistaEfectiva === 'caja' && (
        <ErrorBoundary
          compacto
          nombreModulo="Caja Rápida"
          resetKey={`${cliente?.CUIT || 'cli'}-caja-${unidadActiva?.id || 'default'}`}
          onReset={() => setVista('caja')}
          onVolverInicio={() => setVista('factura')}
        >
          <CajaRapidaPanel
            key={`caja-${unidadActiva?.id || 'default'}-${cajaSubTab}-${subTabNonce}`}
            cliente={cliente}
            planInfo={planInfo}
            unidadActiva={unidadActiva}
            movimientos={movimientosCuaderno}
            ventas={ventas}
            permiteDisenoFactura={permiteDisenoFactura}
            subTabInicial={cajaSubTab}
            esModoAutomatico={modalidadFacturacion.esAutomatico}
            sesionPin={sesionPin}
            mpRefreshNonce={mpRefreshNonce}
            queuedMpPaymentIds={queuedMpPaymentIds}
            onFacturarCobroMp={handleFacturarCobroMp}
            onFacturarCobrosMpAgrupados={handleFacturarCobrosMpAgrupados}
            onPasarCobroMpACaja={handlePasarCobroMpACaja}
            onDuplicarFactura={handleDuplicarFactura}
            onAnularFacturaMp={(factura, cobro) =>
              setFacturaAAnular({ ...factura, _mpPaymentId: cobro?.id || factura?._mpPaymentId || '' })
            }
            onAgregarMovimiento={onAgregarMovimientoCuaderno}
            onAgregarAjusteEfectivo={onAgregarAjusteEfectivoCuaderno}
            onEditarMovimiento={onEditarMovimientoCuaderno}
            onEliminarMovimiento={onEliminarMovimientoCuaderno}
            onCobrarFiado={onCobrarFiadoCuaderno}
            onFacturarMovimiento={handleFacturarMovimientoIndividual}
            onFacturarAgrupados={handleFacturarAgrupados}
            onLiberarFacturaPedida={onLiberarMovimientoFacturaPedida}
            onAnularFacturaMovimiento={handleAnularDesdeMovimiento}
            onIrANuevaFactura={handleIrANuevaFactura}
            onCerrarCajaDiaria={onCerrarCajaDiaria}
            onReabrirCajaDiaria={onReabrirCajaDiaria}
            isDemo={isDemo}
            onNotificarAlertaEstudio={onNotificarAlertaEstudio}
            onAbrirUpgradePlan={onAbrirUpgradePlan}
            onToast={onToast}
          />
        </ErrorBoundary>
      )}

      {(vistaEfectiva === 'factura' || vistaEfectiva === 'presupuesto') && (
        <ErrorBoundary
          compacto
          nombreModulo={vistaEfectiva === 'presupuesto' ? 'Presupuestos' : 'Factura C'}
          resetKey={`${cliente?.CUIT || 'cli'}-${vistaEfectiva}`}
          onReset={() => setVista(vistaEfectiva)}
          onVolverInicio={() => setVista(defaultVistaPorUnidad(unidadActiva))}
        >
          <FacturarTab
            key={`${cliente?.CUIT || 'cli'}-${unidadActiva?.id || 'u'}-${vistaEfectiva}`}
            cliente={cliente}
            planInfo={planInfo}
            ventas={ventas}
            sesionPin={sesionPin}
            unidadActiva={unidadActiva}
            modoSeccionInicial={vistaEfectiva === 'presupuesto' ? 'presupuesto' : 'factura'}
            ocultarSelectorModo
            prefillVenta={prefillVenta}
            onLimpiarPrefillVenta={() => setPrefillVenta(null)}
            onFacturaEmitida={(info) => {
              const idsMov = Array.isArray(info?.movimientosIds) ? info.movimientosIds : [];
              const esPedidoEstudio = Boolean(info?.esPendienteEstudio);

              if (idsMov.length > 0) {
                if (esPedidoEstudio) {
                  onMarcarMovimientosFacturaPedida?.(idsMov, {
                    solicitudRef: info?.solicitudRef || '',
                    presupuestoOrigenId: info?.presupuestoOrigenId || ''
                  });
                } else {
                  onMarcarMovimientosFacturados?.(idsMov, {
                    numeroComprobante: info.numeroComprobante,
                    cae: info.cae,
                    vtoCae: info.vtoCae
                  });
                }
              }

              if (info?.presupuestoOrigenId) {
                if (esPedidoEstudio) {
                  actualizarPresupuestoCliente(cliente?.CUIT, info.presupuestoOrigenId, {
                    estado: ESTADOS_PRESUPUESTO.FACTURA_PEDIDA,
                    solicitudVinculada: {
                      fila: info?.fila || null,
                      solicitudRef: info?.solicitudRef || '',
                      fecha: toArDateIso(new Date())
                    }
                  });
                } else {
                  actualizarPresupuestoCliente(cliente?.CUIT, info.presupuestoOrigenId, {
                    estado: ESTADOS_PRESUPUESTO.FACTURADO,
                    facturaVinculada: {
                      numeroComprobante: info.numeroComprobante || '',
                      cae: info.cae || '',
                      fecha: toArDateIso(new Date())
                    }
                  });
                }
              }

              const mpIds = Array.isArray(info?.mpPaymentIds) && info.mpPaymentIds.length > 0
                ? info.mpPaymentIds
                : info?.mpPaymentId
                  ? [info.mpPaymentId]
                  : [];
              if (mpIds.length > 0 && cliente?.CUIT) {
                const invoiceMeta = {
                  cbteTipo: Number(info?.cbteTipo) || 11,
                  tipoComprobante: info?.tipoComprobante || 'Factura C',
                  ptoVta: Number(info?.puntoVenta) || undefined,
                  cbteNro: info?.numeroComprobante || '',
                  cae: info?.cae || '',
                  caeVto: info?.vtoCaeIso || info?.vtoCae || '',
                  fecha: info?.fecha || toArDateIso(new Date()),
                  importe: Number(info?.importe) || 0,
                  receptorNombre: info?.receptorNombre || 'Consumidor Final',
                  receptorDocumento: info?.receptorDocumento || '',
                  receptorDomicilio: info?.receptorDomicilio || '',
                  docTipo: info?.docTipo,
                  docNro: info?.docNro,
                  condicionIvaReceptorId: info?.condicionIvaReceptorId,
                  condicionIvaDescripcion: info?.condicionIvaDescripcion || '',
                  concepto: info?.concepto || 'Servicios',
                  conceptoCodigo: info?.conceptoCodigo,
                  condicionVenta: info?.condicionVenta || 'Transferencia / Mercado Pago',
                  descripcion: info?.descripcion || '',
                  unidadId: info?.unidadId || '',
                  unidadExplotacion: info?.unidadExplotacion || '',
                  tipoUnidad: info?.tipoUnidad || '',
                  ventaId: info?.ventaId || '',
                  requestId: info?.solicitudRef || '',
                  esPendienteEstudio: esPedidoEstudio,
                  mpPaymentIds: mpIds
                };
                updateMpPaymentState({
                  cuit: cliente.CUIT,
                  pin: sesionPin,
                  paymentId: mpIds[0],
                  paymentIds: mpIds,
                  state: 'FACTURADO',
                  cae: info?.cae || '',
                  cbteNro: info?.numeroComprobante || '',
                  requestId: info?.solicitudRef || '',
                  invoice: invoiceMeta,
                  isDemo
                })
                  .then((resMp) => {
                    if (resMp && resMp.ok === false) {
                      onToast?.(
                        resMp.error || 'No se pudo actualizar los cobros de Mercado Pago a Facturado.',
                        'error'
                      );
                    }
                  })
                  .catch(() => {
                    onToast?.(
                      'No se pudo actualizar los cobros de Mercado Pago a Facturado.',
                      'error'
                    );
                  })
                  .finally(() => {
                    setMpRefreshNonce((n) => n + 1);
                  });
              }
            }}
            onAprobarPresupuestoComoVenta={handleAprobarPresupuestoComoVenta}
            onLiberarPresupuestoFacturaPedida={handleLiberarPresupuestoFacturaPedida}
            onIrANuevaFactura={handleIrANuevaFactura}
            onNotificarAlertaEstudio={onNotificarAlertaEstudio}
            clientePreseleccionado={clientePreseleccionado}
            onLimpiarClientePreseleccionado={() => setClientePreseleccionado(null)}
            onIrAHistorial={() => setVista('historial')}
            onIrACobros={() => setVista('pendientes')}
            onSolicitarFactura={onSolicitarFactura}
            onGuardarPdfEstilizado={onGuardarPdfEstilizado}
            onAbrirUpgradePlan={onAbrirUpgradePlan}
            onAbrirDiseno={() => setModalDisenoGlobal(true)}
            onDuplicarFactura={handleDuplicarFactura}
            onAnularFactura={(v) => setFacturaAAnular(v)}
            onGuardarBorrador={handleGuardarBorrador}
            onEliminarBorrador={handleEliminarBorrador}
            onEncolarFacturaArca={handleEncolarFacturaArca}
            anulacionesMapa={anulacionesMapa}
            permiteDisenoFactura={permiteDisenoFactura}
            minPlanDiseno={minPlanDiseno}
            disenoVersion={disenoVersion}
            onToast={onToast}
          />
        </ErrorBoundary>
      )}

      {vistaEfectiva === 'clientes' && (
        <ErrorBoundary
          compacto
          nombreModulo="Clientes"
          resetKey={`${cliente?.CUIT || 'cli'}-clientes`}
          onReset={() => setVista('clientes')}
          onVolverInicio={handleIrANuevaFactura}
        >
          <ClientesTab
            key={cliente?.CUIT || 'clientes'}
            cliente={cliente}
            planInfo={planInfo}
            sesionPin={sesionPin}
            onFacturarCliente={(contacto) => {
              setClientePreseleccionado(contacto);
              setVista('factura');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAbrirUpgradePlan={onAbrirUpgradePlan}
            onToast={onToast}
          />
        </ErrorBoundary>
      )}

      {vistaEfectiva === 'pendientes' && (
        <ErrorBoundary
          compacto
          nombreModulo="Cobros"
          resetKey={`${cliente?.CUIT || 'cli'}-pendientes`}
          onReset={() => setVista('pendientes')}
          onVolverInicio={handleIrANuevaFactura}
        >
          <PendientesTab
            key={cliente?.CUIT || 'pendientes'}
            cliente={cliente}
            planInfo={planInfo}
            sesionPin={sesionPin}
            onPendientesActualizados={onPendientesActualizados}
            onAbrirUpgradePlan={onAbrirUpgradePlan}
            onToast={onToast}
          />
        </ErrorBoundary>
      )}

      {vistaEfectiva === 'historial' && (
        <ErrorBoundary
          compacto
          nombreModulo="Historial"
          resetKey={`${cliente?.CUIT || 'cli'}-historial`}
          onReset={() => setVista('historial')}
          onVolverInicio={handleIrANuevaFactura}
        >
          <HistorialTab
            key={cliente?.CUIT || 'hist-ventas'}
            cliente={cliente}
            ventas={ventas}
            comprasGastos={comprasGastos}
            solicitudesDocumentos={solicitudesDocumentos}
            solapaInicial="ventas"
            soloSolapa="ventas"
            actualizando={actualizando}
            onRefrescar={onRefrescar}
            anulacionesMapa={anulacionesMapa}
            permiteDisenoFactura={permiteDisenoFactura}
            onDuplicarFactura={handleDuplicarFactura}
            onAnularFactura={(v) => setFacturaAAnular(v)}
            onDestrabarAnulacion={handleDestrabarAnulacion}
            onAbrirImportarHistorialArca={onAbrirImportarHistorialArca}
            onToast={onToast}
          />
        </ErrorBoundary>
      )}

      {modalDisenoGlobal && (
        <ErrorBoundary
          compacto
          nombreModulo="Personalizar diseño"
          resetKey={`diseno-${cliente?.CUIT || 'cli'}`}
          onReset={() => setModalDisenoGlobal(false)}
          onVolverInicio={() => setModalDisenoGlobal(false)}
        >
          <MarcaDisenoModal
            key={`${cliente?.CUIT || 'cli'}-global-${modalDisenoGlobal}`}
            abierto={modalDisenoGlobal}
            cliente={cliente}
            disenoInicial={leerDisenoCliente(cliente?.CUIT, cliente)}
            permiteDisenoFactura={permiteDisenoFactura}
            minPlanDiseno={minPlanDiseno}
            onAbrirUpgradePlan={onAbrirUpgradePlan}
            onGuardar={(nuevoDiseno) => {
              guardarDisenoCliente(cliente?.CUIT, nuevoDiseno);
              setDisenoVersion((v) => v + 1);
              onToast?.('Diseño de comprobantes guardado.', 'success');
            }}
            onCerrar={() => setModalDisenoGlobal(false)}
          />
        </ErrorBoundary>
      )}

      {facturaAAnular && (
        <ErrorBoundary
          compacto
          nombreModulo="Anular factura"
          resetKey={`anular-${facturaAAnular?.numeroComprobante || 'fac'}`}
          onReset={() => setFacturaAAnular(null)}
          onVolverInicio={() => setFacturaAAnular(null)}
        >
          <AnularFacturaModal
            key={`${facturaAAnular?.id || facturaAAnular?.numeroComprobante || 'nc'}`}
            abierto={Boolean(facturaAAnular)}
            factura={facturaAAnular}
            cliente={cliente}
            sesionPin={sesionPin}
            unidadActiva={unidadActiva}
            esModoAutomatico={modalidadFacturacion.esAutomatico}
            isDemo={isDemo}
            permiteDisenoFactura={permiteDisenoFactura}
            onSolicitarFactura={onSolicitarFactura}
            onAnulacionCompletada={handleAnulacionCompletada}
            onToast={onToast}
            onCerrar={() => setFacturaAAnular(null)}
          />
        </ErrorBoundary>
      )}
    </div>
  );
}
