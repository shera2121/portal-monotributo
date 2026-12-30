import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  Palette,
  Plus,
  Share2,
  Trash2,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { consultarReceptorArca, leerAgendaCacheLocal } from '../services/api.js';
import { combinarAgendaClientes, leerContactosManuales } from '../utils/agendaClientes.js';
import { MEDIOS_COBRO_EFECTIVOS } from '../utils/cuadernoVentas.js';
import { compartirDocumento, descargarBlob } from '../utils/documentHelpers.js';
import {
  ESTADOS_PRESUPUESTO,
  MENSAJE_CUIT_INVALIDO,
  MENSAJE_PRESUPUESTO_EXTRA_FISCAL,
  calcularEstadoPresupuestoEfectivo,
  extraerLocalidadProvincia,
  formatearCondicionIvaCotidiana,
  puedeOperarPresupuesto,
  reconciliarPresupuestosConVentas,
  textoResumenPresupuestoWhatsApp
} from '../utils/flujoComercial.js';
import {
  formatARS,
  formatCUIT,
  formatFechaAR,
  formatearImporteInputAR,
  getHoyISO,
  parseImporteInputAR,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import {
  actualizarPresupuestoCliente,
  consumirSiguienteNumeroPresupuesto,
  eliminarPresupuestoCliente,
  guardarPresupuestoCliente,
  leerPresupuestosCliente,
  previsualizarSiguienteNumeroPresupuesto
} from '../utils/marcaDiseno.js';
import { generarComprobantePDF } from '../utils/pdfComprobante.js';
import { esCuitValidoModulo11 } from '../utils/rg5616.js';
import LoadingOverlay from './LoadingOverlay.jsx';

const VALIDEZ_RAPIDA_DIAS = [7, 15, 30];

const ESTILO_ESTADO_PRES = {
  [ESTADOS_PRESUPUESTO.ENVIADO]: 'bg-slate-100 text-slate-700 border-slate-200',
  [ESTADOS_PRESUPUESTO.APROBADO]: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  [ESTADOS_PRESUPUESTO.VENCIDO]: 'bg-amber-50 text-amber-900 border-amber-300',
  [ESTADOS_PRESUPUESTO.RECHAZADO]: 'bg-rose-50 text-rose-800 border-rose-200',
  [ESTADOS_PRESUPUESTO.FACTURA_PEDIDA]: 'bg-amber-100 text-amber-950 border-amber-300',
  [ESTADOS_PRESUPUESTO.FACTURADO]: 'bg-emerald-100 text-emerald-900 border-emerald-300'
};

function crearItemVacio() {
  return {
    id: `it-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    descripcion: '',
    cantidad: '1',
    precioUnitario: ''
  };
}

export default function PresupuestosPanel({
  cliente,
  sesionPin = '',
  diseno,
  ventas = [],
  anulacionesMapa = {},
  esModoAutomatico = false,
  onAbrirDiseno,
  onConvertirAFactura,
  onAprobarYAnotarVenta,
  onLiberarFacturaPedida,
  onIrANuevaFactura,
  onToast
}) {
  const cuitCliente = cliente?.CUIT || '';

  const [presupuestos, setPresupuestos] = useState(() => leerPresupuestosCliente(cuitCliente));
  const [proximoNumero, setProximoNumero] = useState(() =>
    previsualizarSiguienteNumeroPresupuesto(cuitCliente)
  );

  // Campos del nuevo presupuesto
  const [fecha, setFecha] = useState(getHoyISO());
  const [validezDias, setValidezDias] = useState('15');
  const [receptorNombre, setReceptorNombre] = useState('');
  const [receptorDocumento, setReceptorDocumento] = useState('');
  const [receptorDomicilio, setReceptorDomicilio] = useState('');
  const [receptorCondIvaId, setReceptorCondIvaId] = useState(null);
  const [receptorCondIvaDesc, setReceptorCondIvaDesc] = useState('');
  const [consultandoCuitPres, setConsultandoCuitPres] = useState(false);
  const [avisoPadronPres, setAvisoPadronPres] = useState(null); // { tipo: 'ok' | 'warn' | 'err', texto }
  const ultimoCuitPresRef = useRef('');
  const [mostrarFechaValidez, setMostrarFechaValidez] = useState(false);
  const [mostrarCuitDomicilio, setMostrarCuitDomicilio] = useState(false);
  const [clienteAgendaSel, setClienteAgendaSel] = useState('');
  const [items, setItems] = useState(() => [crearItemVacio()]);
  const [observaciones, setObservaciones] = useState(
    'Forma de pago: transferencia bancaria o efectivo. Precios expresados en Pesos Argentinos.'
  );
  const [errorForm, setErrorForm] = useState('');
  const [generando, setGenerando] = useState(false);
  const [overlayMsg, setOverlayMsg] = useState('');
  const [ultimoGenerado, setUltimoGenerado] = useState(null); // { presupuesto, blob, filename }

  // Mini-modal para "Aprobar y anotar venta / seña"
  const [presAAprobar, setPresAAprobar] = useState(null);
  const [esSenaAprobar, setEsSenaAprobar] = useState(false);
  const [montoSenaStr, setMontoSenaStr] = useState('');
  const [medioCobroAprobar, setMedioCobroAprobar] = useState('Transferencia / QR');

  // Reconciliación automática: si el estudio ya emitió una factura pedida desde presupuesto, pasa a "Facturado"
  useEffect(() => {
    const { actualizados, cambios } = reconciliarPresupuestosConVentas(presupuestos, ventas);
    if (cambios.length > 0) {
      cambios.forEach((c) => {
        actualizarPresupuestoCliente(
          cuitCliente,
          c.id,
          c.destrabado
            ? { estado: c.estado, solicitudVinculada: null }
            : { estado: ESTADOS_PRESUPUESTO.FACTURADO, facturaVinculada: c.facturaVinculada }
        );
      });
      setPresupuestos(actualizados);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ventas, cuitCliente]);

  // Refrescar lista si cambia el cliente
  useEffect(() => {
    setPresupuestos(leerPresupuestosCliente(cuitCliente));
    setProximoNumero(previsualizarSiguienteNumeroPresupuesto(cuitCliente));
  }, [cuitCliente]);

  // Autocompletado de CUIT en vivo (opcional) con validación Módulo 11 y fallback manual
  useEffect(() => {
    if (!mostrarCuitDomicilio) return undefined;
    const digitos = String(receptorDocumento || '').replace(/\D/g, '');
    if (digitos.length !== 11) {
      ultimoCuitPresRef.current = '';
      setConsultandoCuitPres(false);
      setAvisoPadronPres(null);
      return undefined;
    }
    if (!esCuitValidoModulo11(digitos)) {
      ultimoCuitPresRef.current = '';
      setConsultandoCuitPres(false);
      setAvisoPadronPres({ tipo: 'err', texto: MENSAJE_CUIT_INVALIDO });
      return undefined;
    }
    if (ultimoCuitPresRef.current === digitos) return undefined;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      ultimoCuitPresRef.current = digitos;
      setConsultandoCuitPres(true);
      setAvisoPadronPres(null);
      const res = await consultarReceptorArca(digitos, {
        signal: controller.signal,
        cuit: cliente?.CUIT || '',
        pin: sesionPin || ''
      });
      if (res?.aborted) return;
      setConsultandoCuitPres(false);
      if (res?.ok && res.razonSocial) {
        setReceptorNombre(res.razonSocial);
        if (res.domicilio) setReceptorDomicilio(res.domicilio);
        setReceptorCondIvaId(res.condicionIvaReceptorId || null);
        const condLegible = res.condicionIvaReceptorId
          ? formatearCondicionIvaCotidiana(res.condicionIvaReceptorId, res.condicionIvaDescripcion)
          : '';
        setReceptorCondIvaDesc(condLegible);
        const loc = extraerLocalidadProvincia(res.domicilio, res);
        setAvisoPadronPres({
          tipo: 'ok',
          texto: `${res.razonSocial}${condLegible ? ` · ${condLegible}` : ''}${loc ? ` (${loc})` : ''}`
        });
      } else {
        setAvisoPadronPres({
          tipo: 'warn',
          texto: 'No pudimos traer los datos de ARCA. Podés escribir el nombre a mano y seguir.'
        });
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mostrarCuitDomicilio, receptorDocumento]);

  const clientesAgenda = useMemo(
    () =>
      combinarAgendaClientes(
        leerAgendaCacheLocal(cuitCliente).clientesFrecuentes,
        leerContactosManuales(cuitCliente)
      ),
    [cuitCliente]
  );

  const itemsCalculados = useMemo(
    () =>
      items.map((it) => {
        const cant = Math.max(0, parseMontoSeguro(it.cantidad, 0));
        const pu = Math.max(0, parseImporteInputAR(it.precioUnitario));
        return {
          ...it,
          cantidadNum: cant,
          precioUnitarioNum: pu,
          subtotal: Math.round(cant * pu * 100) / 100
        };
      }),
    [items]
  );

  const totalGeneral = useMemo(
    () => itemsCalculados.reduce((acc, it) => acc + it.subtotal, 0),
    [itemsCalculados]
  );

  const actualizarItem = (id, campo, valor) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, [campo]: valor } : it)));
  };

  const agregarItem = () => {
    setItems((prev) => [...prev, crearItemVacio()]);
  };

  const quitarItem = (id) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev));
  };

  const handleGenerarPresupuesto = async (e) => {
    e.preventDefault();
    setErrorForm('');

    if (!receptorNombre.trim()) {
      setErrorForm('Ingresá el nombre o razón social del cliente receptor.');
      return;
    }

    const itemsValidos = itemsCalculados.filter(
      (it) => it.descripcion.trim() && it.cantidadNum > 0 && it.precioUnitarioNum > 0
    );
    if (itemsValidos.length === 0) {
      setErrorForm('Agregá al menos un ítem con descripción, cantidad y precio unitario mayor a $ 0.');
      return;
    }

    setGenerando(true);
    setOverlayMsg('Generando presupuesto en PDF...');
    try {
      const numero = consumirSiguienteNumeroPresupuesto(cuitCliente);
      const diasVal = Math.max(1, parseInt(validezDias, 10) || 15);
      const itemsLimpios = itemsValidos.map((it) => ({
        descripcion: it.descripcion.trim(),
        cantidad: it.cantidadNum,
        precioUnitario: it.precioUnitarioNum,
        subtotal: it.subtotal
      }));

      const receptorObj = {
        nombre: receptorNombre.trim(),
        documento: receptorDocumento.trim(),
        domicilio: receptorDomicilio.trim(),
        condicionIvaReceptorId: receptorCondIvaId || null,
        condicionIvaDescripcion: receptorCondIvaDesc || ''
      };

      const { blob, filename, total } = await generarComprobantePDF({
        tipo: 'PRESUPUESTO',
        cliente,
        receptor: receptorObj,
        items: itemsLimpios,
        observaciones: observaciones.trim(),
        validezDias: diasVal,
        arcaData: {
          numeroComprobante: numero,
          fecha
        },
        diseno
      });

      const registro = {
        id: `PRES-${Date.now()}`,
        numero,
        fecha,
        validezDias: diasVal,
        estado: ESTADOS_PRESUPUESTO.ENVIADO,
        receptor: receptorObj,
        items: itemsLimpios,
        observaciones: observaciones.trim(),
        total,
        creadoEn: new Date().toISOString()
      };

      const nuevaLista = guardarPresupuestoCliente(cuitCliente, registro);
      setPresupuestos(nuevaLista);
      setProximoNumero(previsualizarSiguienteNumeroPresupuesto(cuitCliente));
      setUltimoGenerado({ presupuesto: registro, blob, filename });

      // Descargar automáticamente el PDF generado
      descargarBlob(blob, filename);
      onToast?.(`Presupuesto ${numero} generado y descargado en PDF.`);

      // Resetear campos de cliente/ítems para permitir cargar el siguiente
      setReceptorNombre('');
      setReceptorDocumento('');
      setReceptorDomicilio('');
      setReceptorCondIvaId(null);
      setReceptorCondIvaDesc('');
      setAvisoPadronPres(null);
      ultimoCuitPresRef.current = '';
      setClienteAgendaSel('');
      setMostrarCuitDomicilio(false);
      setItems([crearItemVacio()]);
    } catch (err) {
      setErrorForm(err?.message || 'No se pudo generar el PDF del presupuesto.');
    } finally {
      setGenerando(false);
      setOverlayMsg('');
    }
  };

  const generarPdfDePresupuestoGuardado = async (pres) => {
    return generarComprobantePDF({
      tipo: 'PRESUPUESTO',
      cliente,
      receptor: pres.receptor,
      items: pres.items,
      observaciones: pres.observaciones,
      validezDias: pres.validezDias,
      arcaData: {
        numeroComprobante: pres.numero,
        fecha: pres.fecha
      },
      diseno
    });
  };

  const handleDescargarGuardado = async (pres) => {
    setOverlayMsg('Generando presupuesto en PDF...');
    try {
      const { blob, filename } = await generarPdfDePresupuestoGuardado(pres);
      descargarBlob(blob, filename);
      onToast?.(`Presupuesto ${pres.numero} descargado.`);
    } catch (err) {
      onToast?.(err?.message || 'No se pudo generar el PDF.', 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleCompartirWhatsApp = async (pres, blobPreexistente = null, filenamePre = '') => {
    setOverlayMsg('Preparando archivo para compartir...');
    try {
      let blob = blobPreexistente;
      let filename = filenamePre;
      if (!blob) {
        const resPdf = await generarPdfDePresupuestoGuardado(pres);
        blob = resPdf.blob;
        filename = resPdf.filename;
      }

      const res = await compartirDocumento({
        titulo: `Presupuesto ${pres.numero} — ${diseno?.nombreComercial || cliente?.Cliente || ''}`,
        texto: textoResumenPresupuestoWhatsApp(pres),
        blob,
        nombreArchivo: filename || `Presupuesto_${pres.numero}.pdf`
      });

      if (res.shared) {
        onToast?.(
          res.method === 'download-fallback'
            ? 'PDF descargado para que puedas adjuntarlo en WhatsApp.'
            : 'Presupuesto listo para compartir por WhatsApp.'
        );
      }
    } catch (err) {
      onToast?.(err?.message || 'No se pudo compartir el presupuesto.', 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleEliminarGuardado = (id) => {
    setOverlayMsg('Eliminando presupuesto...');
    setTimeout(() => {
      const nuevaLista = eliminarPresupuestoCliente(cuitCliente, id);
      setPresupuestos(nuevaLista);
      setOverlayMsg('');
      onToast?.('Presupuesto eliminado del historial local.');
    }, 220);
  };

  const handleCambiarEstadoManual = (pres, nuevoEstado) => {
    const listaAct = actualizarPresupuestoCliente(cuitCliente, pres.id, { estado: nuevoEstado });
    setPresupuestos(listaAct);
    onToast?.(`Presupuesto ${pres.numero} marcado como "${nuevoEstado}".`);
  };

  const abrirModalAprobarVenta = (pres) => {
    setPresAAprobar(pres);
    setEsSenaAprobar(false);
    setMontoSenaStr(formatearImporteInputAR(Math.round((Number(pres.total) || 0) / 2)));
    setMedioCobroAprobar('Transferencia / QR');
  };

  const handleConfirmarAprobarVenta = async (e) => {
    e?.preventDefault?.();
    if (!presAAprobar) return;
    const totalPres = Number(presAAprobar.total) || 0;
    const importeSenaNum = esSenaAprobar ? parseImporteInputAR(montoSenaStr) : totalPres;
    if (esSenaAprobar && (!(importeSenaNum > 0) || importeSenaNum > totalPres)) {
      onToast?.('Ingresá una seña mayor a $ 0 y menor o igual al total del presupuesto.', 'error');
      return;
    }

    const resVenta = await onAprobarYAnotarVenta?.(presAAprobar, {
      esSena: esSenaAprobar,
      importe: esSenaAprobar ? importeSenaNum : totalPres,
      medioCobro: medioCobroAprobar
    });

    const listaAct = actualizarPresupuestoCliente(cuitCliente, presAAprobar.id, {
      estado: ESTADOS_PRESUPUESTO.APROBADO,
      ventaVinculadaId: resVenta?.id || `VTA-${Date.now()}`,
      montoSenaAnotado: esSenaAprobar ? importeSenaNum : totalPres
    });
    setPresupuestos(listaAct);
    setPresAAprobar(null);
  };

  const handleDestrabarPresupuestoPedido = (pres) => {
    const estadoDestino = pres.ventaVinculadaId
      ? ESTADOS_PRESUPUESTO.APROBADO
      : ESTADOS_PRESUPUESTO.ENVIADO;
    const listaAct = actualizarPresupuestoCliente(cuitCliente, pres.id, {
      estado: estadoDestino,
      solicitudVinculada: null
    });
    setPresupuestos(listaAct);
    onLiberarFacturaPedida?.(pres);
    onToast?.(`Presupuesto ${pres.numero} destrabado. Ya podés volver a convertirlo en factura.`);
  };

  return (
    <div className="space-y-4">
      <LoadingOverlay visible={Boolean(overlayMsg)} message={overlayMsg} />
      {/* Banner de presupuesto recién generado con acceso directo a Compartir por WhatsApp */}
      {ultimoGenerado && (
        <section className="bg-emerald-50 border-2 border-emerald-300 rounded-3xl p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-black text-emerald-950 leading-tight">
                ¡Presupuesto {ultimoGenerado.presupuesto.numero} listo!
              </p>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                {ultimoGenerado.presupuesto.receptor.nombre} •{' '}
                <strong>{formatARS(ultimoGenerado.presupuesto.total)}</strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => descargarBlob(ultimoGenerado.blob, ultimoGenerado.filename)}
              className="py-3 px-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={() =>
                handleCompartirWhatsApp(
                  ultimoGenerado.presupuesto,
                  ultimoGenerado.blob,
                  ultimoGenerado.filename
                )
              }
              className="py-3 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.98]"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>Compartir por WhatsApp</span>
            </button>
          </div>
        </section>
      )}

      {/* Formulario Nuevo Presupuesto */}
      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-base font-black text-petroleo leading-tight">Nuevo Presupuesto PDF</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              N° <strong className="font-mono text-petroleo">{proximoNumero}</strong> • Documento no válido como factura
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onIrANuevaFactura && (
              <button
                type="button"
                onClick={onIrANuevaFactura}
                className="inline-flex items-center gap-1 text-[11px] font-extrabold bg-petroleo-50 hover:bg-petroleo/15 text-petroleo border border-petroleo/20 px-2.5 py-1.5 rounded-xl transition"
              >
                <span>Nueva factura</span>
              </button>
            )}
            <button
              type="button"
              onClick={onAbrirDiseno}
              className="inline-flex items-center gap-1.5 text-[11px] font-extrabold bg-hueso hover:bg-hueso-border/70 text-petroleo border border-hueso-border px-3 py-1.5 rounded-xl transition"
            >
              <Palette className="w-3.5 h-3.5 text-ladrillo" />
              <span>Mi Marca</span>
            </button>
          </div>
        </div>

        <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 text-xs font-bold text-sky-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-sky-700 shrink-0" />
          <span>{MENSAJE_PRESUPUESTO_EXTRA_FISCAL}</span>
        </div>

        <form onSubmit={handleGenerarPresupuesto} className="space-y-4">
          {/* Fecha y Validez compactos en 1 línea */}
          <div className="bg-[#F8FAFC] px-3.5 py-2.5 rounded-2xl border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 min-w-0">
                <Calendar className="w-3.5 h-3.5 text-petroleo shrink-0" />
                <span className="leading-snug">
                  {fecha === getHoyISO() ? `Hoy ${formatFechaAR(fecha)}` : formatFechaAR(fecha)} ·{' '}
                  <strong className="text-petroleo">Válido {validezDias || 15} días</strong>
                </span>
              </span>
              <button
                type="button"
                onClick={() => setMostrarFechaValidez((p) => !p)}
                className="text-[11px] font-extrabold text-petroleo hover:text-ladrillo underline shrink-0"
              >
                {mostrarFechaValidez ? 'Listo' : 'Cambiar'}
              </button>
            </div>

            {mostrarFechaValidez && (
              <div className="space-y-2.5 pt-2 border-t border-slate-200/80">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      Fecha de emisión
                    </label>
                    <input
                      type="date"
                      required
                      value={fecha}
                      onChange={(e) => setFecha(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      Validez (días)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="180"
                      required
                      value={validezDias}
                      onChange={(e) => setValidezDias(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-petroleo focus:outline-none focus:border-petroleo"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-slate-500">Rápido:</span>
                  {VALIDEZ_RAPIDA_DIAS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setValidezDias(String(d))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                        Number(validezDias) === d
                          ? 'bg-petroleo text-white border-petroleo'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-petroleo/40'
                      }`}
                    >
                      {d} días
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ¿Para quién es? */}
          <div className="space-y-2.5 p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-petroleo block">
                ¿Para quién es?
              </span>
            </div>

            {clientesAgenda.length > 0 && (
              <div className="relative">
                <Users className="w-3.5 h-3.5 text-ladrillo absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={clienteAgendaSel}
                  onChange={(e) => {
                    const idx = e.target.value;
                    setClienteAgendaSel(idx);
                    if (idx === '') return;
                    const elegido = clientesAgenda[Number(idx)];
                    if (!elegido) return;
                    setReceptorNombre(elegido.razonSocial || '');
                    const doc = elegido.cuit || elegido.dni || elegido.documento || '';
                    setReceptorDocumento(doc);
                    setReceptorDomicilio(elegido.domicilio || '');
                    if (doc || elegido.domicilio) {
                      setMostrarCuitDomicilio(true);
                    }
                  }}
                  aria-label="Elegir cliente de tu agenda"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 focus:outline-none focus:border-petroleo"
                >
                  <option value="">Elegir cliente de tu agenda (opcional)...</option>
                  {clientesAgenda.map((cf, idx) => (
                    <option key={cf.id || idx} value={String(idx)}>
                      {cf.razonSocial}
                      {cf.cuit ? ` · ${formatCUIT(cf.cuit)}` : cf.dni ? ` · DNI ${cf.dni}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <input
              type="text"
              required
              value={receptorNombre}
              onChange={(e) => setReceptorNombre(e.target.value)}
              placeholder="Nombre y Apellido o Razón Social *"
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-sm font-bold focus:outline-none focus:border-petroleo"
            />

            <div>
              <button
                type="button"
                onClick={() => setMostrarCuitDomicilio((p) => !p)}
                className="text-[11px] font-extrabold text-petroleo hover:text-ladrillo underline"
              >
                {mostrarCuitDomicilio
                  ? 'Ocultar CUIT o domicilio'
                  : '+ Agregar CUIT o domicilio (opcional)'}
              </button>

              {mostrarCuitDomicilio && (
                <div className="space-y-2 mt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={receptorDocumento}
                        onChange={(e) => setReceptorDocumento(e.target.value)}
                        placeholder="CUIT (11 díg.) o DNI (opcional)"
                        className="w-full px-3.5 py-2.5 pr-9 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                      />
                      {consultandoCuitPres && (
                        <Loader2 className="w-3.5 h-3.5 text-petroleo animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                      )}
                    </div>
                    <input
                      type="text"
                      value={receptorDomicilio}
                      onChange={(e) => setReceptorDomicilio(e.target.value)}
                      placeholder="Domicilio o localidad (opcional)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                    />
                  </div>
                  {consultandoCuitPres && (
                    <p className="text-[11px] font-bold text-petroleo flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Buscando datos en ARCA...</span>
                    </p>
                  )}
                  {!consultandoCuitPres && avisoPadronPres && (
                    <p
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl border ${
                        avisoPadronPres.tipo === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : avisoPadronPres.tipo === 'err'
                            ? 'bg-red-50 border-red-200 text-red-800'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {avisoPadronPres.texto}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Ítems del Presupuesto */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold uppercase tracking-wide text-petroleo">
                Detalle de Ítems *
              </label>
              <button
                type="button"
                onClick={agregarItem}
                className="inline-flex items-center gap-1 text-[11px] font-extrabold text-petroleo bg-petroleo-50 hover:bg-petroleo-100 px-2.5 py-1 rounded-xl transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar ítem</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {itemsCalculados.map((it, idx) => (
                <div
                  key={it.id}
                  className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase text-slate-400">
                      Ítem #{idx + 1}
                    </span>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => quitarItem(it.id)}
                        className="text-red-500 hover:text-red-700 p-1 rounded-lg"
                        aria-label="Quitar ítem"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={it.descripcion}
                    onChange={(e) => actualizarItem(it.id, 'descripcion', e.target.value)}
                    placeholder="Descripción del producto o servicio *"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                  />
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-3">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Cant.</label>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        value={it.cantidad}
                        onChange={(e) => actualizarItem(it.id, 'cantidad', e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                      />
                    </div>
                    <div className="col-span-5">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                        P. Unitario ($)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={it.precioUnitario}
                        onChange={(e) =>
                          actualizarItem(it.id, 'precioUnitario', formatearImporteInputAR(e.target.value))
                        }
                        placeholder="Ej: 85.000"
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-petroleo"
                      />
                    </div>
                    <div className="col-span-4 text-right">
                      <span className="block text-[10px] font-bold text-slate-400">Subtotal</span>
                      <strong className="text-xs font-black text-petroleo">
                        {formatARS(it.subtotal)}
                      </strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Total del presupuesto */}
            <div className="bg-petroleo text-white rounded-2xl px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-hueso">
                Total Presupuesto
              </span>
              <strong className="text-lg font-black">{formatARS(totalGeneral)}</strong>
            </div>
          </div>

          {/* Observaciones / Condiciones */}
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1">
              Condiciones y Observaciones
            </label>
            <textarea
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej: 50% de seña al confirmar, saldo contra entrega..."
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-xs font-medium focus:outline-none focus:border-petroleo resize-none"
            />
          </div>

          {errorForm && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorForm}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={generando}
            className="w-full py-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
          >
            <FileText className="w-4 h-4" />
            <span>{generando ? 'Generando PDF...' : 'Generar Presupuesto PDF'}</span>
          </button>
        </form>
      </section>

      {/* Historial local de Presupuestos guardados */}
      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-petroleo">Presupuestos Guardados</h3>
            <p className="text-[11px] text-slate-500">
              Historial local en tu dispositivo • Convertí a Factura ARCA en 1 toque
            </p>
          </div>
          <span className="text-[11px] font-extrabold bg-petroleo-50 text-petroleo px-2.5 py-0.5 rounded-full border border-petroleo/15">
            {presupuestos.length}
          </span>
        </div>

        {presupuestos.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-5 bg-[#F8FAFC] rounded-2xl border border-slate-200/70">
            Todavía no generaste presupuestos. Cuando crees uno, quedará guardado acá para reenviar o convertir a Factura.
          </p>
        ) : (
          <div className="space-y-3">
            {presupuestos.map((pres) => {
              const ops = puedeOperarPresupuesto(pres);
              const estadoEf = calcularEstadoPresupuestoEfectivo(pres);
              const claseEstado = ESTILO_ESTADO_PRES[estadoEf] || ESTILO_ESTADO_PRES[ESTADOS_PRESUPUESTO.ENVIADO];

              return (
                <article
                  key={pres.id}
                  className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-mono font-black text-petroleo">
                          {pres.numero}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${claseEstado}`}
                        >
                          {estadoEf}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {formatFechaAR(pres.fecha)}
                        </span>
                        <span className="text-[10px] font-bold bg-hueso text-petroleo px-2 py-0.5 rounded-full">
                          Validez {pres.validezDias} d.
                        </span>
                      </div>
                      <p className="text-sm font-black text-slate-900 mt-0.5 truncate">
                        {pres.receptor?.nombre || 'Cliente'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {(pres.items || []).map((i) => i.descripcion).join(' • ')}
                      </p>
                      {pres.facturaVinculada?.numeroComprobante && (
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <p className="text-[10px] font-extrabold text-emerald-800">
                            Factura: {pres.facturaVinculada.numeroComprobante}
                          </p>
                          {(pres.anuladaNc ||
                            anulacionesMapa?.[String(pres.facturaVinculada.numeroComprobante).trim()]?.estado === 'ANULADA') && (
                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-200">
                              Anulada (NC C)
                            </span>
                          )}
                          {!pres.anuladaNc &&
                            (pres.anulacionPedida ||
                              anulacionesMapa?.[String(pres.facturaVinculada.numeroComprobante).trim()]?.estado === 'PEDIDA') && (
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                                Anulación pedida
                              </span>
                            )}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <strong className="text-sm font-black text-petroleo">
                        {formatARS(pres.total)}
                      </strong>
                      {!ops.bloqueadoPorFactura && (
                        <button
                          type="button"
                          onClick={() => handleEliminarGuardado(pres.id)}
                          title="Eliminar presupuesto"
                          className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {ops.puedeCambiarEstado && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        ESTADOS_PRESUPUESTO.ENVIADO,
                        ESTADOS_PRESUPUESTO.APROBADO,
                        ESTADOS_PRESUPUESTO.RECHAZADO
                      ].map((estOpt) => (
                        <button
                          key={estOpt}
                          type="button"
                          onClick={() => handleCambiarEstadoManual(pres, estOpt)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border transition ${
                            estadoEf === estOpt
                              ? 'bg-petroleo text-white border-petroleo'
                              : 'bg-white text-slate-500 border-slate-200 hover:border-petroleo/35'
                          }`}
                        >
                          {estOpt}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleDescargarGuardado(pres)}
                      className="py-2.5 px-3 rounded-xl bg-white hover:bg-petroleo-50 text-petroleo border border-petroleo/25 font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCompartirWhatsApp(pres)}
                      className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Enviar por WhatsApp</span>
                    </button>
                  </div>

                  {ops.bloqueadoPorFactura ? (
                    <div
                      className={`w-full py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 ${
                        estadoEf === ESTADOS_PRESUPUESTO.FACTURADO
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-300 text-amber-900'
                      }`}
                    >
                      {estadoEf === ESTADOS_PRESUPUESTO.FACTURADO ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            Facturado
                            {pres.facturaVinculada?.numeroComprobante
                              ? ` · ${pres.facturaVinculada.numeroComprobante}`
                              : ''}
                          </span>
                        </>
                      ) : (
                        <div className="w-full flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-4 h-4 shrink-0" />
                            <span>Factura pedida (en proceso)</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDestrabarPresupuestoPedido(pres)}
                            title="Si el pedido se canceló o rechazó sin emitirse en ARCA, destrabalo para re-enviar"
                            className="text-[10px] font-extrabold underline text-amber-950 hover:text-ladrillo shrink-0"
                          >
                            ¿Se canceló? Destrabar
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {ops.puedeAprobar && onAprobarYAnotarVenta && (
                        <button
                          type="button"
                          onClick={() => abrirModalAprobarVenta(pres)}
                          className="w-full py-2.5 px-3 rounded-xl bg-hueso hover:bg-hueso-border/60 border border-hueso-border text-petroleo font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                        >
                          <Wallet className="w-4 h-4 text-ladrillo" />
                          <span>Aprobar y anotar venta / seña</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onConvertirAFactura?.(pres)}
                        className="w-full py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-[0.99]"
                      >
                        <ArrowRightCircle className="w-4 h-4 text-hueso" />
                        <span>
                          {esModoAutomatico ? 'Convertir en factura' : 'Convertir en factura (pedir al Estudio)'}
                        </span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal rápido: Aprobar presupuesto y anotar venta / seña */}
      {presAAprobar && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPresAAprobar(null)}
        >
          <div
            className="bg-white w-full max-w-md lg:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-hueso" />
                <h4 className="font-extrabold text-sm">Aprobar y anotar venta / seña</h4>
              </div>
              <button
                type="button"
                onClick={() => setPresAAprobar(null)}
                className="p-1 rounded-lg hover:bg-white/15"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmarAprobarVenta} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-1">
                <p className="font-black text-petroleo">
                  {presAAprobar.numero} · {presAAprobar.receptor?.nombre || 'Cliente'}
                </p>
                <p className="text-slate-600">
                  Total del presupuesto: <strong>{formatARS(presAAprobar.total)}</strong>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEsSenaAprobar(false)}
                  className={`py-2.5 px-3 rounded-xl border-2 font-extrabold transition ${
                    !esSenaAprobar
                      ? 'bg-emerald-50 border-emerald-600 text-emerald-900'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  Venta completa
                </button>
                <button
                  type="button"
                  onClick={() => setEsSenaAprobar(true)}
                  className={`py-2.5 px-3 rounded-xl border-2 font-extrabold transition ${
                    esSenaAprobar
                      ? 'bg-petroleo-50 border-petroleo text-petroleo'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  Solo una seña
                </button>
              </div>

              {esSenaAprobar && (
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    Monto de la seña ($)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={montoSenaStr}
                    onChange={(e) => setMontoSenaStr(formatearImporteInputAR(e.target.value))}
                    placeholder="Ej: 50.000"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-petroleo/30 text-sm font-black text-petroleo tabular-nums"
                  />
                </div>
              )}

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  ¿Cómo te pagaron?
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {MEDIOS_COBRO_EFECTIVOS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMedioCobroAprobar(m)}
                      className={`py-2 px-1.5 rounded-xl border-2 text-[11px] font-extrabold transition ${
                        medioCobroAprobar === m
                          ? 'bg-petroleo text-white border-petroleo'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-md"
              >
                {esSenaAprobar ? 'Guardar seña y aprobar' : 'Guardar venta y aprobar'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
