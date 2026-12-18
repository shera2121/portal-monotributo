import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  ImagePlus,
  Loader2,
  Receipt,
  Trash2,
  UploadCloud,
  X
} from 'lucide-react';
import {
  formatARS,
  formatearImporteInputAR,
  getHoyISO,
  parseImporteInputAR
} from '../utils/fiscalCalculations.js';
import { comprimirImagenParaOcr, formatBytes } from '../utils/imageCompressor.js';
import { obtenerEtiquetaMedioPagoMono } from '../utils/medioPagoMono.js';

function getPeriodoMmYyyyHoy() {
  const partes = getHoyISO().split('-');
  return `${partes[1]}/${partes[0]}`;
}

export default function ComprobantePagoModal({
  abierto = false,
  tipoPago = 'PAGO_VEP', // 'PAGO_VEP' | 'PAGO_HONORARIOS'
  modoDebitoAutomatico = false,
  medioPagoMono = 'VEP',
  cliente = null,
  calculos = null,
  modoDemo = false,
  onSubirComprobante,
  onCerrar,
  onToast
}) {
  const esVep = tipoPago !== 'PAGO_HONORARIOS';
  const inputCamaraRef = useRef(null);
  const inputArchivoRef = useRef(null);
  const enviandoRef = useRef(false);

  const [archivo, setArchivo] = useState(null);
  const [procesandoArchivo, setProcesandoArchivo] = useState(false);
  const [fecha, setFecha] = useState(getHoyISO);
  const [periodoPago, setPeriodoPago] = useState(getPeriodoMmYyyyHoy);
  const [importeStr, setImporteStr] = useState('');
  const [observacion, setObservacion] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errorForm, setErrorForm] = useState('');

  useEffect(() => {
    if (!abierto) return undefined;
    enviandoRef.current = false;
    setArchivo(null);
    setProcesandoArchivo(false);
    setFecha(getHoyISO());
    setPeriodoPago(getPeriodoMmYyyyHoy());
    setErrorForm('');
    setEnviando(false);

    if (esVep) {
      const cuotaDesglose = cliente?.cuotaDesglose || calculos?.cuotaActualDesglose || null;
      const montoCuota =
        Number(cuotaDesglose?.total) > 0
          ? Number(cuotaDesglose.total)
          : Number(cliente?.Importe_Cuota || cliente?.cuotaMensual || 0);
      setImporteStr(
        montoCuota > 0 ? formatearImporteInputAR(String(montoCuota).replace('.', ',')) : ''
      );
      setObservacion(
        modoDebitoAutomatico
          ? `Débito automático (${obtenerEtiquetaMedioPagoMono(medioPagoMono)})`
          : ''
      );
    } else {
      const montoHon = Number(cliente?.honorarioMensual ?? cliente?.Honorario_Mensual ?? 0) || 0;
      setImporteStr(
        montoHon > 0 ? formatearImporteInputAR(String(montoHon).replace('.', ',')) : ''
      );
      setObservacion('');
    }
  }, [abierto, esVep, modoDebitoAutomatico, medioPagoMono, cliente, calculos]);

  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !enviandoRef.current) {
        onCerrar?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, onCerrar]);

  if (!abierto) return null;

  const importeNum = parseImporteInputAR(importeStr);

  const tituloModal = esVep
    ? modoDebitoAutomatico
      ? 'Informar Débito Automático'
      : 'Informar pago de Monotributo (VEP)'
    : 'Informar pago de Honorarios';

  const subtituloModal = esVep
    ? modoDebitoAutomatico
      ? 'Subí el resumen o captura donde se debitó tu cuota'
      : 'Subí el comprobante para actualizar Control Pagos VEP'
    : 'Subí la transferencia o recibo para actualizar tus Honorarios';

  const handleSeleccionarArchivo = async (e) => {
    const file = e?.target?.files?.[0];
    if (!file) return;
    setErrorForm('');
    setProcesandoArchivo(true);
    try {
      const proc = await comprimirImagenParaOcr(file);
      setArchivo(proc);
      if (proc.comprimido) {
        onToast?.(
          `Imagen optimizada (${formatBytes(proc.tamanoOriginal)} → ${formatBytes(proc.tamanoFinal)}).`
        );
      }
    } catch (err) {
      setErrorForm(err?.message || 'No se pudo procesar el archivo.');
    } finally {
      setProcesandoArchivo(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current || enviando) return;
    setErrorForm('');

    if (!archivo) {
      setErrorForm('Adjuntá una foto, captura o PDF del comprobante de pago antes de enviar.');
      return;
    }
    if (!(importeNum > 0)) {
      setErrorForm('Ingresá un importe pagado mayor a $ 0.');
      return;
    }
    if (!onSubirComprobante) {
      setErrorForm('No se encontró el servicio de envío de comprobantes.');
      return;
    }

    enviandoRef.current = true;
    setEnviando(true);
    try {
      const clasificacion = esVep ? 'Pago VEP / Monotributo' : 'Pago Honorarios';
      const res = await onSubirComprobante({
        clasificacion,
        categoriaGasto: clasificacion,
        tipoOperacion: esVep ? 'PAGO_VEP' : 'PAGO_HONORARIOS',
        tipoComprobante: esVep
          ? modoDebitoAutomatico
            ? 'Débito Automático Monotributo'
            : 'VEP Monotributo'
          : 'Recibo Honorarios',
        fecha: fecha || getHoyISO(),
        periodoPago: String(periodoPago || getPeriodoMmYyyyHoy()).trim(),
        periodo: String(periodoPago || getPeriodoMmYyyyHoy()).trim(),
        importe: importeNum,
        estadoPago: 'Pagado',
        montoCancelado: importeNum,
        medioCobro: modoDebitoAutomatico ? 'Débito Automático' : 'Transferencia / QR',
        proveedor: esVep ? 'ARCA - Monotributo' : 'GR Estudio',
        observacion: observacion.trim(),
        isDemo: Boolean(modoDemo),
        archivoNombre: archivo.nombre || 'comprobante-pago.jpg',
        archivoTipo: archivo.tipo || 'image/jpeg',
        archivoTamano: archivo.tamanoOriginal || 0,
        archivoTamanoComprimido: archivo.tamanoFinal || 0,
        archivoBase64: archivo.base64 || '',
        archivoPreview: archivo.previewUrl || ''
      });

      if (res && res.ok === false && res.error) {
        setErrorForm(res.error);
        return;
      }
      onCerrar?.();
    } catch (err) {
      setErrorForm(err?.message || 'No se pudo enviar el comprobante. Intentá nuevamente.');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => !enviandoRef.current && onCerrar?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tituloModal}
        className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-petroleo text-white px-5 py-4 border-b-4 border-ladrillo flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5 text-hueso" />
            </div>
            <div className="min-w-0">
              <h4 className="font-extrabold text-sm leading-tight truncate">{tituloModal}</h4>
              <p className="text-[11px] text-white/80 truncate">{subtituloModal}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={enviando}
            onClick={() => onCerrar?.()}
            aria-label="Cerrar modal de comprobante de pago"
            className="p-1.5 rounded-xl hover:bg-white/15 disabled:opacity-50 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          <input
            ref={inputCamaraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleSeleccionarArchivo}
            className="hidden"
          />
          <input
            ref={inputArchivoRef}
            type="file"
            accept="image/*,application/pdf"
            onChange={handleSeleccionarArchivo}
            className="hidden"
          />

          {/* 1. Archivo */}
          <div className="space-y-2">
            <label className="block text-[11px] font-extrabold uppercase tracking-wide text-petroleo">
              1. Comprobante, captura o PDF *
            </label>
            {!archivo ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={procesandoArchivo || enviando}
                  onClick={() => inputCamaraRef.current?.click()}
                  className="py-4 px-3 rounded-2xl border-2 border-dashed border-ladrillo/60 bg-ladrillo-50/70 hover:bg-ladrillo-50 text-ladrillo-dark flex flex-col items-center justify-center gap-1.5 transition"
                >
                  <Camera className="w-5 h-5" />
                  <span className="font-black text-xs">Sacar foto</span>
                </button>
                <button
                  type="button"
                  disabled={procesandoArchivo || enviando}
                  onClick={() => inputArchivoRef.current?.click()}
                  className="py-4 px-3 rounded-2xl border-2 border-dashed border-petroleo/40 bg-petroleo-50/60 hover:bg-petroleo-50 text-petroleo flex flex-col items-center justify-center gap-1.5 transition"
                >
                  <ImagePlus className="w-5 h-5" />
                  <span className="font-black text-xs">Subir PDF / Galería</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-black text-slate-900 truncate">{archivo.nombre}</p>
                    <p className="text-[10px] text-slate-600">{formatBytes(archivo.tamanoFinal)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => {
                    setArchivo(null);
                    if (inputCamaraRef.current) inputCamaraRef.current.value = '';
                    if (inputArchivoRef.current) inputArchivoRef.current.value = '';
                  }}
                  aria-label="Quitar archivo"
                  className="p-1.5 rounded-xl text-red-600 hover:bg-red-100 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
            {procesandoArchivo && (
              <p className="text-[11px] font-bold text-petroleo flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-ladrillo" />
                <span>Optimizando comprobante...</span>
              </p>
            )}
          </div>

          {/* 2. Período e Importe */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">Período (MM/AAAA)</label>
              <input
                type="text"
                required
                value={periodoPago}
                onChange={(e) => setPeriodoPago(e.target.value)}
                placeholder="12/2026"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold tabular-nums focus:outline-none focus:border-petroleo"
              />
            </div>
            <div>
              <label className="block font-extrabold text-slate-700 mb-1">Fecha de pago</label>
              <input
                type="date"
                required
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-bold focus:outline-none focus:border-petroleo"
              />
            </div>
          </div>

          <div>
            <label className="block font-extrabold text-slate-700 mb-1">Importe pagado ($) *</label>
            <input
              type="text"
              inputMode="decimal"
              required
              value={importeStr}
              onChange={(e) => setImporteStr(formatearImporteInputAR(e.target.value))}
              placeholder="Ej: 45.000,00"
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-base font-black text-petroleo tabular-nums focus:outline-none focus:border-petroleo"
            />
            {importeNum > 0 && (
              <p className="text-[10px] font-bold text-slate-500 mt-1">
                Se informará por {formatARS(importeNum)}
              </p>
            )}
          </div>

          <div>
            <label className="block font-extrabold text-slate-700 mb-1">
              Nota adicional (opcional)
            </label>
            <input
              type="text"
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              placeholder={esVep ? 'Ej: Pagado por homebanking / débito' : 'Ej: Transferencia Banco Macro'}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-medium focus:outline-none focus:border-petroleo"
            />
          </div>

          {errorForm && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorForm}</span>
            </div>
          )}

          <div className="pt-1 space-y-2">
            <button
              type="submit"
              disabled={enviando || procesandoArchivo}
              className="w-full py-3.5 px-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-2 transition"
            >
              {enviando ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Enviando comprobante...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  <span>Confirmar e informar al Estudio</span>
                </>
              )}
            </button>
            <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-500 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Flujo único oficial de Mi Monotributo</span>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
