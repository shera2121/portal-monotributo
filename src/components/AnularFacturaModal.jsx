import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Fingerprint,
  Loader2,
  Send,
  Share2,
  ShieldAlert,
  X
} from 'lucide-react';
import { verificarBiometriaParaEmision } from '../utils/biometricAuth.js';
import { compartirDocumento, descargarBlob } from '../utils/documentHelpers.js';
import {
  extraerVtoCae,
  formatARS,
  formatCUIT,
  formatFechaAR,
  getHoyISO
} from '../utils/fiscalCalculations.js';
import {
  MENSAJE_EXITO_ANULACION_AUTO,
  MENSAJE_EXITO_ANULACION_MANUAL,
  MENSAJE_EXPLICACION_ANULAR_FACTURA,
  MOTIVOS_ANULACION_RAPIDOS,
  clasificarErrorEmisionArca,
  construirPayloadNotaCredito,
  crearControlEnvioUnico,
  generarRequestIdNotaCredito
} from '../utils/flujoComercial.js';
import { leerDisenoEfectivoCliente } from '../utils/marcaDiseno.js';
import { generarComprobantePDF } from '../utils/pdfComprobante.js';

export default function AnularFacturaModal({
  abierto = false,
  factura = null,
  cliente = null,
  sesionPin = '',
  unidadActiva = null,
  esModoAutomatico = false,
  isDemo = false,
  permiteDisenoFactura = false,
  onSolicitarFactura,
  onAnulacionCompletada,
  onToast,
  onCerrar
}) {
  const [motivoSeleccionado, setMotivoSeleccionado] = useState('');
  const [motivoDetalle, setMotivoDetalle] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [verificandoBio, setVerificandoBio] = useState(false);
  const [derivandoEstudio, setDerivandoEstudio] = useState(false);
  const [errorEstado, setErrorEstado] = useState(null);
  const [exitoAuto, setExitoAuto] = useState(null); // { ncNumero, cae, vtoCae, blob, filename }
  const [exitoManual, setExitoManual] = useState(false);
  const [compartiendo, setCompartiendo] = useState(false);
  const [descargando, setDescargando] = useState(false);

  const lockEnvioRef = useRef(crearControlEnvioUnico());

  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !enviando && !verificandoBio && !derivandoEstudio) {
        onCerrar?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, enviando, verificandoBio, derivandoEstudio, onCerrar]);

  if (!abierto || !factura) return null;

  const motivoFinal =
    motivoSeleccionado === 'Otro'
      ? motivoDetalle.trim() || 'Otro'
      : [motivoSeleccionado, motivoDetalle.trim()].filter(Boolean).join(' - ');

  const emitirNcAutomatica = async () => {
    const inicio = lockEnvioRef.current.iniciar({
      requestId: generarRequestIdNotaCredito(factura, { forzarColaManual: false })
    });
    if (!inicio.permitido) return;

    setErrorEstado(null);
    let verificadoBio = false;
    let credentialId = '';

    try {
      if (!isDemo) {
        setVerificandoBio(true);
        const bio = await verificarBiometriaParaEmision({
          cuit: cliente?.CUIT || '',
          pin: sesionPin || '',
          nombre: cliente?.Cliente || ''
        });
        setVerificandoBio(false);
        if (!bio || bio.ok !== true || bio.verified !== true || !bio.credentialId) {
          setErrorEstado({
            tipo: 'ERROR_CONFIRMADO_SIN_EMISION',
            titulo: 'Verificación cancelada',
            mensajeUsuario:
              bio?.error ||
              'No se pudo verificar tu huella dactilar. La anulación fue bloqueada por seguridad.',
            permitirReintentoDirecto: true,
            permitirDerivarEstudio: false
          });
          return;
        }
        verificadoBio = true;
        credentialId = String(bio.credentialId);
      }

      setEnviando(true);
      const payload = construirPayloadNotaCredito(factura, {
        motivo: motivoFinal,
        cliente,
        unidadActiva,
        esModoAutomatico: true,
        requestId: inicio.requestId,
        forzarColaManual: false,
        verificacionBiometrica: verificadoBio,
        biometricCredentialId: credentialId
      });

      const res = await onSolicitarFactura?.(isDemo ? { ...payload, isDemo: true } : payload);
      const caeEmitido = String(res?.cae || res?.item?.cae || '').trim();
      const ncNumero = String(
        res?.ncFormateada ||
          res?.nroFormateado ||
          res?.numeroComprobante ||
          res?.item?.numeroComprobante ||
          ''
      ).trim();
      const vtoCae = extraerVtoCae(res);

      if (caeEmitido) {
        const diseno = leerDisenoEfectivoCliente(cliente?.CUIT, cliente, permiteDisenoFactura);
        let pdfOut = { blob: null, filename: `Nota_de_Credito_C_${ncNumero || 'ARCA'}.pdf` };
        if (caeEmitido && ncNumero) {
          try {
            pdfOut = await generarComprobantePDF({
              tipo: 'FACTURA',
              cliente,
              receptor: {
                nombre: payload.receptorNombre,
                documento: payload.receptorDocumento,
                domicilio: payload.receptorDomicilio,
                condicionIva: payload.condicionIvaDescripcion
              },
              items: [
                {
                  descripcion: payload.descripcion,
                  cantidad: 1,
                  precioUnitario: payload.importe
                }
              ],
              observaciones: payload.motivoAnulacion || `Anula Factura C ${payload.facturaAsociada}`,
              arcaData: {
                tipoComprobante: 'Nota de Crédito C',
                cbteTipo: 13,
                letra: 'C',
                codigoTipo: '013',
                tituloComprobante: 'NOTA DE CRÉDITO',
                numeroComprobante: ncNumero,
                puntoVenta: payload.puntoVenta,
                facturaAsociada: payload.facturaAsociada,
                cbtesAsoc: payload.cbtesAsoc,
                fecha: payload.fecha || getHoyISO(),
                concepto: payload.concepto,
                conceptoCodigo: payload.conceptoCodigo,
                fechaDesde: payload.fechaDesde,
                fechaHasta: payload.fechaHasta,
                condicionVenta: payload.condicionVenta,
                docTipo: payload.docTipo,
                docNro: payload.docNro,
                cae: caeEmitido,
                vtoCae
              },
              diseno
            });
          } catch {
            // No impedir confirmación si falla el armado del PDF local
          }
        }

        setExitoAuto({
          ncNumero: ncNumero || 'Emitida',
          cae: caeEmitido,
          vtoCae,
          blob: pdfOut.blob,
          filename: pdfOut.filename
        });
        onAnulacionCompletada?.({
          tipo: 'EMITIDA',
          mpPaymentId: factura?._mpPaymentId || '',
          mpPaymentIds: Array.isArray(factura?._mpPaymentIds) ? factura._mpPaymentIds : [],
          numeroFactura: payload.facturaAsociada,
          caeFactura: factura.cae || '',
          ncNumero,
          ncCae: caeEmitido,
          ncVtoCae: vtoCae,
          motivo: motivoFinal
        });
        onToast?.(MENSAJE_EXITO_ANULACION_AUTO, 'success');
        return;
      }

      // Si respondió sin CAE (cola manual o pendiente), reflejar como pedida
      onAnulacionCompletada?.({
        tipo: 'PEDIDA',
        mpPaymentId: factura?._mpPaymentId || '',
        mpPaymentIds: Array.isArray(factura?._mpPaymentIds) ? factura._mpPaymentIds : [],
        numeroFactura: payload.facturaAsociada,
        caeFactura: factura.cae || '',
        requestId: inicio.requestId,
        motivo: motivoFinal
      });
      setExitoManual(true);
      onToast?.(MENSAJE_EXITO_ANULACION_MANUAL, 'success');
    } catch (err) {
      const clasif = clasificarErrorEmisionArca(err, { esModoAutomatico: true });
      setErrorEstado(clasif);
    } finally {
      setVerificandoBio(false);
      setEnviando(false);
      lockEnvioRef.current.finalizar();
    }
  };

  const enviarAnulacionAlEstudio = async ({ desdePlanB = false } = {}) => {
    const reqManual = generarRequestIdNotaCredito(factura, { forzarColaManual: true });
    const inicio = lockEnvioRef.current.iniciar({ requestId: reqManual });
    if (!inicio.permitido) return;

    setErrorEstado(null);
    setDerivandoEstudio(true);
    try {
      const payload = construirPayloadNotaCredito(factura, {
        motivo: motivoFinal,
        cliente,
        unidadActiva,
        esModoAutomatico: false,
        requestId: inicio.requestId,
        forzarColaManual: Boolean(desdePlanB || esModoAutomatico)
      });
      await onSolicitarFactura?.(payload);
      onAnulacionCompletada?.({
        tipo: 'PEDIDA',
        mpPaymentId: factura?._mpPaymentId || '',
        mpPaymentIds: Array.isArray(factura?._mpPaymentIds) ? factura._mpPaymentIds : [],
        numeroFactura: payload.facturaAsociada,
        caeFactura: factura.cae || '',
        requestId: inicio.requestId,
        motivo: motivoFinal
      });
      setExitoManual(true);
      onToast?.(MENSAJE_EXITO_ANULACION_MANUAL, 'success');
    } catch (err) {
      setErrorEstado({
        tipo: 'ERROR_CONFIRMADO_SIN_EMISION',
        titulo: 'No pudimos enviar el pedido',
        mensajeUsuario: err?.message || 'Revisá tu conexión e intentá nuevamente.',
        permitirReintentoDirecto: true,
        permitirDerivarEstudio: false
      });
    } finally {
      setDerivandoEstudio(false);
      lockEnvioRef.current.finalizar();
    }
  };

  const handleCompartirNc = async () => {
    if (!exitoAuto?.blob) return;
    setCompartiendo(true);
    try {
      const res = await compartirDocumento({
        blob: exitoAuto.blob,
        nombreArchivo: exitoAuto.filename,
        titulo: `Nota de Crédito C ${exitoAuto.ncNumero}`,
        texto: `Te comparto la Nota de Crédito C ${exitoAuto.ncNumero} que anula la Factura C ${factura.numeroComprobante}.`
      });
      if (res?.method === 'download-fallback') {
        onToast?.('Descargamos el PDF para que lo mandes por WhatsApp Web.', 'info');
      }
    } finally {
      setCompartiendo(false);
    }
  };

  const handleDescargarNc = () => {
    if (!exitoAuto?.blob) return;
    setDescargando(true);
    try {
      descargarBlob(exitoAuto.blob, exitoAuto.filename);
    } finally {
      setDescargando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!enviando && !verificandoBio && !derivandoEstudio) onCerrar?.();
      }}
    >
      <div
        className="bg-white dark:bg-night-card w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl border border-transparent dark:border-white/10 overflow-hidden max-h-[92vh] overflow-y-auto animate-sheet-up sm:animate-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 text-white flex items-center justify-between border-b-4 ${
            exitoAuto || exitoManual
              ? 'bg-emerald-700 border-emerald-400'
              : 'bg-petroleo dark:bg-[#0B2A34] border-ladrillo'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {exitoAuto || exitoManual ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-100 shrink-0" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-hueso shrink-0" />
            )}
            <h3 className="font-black text-sm sm:text-base truncate">
              {exitoAuto
                ? MENSAJE_EXITO_ANULACION_AUTO
                : exitoManual
                  ? MENSAJE_EXITO_ANULACION_MANUAL
                  : 'Anular factura'}
            </h3>
          </div>
          <button
            type="button"
            disabled={enviando || verificandoBio || derivandoEstudio}
            onClick={onCerrar}
            className="w-10 h-10 rounded-xl hover:bg-white/15 flex items-center justify-center transition shrink-0"
            aria-label="Cerrar ventana de anulación"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 pb-safe space-y-4 text-xs">
          {exitoAuto ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 space-y-1.5">
                <p className="text-sm font-black text-emerald-950 dark:text-emerald-200 tabular-nums">
                  Nota de Crédito C {exitoAuto.ncNumero}
                </p>
                <p className="text-emerald-900 dark:text-emerald-100 tabular-nums">
                  Anula la Factura C <strong>{factura.numeroComprobante}</strong> por{' '}
                  <strong>{formatARS(factura.importe || 0)}</strong>. Ya quedó en $ 0 en tus topes.
                </p>
                <p className="text-[11px] font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                  CAE: <strong>{exitoAuto.cae}</strong>
                  {exitoAuto.vtoCae ? ` · Vto.: ${formatFechaAR(exitoAuto.vtoCae)}` : ''}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!exitoAuto.blob || compartiendo}
                  onClick={handleCompartirNc}
                  className="min-h-[48px] py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold flex items-center justify-center gap-2 transition"
                >
                  {compartiendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>Enviar Nota de Crédito por WhatsApp</span>
                </button>
                <button
                  type="button"
                  disabled={!exitoAuto.blob || descargando}
                  onClick={handleDescargarNc}
                  className="min-h-[48px] py-3 rounded-2xl border-2 border-petroleo dark:border-white/20 text-petroleo dark:text-hueso hover:bg-petroleo-50 dark:hover:bg-white/5 disabled:opacity-50 font-extrabold flex items-center justify-center gap-2 transition"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar PDF</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onCerrar}
                className="w-full min-h-[44px] py-3 rounded-2xl bg-slate-100 dark:bg-night-elevated hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-slate-100 font-extrabold"
              >
                Listo, cerrar
              </button>
            </div>
          ) : exitoManual ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 space-y-1.5">
                <p className="text-sm font-black text-emerald-950 dark:text-emerald-200">
                  Anulación pedida (en proceso)
                </p>
                <p className="text-emerald-900 dark:text-emerald-100 leading-relaxed tabular-nums">
                  Ya enviamos el pedido al Estudio para anular la Factura C{' '}
                  <strong>{factura.numeroComprobante}</strong> por{' '}
                  <strong>{formatARS(factura.importe || 0)}</strong>. Te avisamos apenas salga la Nota de Crédito C.
                </p>
              </div>
              <button
                type="button"
                onClick={onCerrar}
                className="w-full min-h-[48px] py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold"
              >
                Entendido
              </button>
            </div>
          ) : (
            <>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-[13px] font-semibold">
                {MENSAJE_EXPLICACION_ANULAR_FACTURA}
              </p>

              {/* Resumen de la factura a anular */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-night-elevated border border-slate-200 dark:border-white/10 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">Factura a anular:</span>
                  <span className="font-mono font-black text-petroleo dark:text-hueso tabular-nums">
                    {factura.numeroComprobante || '-'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">Cliente:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 text-right truncate">
                    {factura.receptorNombre || 'Consumidor Final'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 font-semibold">Fecha:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                    {formatFechaAR(factura.fecha || getHoyISO())}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-white/10">
                  <span className="font-extrabold text-slate-700 dark:text-slate-200">Importe total:</span>
                  <span className="text-base font-black text-red-700 dark:text-red-400 tabular-nums">
                    {formatARS(factura.importe || 0)}
                  </span>
                </div>
              </div>

              {/* Motivo corto opcional */}
              <div className="space-y-2">
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
                  ¿Por qué la anulás? (opcional)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {MOTIVOS_ANULACION_RAPIDOS.map((chip) => {
                    const activo = motivoSeleccionado === chip;
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setMotivoSeleccionado(activo ? '' : chip)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-full text-[11px] font-bold border transition ${
                          activo
                            ? 'bg-petroleo text-white border-petroleo dark:bg-ladrillo dark:border-ladrillo'
                            : 'bg-white dark:bg-night-elevated text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-petroleo/40'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  maxLength={100}
                  value={motivoDetalle}
                  onChange={(e) => setMotivoDetalle(e.target.value)}
                  placeholder="Detalle breve (opcional)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-night-elevated text-slate-900 dark:text-slate-100 text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>

              {/* Mensaje de error / corte de red */}
              {errorEstado && (
                <div
                  className={`p-3.5 rounded-2xl border-2 space-y-2 ${
                    errorEstado.tipo === 'INCERTIDUMBRE_RED'
                      ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30 text-amber-950 dark:text-amber-200'
                      : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-900 dark:text-red-200'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-black text-xs">{errorEstado.titulo}</p>
                      <p className="text-[11px] leading-snug mt-0.5">
                        {errorEstado.mensajeUsuario}
                      </p>
                    </div>
                  </div>
                  {errorEstado.permitirDerivarEstudio && (
                    <button
                      type="button"
                      disabled={derivandoEstudio}
                      onClick={() => enviarAnulacionAlEstudio({ desdePlanB: true })}
                      className="w-full min-h-[44px] py-2.5 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-[11px] flex items-center justify-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>
                        {derivandoEstudio ? 'Enviando pedido...' : 'Pedir anulación al Estudio'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              <p className="text-[10px] text-slate-500 dark:text-slate-400 text-center">
                Anular una factura nunca descuenta de tu cupo mensual de facturas.
              </p>

              {/* Acciones */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={enviando || verificandoBio || derivandoEstudio}
                  onClick={onCerrar}
                  className="min-h-[48px] py-3 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-night-elevated text-slate-700 dark:text-slate-200 font-extrabold hover:bg-slate-50 dark:hover:bg-white/10"
                >
                  {errorEstado?.tipo === 'INCERTIDUMBRE_RED' ? 'Cerrar' : 'Cancelar'}
                </button>
                {errorEstado?.tipo !== 'INCERTIDUMBRE_RED' && (
                  esModoAutomatico || isDemo ? (
                    <button
                      type="button"
                      disabled={enviando || verificandoBio || derivandoEstudio}
                      onClick={emitirNcAutomatica}
                      className="min-h-[48px] py-3 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-extrabold shadow-md flex items-center justify-center gap-1.5"
                    >
                      {enviando || verificandoBio ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : !isDemo ? (
                        <Fingerprint className="w-4 h-4 shrink-0" />
                      ) : null}
                      <span>
                        {verificandoBio
                          ? 'Validando huella...'
                          : enviando
                            ? 'Anulando...'
                            : errorEstado?.permitirReintentoDirecto
                              ? 'Reintentar'
                              : 'Confirmar y anular'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={enviando || derivandoEstudio}
                      onClick={() => enviarAnulacionAlEstudio({ desdePlanB: false })}
                      className="min-h-[48px] py-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold shadow-md flex items-center justify-center gap-1.5"
                    >
                      {derivandoEstudio ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : null}
                      <span>
                        {derivandoEstudio ? 'Enviando...' : 'Pedir anulación al Estudio'}
                      </span>
                    </button>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
