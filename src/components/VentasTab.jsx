import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  FileSpreadsheet,
  Receipt,
  Users,
  Wallet
} from 'lucide-react';
import { mapearMedioCobroACondicionVenta } from '../utils/cuadernoVentas.js';
import {
  findMinPlanForFeature,
  isFeatureEnabled,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';
import CajaRapidaPanel from './CajaRapidaPanel.jsx';
import ClientesTab from './ClientesTab.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import FacturarTab from './FacturarTab.jsx';
import HistorialTab from './HistorialTab.jsx';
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
  onCerrarCajaDiaria,
  onNotificarAlertaEstudio,
  onSolicitarFactura,
  onGuardarPdfEstilizado,
  onPendientesActualizados,
  onRefrescar,
  actualizando = false,
  onAbrirUpgradePlan,
  onToast
}) {
  const defaultVistaPorUnidad = (unidad) =>
    unidad?.tipo === 'COMERCIO' ? 'caja' : 'factura';

  const [vista, setVista] = useState(() => defaultVistaPorUnidad(unidadActiva));
  const [cajaSubTab, setCajaSubTab] = useState('caja');
  const [prefillVenta, setPrefillVenta] = useState(null);
  const [clientePreseleccionado, setClientePreseleccionado] = useState(null);

  const esComercio = unidadActiva?.tipo === 'COMERCIO';
  const planCfg = resolvePlanConfig({ ...(planInfo || {}), planInfo, cliente });
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo });
  const permiteCuadernoCaja = isFeatureEnabled(planCfg, 'habilitaCuadernoCaja');
  const permitePresupuestos = isFeatureEnabled(planCfg, 'habilitaPresupuestosPdf');
  const minPlanCaja = findMinPlanForFeature(planesComparativa, 'habilitaCuadernoCaja');
  const minPlanPresupuestos = findMinPlanForFeature(planesComparativa, 'habilitaPresupuestosPdf');

  // Sincronizar vista predeterminada al cambiar unidad activa (COMERCIO -> Caja Rápida, SERVICIOS -> Factura C)
  useEffect(() => {
    setVista(defaultVistaPorUnidad(unidadActiva));
  }, [unidadActiva?.id, unidadActiva?.tipo]);

  // Navegación directa desde alertas accionables de Inicio
  useEffect(() => {
    if (!subTabExterna) return;
    if (subTabExterna === 'fiados' || subTabExterna === 'caja') {
      const targetSubTab = subTabExterna === 'fiados' ? 'pendientes' : 'caja';
      if (esComercio) {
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
  }, [subTabExterna, subTabNonce, esComercio, unidades, onSeleccionarUnidad]);

  // Seguridad de vista: Caja Rápida requiere unidad COMERCIO y módulo habilitado
  const vistaEfectiva =
    vista === 'caja' && (!esComercio || !permiteCuadernoCaja) ? 'factura' : vista;

  const handleFacturarMovimientoIndividual = (mov) => {
    if (!mov) return;
    setPrefillVenta({
      importe: mov.importe,
      descripcion: mov.detalle || 'Venta de mostrador',
      condicionVenta: mov.condicionVentaSugerida || mapearMedioCobroACondicionVenta(mov.medioCobro),
      medioCobro: mov.medioCobro || 'Contado',
      receptorNombre: mov.clienteNombre || '',
      items: [
        {
          descripcion: mov.detalle || 'Venta de mostrador',
          cantidad: 1,
          precioUnitario: Number(mov.importe) || 0
        }
      ],
      movimientosIds: [mov.id]
    });
    setVista('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
        : movs.map((m) => m.id);

    setPrefillVenta({
      importe: total,
      descripcion: meta?.descripcion || 'Ventas varias - Caja diaria',
      condicionVenta:
        meta?.condicionVenta || (tieneDigital ? 'Transferencia / Mercado Pago' : 'Contado'),
      medioCobro:
        meta?.medioCobro || (tieneDigital ? 'Mixto (Efectivo / Digital)' : 'Efectivo'),
      items:
        Array.isArray(meta?.items) && meta.items.length > 0
          ? meta.items
          : movs.map((m) => ({
              descripcion: m.detalle || `Venta ${m.medioCobro || 'Caja'}`,
              cantidad: 1,
              precioUnitario: Number(m.importe) || 0
            })),
      movimientosIds: ids,
      movimientosCajaOrigenIds: ids
    });
    setVista('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const botonesVista = [
    ...(esComercio ? [{ id: 'caja', label: 'Caja Rápida', Icon: BookOpen }] : []),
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

      {/* Sub-navegación limpia de Mis Ventas */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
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
              className={`px-3 py-2 rounded-2xl text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 border transition ${
                activa
                  ? 'bg-petroleo text-white border-petroleo shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-petroleo/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {esComercio && vistaEfectiva === 'caja' && (
        <CajaRapidaPanel
          key={`caja-${unidadActiva?.id || 'default'}-${cajaSubTab}-${subTabNonce}`}
          cliente={cliente}
          planInfo={planInfo}
          unidadActiva={unidadActiva}
          movimientos={movimientosCuaderno}
          subTabInicial={cajaSubTab}
          onAgregarMovimiento={onAgregarMovimientoCuaderno}
          onAgregarAjusteEfectivo={onAgregarAjusteEfectivoCuaderno}
          onEditarMovimiento={onEditarMovimientoCuaderno}
          onEliminarMovimiento={onEliminarMovimientoCuaderno}
          onCobrarFiado={onCobrarFiadoCuaderno}
          onFacturarMovimiento={handleFacturarMovimientoIndividual}
          onFacturarAgrupados={handleFacturarAgrupados}
          onCerrarCajaDiaria={onCerrarCajaDiaria}
          onNotificarAlertaEstudio={onNotificarAlertaEstudio}
          onAbrirUpgradePlan={onAbrirUpgradePlan}
          onToast={onToast}
        />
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
              if (Array.isArray(info?.movimientosIds) && info.movimientosIds.length > 0) {
                onMarcarMovimientosFacturados?.(info.movimientosIds, {
                  numeroComprobante: info.numeroComprobante,
                  cae: info.cae,
                  vtoCae: info.vtoCae
                });
              }
            }}
            onNotificarAlertaEstudio={onNotificarAlertaEstudio}
            clientePreseleccionado={clientePreseleccionado}
            onLimpiarClientePreseleccionado={() => setClientePreseleccionado(null)}
            onIrAHistorial={() => setVista('historial')}
            onSolicitarFactura={onSolicitarFactura}
            onGuardarPdfEstilizado={onGuardarPdfEstilizado}
            onAbrirUpgradePlan={onAbrirUpgradePlan}
            onToast={onToast}
          />
        </ErrorBoundary>
      )}

      {vistaEfectiva === 'clientes' && (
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
      )}

      {vistaEfectiva === 'pendientes' && (
        <PendientesTab
          key={cliente?.CUIT || 'pendientes'}
          cliente={cliente}
          planInfo={planInfo}
          sesionPin={sesionPin}
          onPendientesActualizados={onPendientesActualizados}
          onAbrirUpgradePlan={onAbrirUpgradePlan}
          onToast={onToast}
        />
      )}

      {vistaEfectiva === 'historial' && (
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
          onToast={onToast}
        />
      )}
    </div>
  );
}
