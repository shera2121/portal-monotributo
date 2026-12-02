import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  Shield,
  ShieldOff,
  X
} from 'lucide-react';
import { formatCUIT } from '../utils/fiscalCalculations.js';
import {
  ESTUDIO_LEGAL_META,
  VERSION_TERMINOS_VIGENTE,
  detectarCanalDispositivo
} from '../utils/consentimiento.js';
import { descargarBlob, generarPdfResumenBlob } from '../utils/documentHelpers.js';

export default function LegalPrivacidadCard({
  cliente,
  consentimiento,
  onRevocarConsentimiento,
  onVerPolitica,
  onToast,
  compacto = false
}) {
  const [modalRevocar, setModalRevocar] = useState(false);
  const [confirmacionEscrita, setConfirmacionEscrita] = useState(false);
  const [revocando, setRevocando] = useState(false);
  const [errorRevocar, setErrorRevocar] = useState('');

  const versionMostrar = consentimiento?.versionAceptada || VERSION_TERMINOS_VIGENTE;
  const fechaAceptacion = consentimiento?.fechaAceptacion || 'Registrada en estudio';
  const pdfUrl = consentimiento?.pdfUrl || '';

  const handleDescargarAcuerdo = () => {
    if (pdfUrl && /^https?:\/\//i.test(pdfUrl) && !pdfUrl.includes('/demo-')) {
      window.open(pdfUrl, '_blank', 'noopener,noreferrer');
      onToast?.('Abriendo tu Acuerdo Legal Firmado v2.1 en PDF...');
      return;
    }

    // Respaldo PDF local en modo demo o si aún no viajó el link de Drive
    const blob = generarPdfResumenBlob({
      titulo: `ACUERDO LEGAL Y PRIVACIDAD — VERSION ${versionMostrar}`,
      subtitulo: `Titular: ${cliente?.Cliente || 'Contribuyente'}`,
      lineas: [
        { etiqueta: 'CUIT', valor: formatCUIT(cliente?.CUIT || '') },
        { etiqueta: 'Estado', valor: `Vigente - Version ${versionMostrar}` },
        { etiqueta: 'Fecha de Aceptacion', valor: fechaAceptacion },
        {
          etiqueta: 'Documentos',
          valor: `Terminos v${versionMostrar} + Privacidad Ley 25.326 + Autorizacion Automatizada`
        },
        { etiqueta: 'Responsable', valor: `${ESTUDIO_LEGAL_META.responsable} (CUIT ${ESTUDIO_LEGAL_META.cuit})` },
        { etiqueta: 'Correo de contacto', valor: ESTUDIO_LEGAL_META.correo }
      ],
      pie: 'Copia de constancia de consentimiento electronico - GR Servicios Contables'
    });
    descargarBlob(
      blob,
      `Acuerdo_Legal_v${versionMostrar}_${String(cliente?.CUIT || '').replace(/\D/g, '')}.pdf`
    );
    onToast?.('Constancia de Acuerdo Legal v2.1 descargada en PDF.');
  };

  const handleConfirmarRevocacion = async () => {
    if (!confirmacionEscrita || revocando) return;
    setErrorRevocar('');
    setRevocando(true);
    try {
      const { canal, userAgent } = detectarCanalDispositivo();
      await onRevocarConsentimiento?.({
        canal,
        userAgent,
        motivo: 'Revocación voluntaria desde Perfil / Legal y Privacidad'
      });
      setModalRevocar(false);
      setConfirmacionEscrita(false);
    } catch (err) {
      setErrorRevocar(err?.message || 'No se pudo registrar la revocación. Intentá nuevamente.');
    } finally {
      setRevocando(false);
    }
  };

  return (
    <>
      <section
        className={`bg-white rounded-3xl shadow-sm border border-slate-200/80 ${
          compacto ? 'p-4' : 'p-4 sm:p-5'
        } space-y-3.5`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0F4C5C]/10 text-[#0F4C5C] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-black text-[#0F4C5C] leading-tight">
                Legal y Privacidad
              </h4>
              <p className="text-[11px] text-slate-500">
                Términos, Ley 25.326 y Autorización Automatizada
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            <span>Vigente — Versión {versionMostrar}</span>
          </span>
        </div>

        <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-3 space-y-1 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-semibold">Estado:</span>
            <strong className="text-emerald-800 font-extrabold">
              Vigente — Versión {versionMostrar}
            </strong>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-semibold">Fecha de aceptación:</span>
            <strong className="text-slate-800 font-bold text-right">{fechaAceptacion}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDescargarAcuerdo}
            className="w-full py-3 px-3.5 rounded-2xl bg-[#0F4C5C] hover:bg-[#0B3B47] text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <Download className="w-4 h-4 text-[#FBF8CC] shrink-0" />
            <span>Descargar mi Acuerdo Firmado (PDF)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setErrorRevocar('');
              setConfirmacionEscrita(false);
              setModalRevocar(true);
            }}
            className="w-full py-3 px-3.5 rounded-2xl bg-white hover:bg-red-50 text-red-700 border border-red-200 font-extrabold text-xs flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
          >
            <ShieldOff className="w-4 h-4 shrink-0" />
            <span>Revocar consentimiento</span>
          </button>
        </div>

        {onVerPolitica && (
          <div className="text-right">
            <button
              type="button"
              onClick={onVerPolitica}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F4C5C] hover:text-[#E36414] underline"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Consultar texto completo de privacidad</span>
            </button>
          </div>
        )}
      </section>

      {/* Modal de Doble Confirmación para Revocar Consentimiento */}
      {modalRevocar && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#0F4C5C] text-white px-5 py-4 flex items-center justify-between gap-2 border-b-4 border-[#E36414]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#FBF8CC]" />
                <h4 className="font-black text-sm sm:text-base">Revocar consentimiento v{versionMostrar}</h4>
              </div>
              <button
                type="button"
                disabled={revocando}
                onClick={() => setModalRevocar(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-700 leading-relaxed">
              <div className="p-3.5 rounded-2xl bg-[#FBF8CC] border border-[#E36414]/50 space-y-1.5">
                <p className="font-black text-[#0F4C5C]">
                  Antes de confirmar, tené en cuenta:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-slate-800">
                  <li>
                    <strong>Seguirás contando con tu servicio contable:</strong> podés continuar
                    operando por correo electrónico ({ESTUDIO_LEGAL_META.correo}) o atención
                    presencial sin perder tu atención profesional.
                  </li>
                  <li>
                    <strong>Aviso inmediato al estudio:</strong> se registrará tu revocación en el
                    historial legal y se notificará en el acto a GR Estudio Impositivo Digital para
                    pasar tu gestión a modalidad manual.
                  </li>
                  <li>
                    <strong>Delegaciones oficiales en ARCA:</strong> las delegaciones de servicios
                    ante ARCA deben revocarse adicionalmente desde el portal oficial de ARCA con tu
                    Clave Fiscal.
                  </li>
                </ul>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-red-50/70 border border-red-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmacionEscrita}
                  onChange={(e) => setConfirmacionEscrita(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-red-600 shrink-0 cursor-pointer"
                />
                <span className="font-bold text-red-900 leading-snug">
                  Confirmo que deseo revocar mi consentimiento para el uso de la App Android /
                  Portal de Autogestión (se cerrará el acceso a las funciones automatizadas).
                </span>
              </label>

              {errorRevocar && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 font-bold">
                  {errorRevocar}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={revocando}
                  onClick={() => setModalRevocar(false)}
                  className="py-3 rounded-2xl border border-slate-300 text-slate-700 font-extrabold text-xs hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!confirmacionEscrita || revocando}
                  onClick={handleConfirmarRevocacion}
                  className="py-3 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-extrabold text-xs shadow-sm"
                >
                  {revocando ? 'Revocando...' : 'Sí, revocar consentimiento'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
