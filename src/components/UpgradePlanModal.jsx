import React, { useEffect } from 'react';
import { Check, Crown, Lock, MessageCircle, Sparkles, X } from 'lucide-react';
import { ESTUDIO_INFO } from '../config.js';
import { cleanCUIT, formatCUIT } from '../utils/fiscalCalculations.js';

const COMPARATIVA_PLANES = [
  {
    codigo: 'BASICO',
    nombre: 'Plan Básico',
    resumen: '10 facturas / 15 gastos por mes · 10 clientes en agenda',
    destacados: ['Carga manual de comprobantes', 'Control mensual de Monotributo']
  },
  {
    codigo: 'PLUS',
    nombre: 'Plan Plus',
    resumen: '40 facturas / 60 gastos por mes · 50 clientes en agenda',
    destacados: ['Lectura automática con IA', 'Dictado por voz + Simulador + Reclamos WhatsApp']
  },
  {
    codigo: 'ELITE',
    nombre: 'Plan Elite',
    resumen: 'Facturas, gastos y agenda ilimitados',
    destacados: ['Todo lo de Plus', 'Presupuestos personalizados con tu marca y logo']
  }
];

export default function UpgradePlanModal({
  abierto = false,
  motivo = '',
  planActual = null,
  cliente = null,
  recursoBloqueado = '',
  onCerrar
}) {
  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCerrar?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, onCerrar]);

  if (!abierto) return null;

  const codigoActual = String(planActual?.codigo || cliente?.planInfo?.codigo || 'BASICO').toUpperCase();
  const nombrePlanActual = planActual?.nombre || cliente?.planInfo?.nombre || 'Plan Básico';
  const nombreCliente = String(cliente?.Cliente || cliente?.nombre || 'Cliente').trim();
  const cuitLimpio = cleanCUIT(cliente?.CUIT || '');
  const cuitFmt = cuitLimpio.length === 11 ? formatCUIT(cuitLimpio) : cuitLimpio || 'S/D';

  const textoWhatsapp = [
    `Hola ${ESTUDIO_INFO.nombreCorto}! Soy ${nombreCliente} (CUIT ${cuitFmt}).`,
    `Actualmente tengo ${nombrePlanActual} y quiero solicitar una mejora de plan en la App.`,
    recursoBloqueado ? `Motivo: ${recursoBloqueado}.` : motivo ? `Motivo: ${motivo}.` : ''
  ]
    .filter(Boolean)
    .join(' ');

  const telEstudio = String(ESTUDIO_INFO.whatsappContacto || '').replace(/\D/g, '');
  const urlWhatsapp = telEstudio
    ? `https://wa.me/${telEstudio}?text=${encodeURIComponent(textoWhatsapp)}`
    : `https://wa.me/?text=${encodeURIComponent(textoWhatsapp)}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => onCerrar?.()}
    >
      <div
        className="bg-white w-full max-w-md lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-hueso" />
            </div>
            <div className="min-w-0">
              <h4 className="font-extrabold text-sm leading-tight truncate">
                Mejorá tu plan en {ESTUDIO_INFO.nombreCorto}
              </h4>
              <p className="text-[11px] text-white/80">Plan actual: {nombrePlanActual}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onCerrar?.()}
            className="p-1.5 rounded-xl hover:bg-white/15 shrink-0"
            aria-label="Cerrar modal de mejora de plan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-amber-950">
            <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-extrabold text-xs">Función o cupo mensual alcanzado</p>
              <p className="text-[11px] leading-relaxed">
                {motivo ||
                  'Esta funcionalidad o límite mensual corresponde a un plan superior. Solicitá el cambio al estudio y se activa al instante.'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-ladrillo" />
              Comparativa de planes
            </p>
            {COMPARATIVA_PLANES.map((plan) => {
              const esActual = plan.codigo === codigoActual;
              return (
                <div
                  key={plan.codigo}
                  className={`rounded-2xl border p-3 space-y-1.5 ${
                    esActual
                      ? 'bg-petroleo-50/70 border-petroleo/40'
                      : plan.codigo === 'ELITE'
                        ? 'bg-hueso/40 border-hueso-border'
                        : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-petroleo text-xs">{plan.nombre}</span>
                    {esActual && (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-petroleo text-white">
                        Tu plan actual
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-700">{plan.resumen}</p>
                  <ul className="space-y-0.5">
                    {plan.destacados.map((item) => (
                      <li key={item} className="text-[11px] text-slate-600 flex items-center gap-1.5">
                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2 shrink-0">
          <a
            href={urlWhatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>Solicitar mejora de plan por WhatsApp</span>
          </a>
          <button
            type="button"
            onClick={() => onCerrar?.()}
            className="w-full py-2.5 rounded-xl text-slate-600 font-bold text-xs hover:bg-slate-200/60 transition"
          >
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}
