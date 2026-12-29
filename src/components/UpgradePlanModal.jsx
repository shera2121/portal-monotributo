import React, { useEffect } from 'react';
import { Check, Crown, Lock, MessageCircle, Sparkles, X } from 'lucide-react';
import { ESTUDIO_INFO } from '../config.js';
import { cleanCUIT, formatCUIT } from '../utils/fiscalCalculations.js';
import {
  formatARSPlan,
  normalizePlanCode,
  normalizeQuotaLimit,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../utils/planFeatures.js';

function formatearCupo(val, singular, plural, textoCero = null) {
  const norm = normalizeQuotaLimit(val);
  if (norm === null) {
    return plural === 'facturas ARCA' ? 'Fact. ilimitadas' : `${plural} ilimitados`;
  }
  if (norm === 0) {
    return textoCero || `Sin ${plural}`;
  }
  return `Hasta ${norm} ${norm === 1 ? singular : plural}`;
}

export function buildPlanBulletsDynamic(plan) {
  const bullets = [];
  const uMax = Math.max(1, Number(plan.maxUnidadesExplotacion || 1));
  bullets.push(
    uMax === 1
      ? 'Hasta 1 unidad de explotación'
      : `Hasta ${uMax} unidades de explotación`
  );
  bullets.push(
    `${formatearCupo(plan.maxFacturasMes, 'factura ARCA', 'facturas ARCA')}/mes · ${formatearCupo(plan.maxGastosMes, 'gasto OCR', 'gastos OCR', 'Sin gastos OCR')}`
  );
  bullets.push(
    `${formatearCupo(plan.maxExtractosMes, 'extracto Banco/MP', 'extractos Banco/MP', 'Sin extractos Banco/MP')}/mes`
  );

  const modulos = [];
  if (plan.habilitaMercadoPago) modulos.push('Mercado Pago');
  if (plan.habilitaLecturaIaGastos) modulos.push('Lectura IA');
  if (plan.habilitaDictadoVoz) modulos.push('Dictado voz');
  if (plan.habilitaSimuladorFacturacion) modulos.push('Simulador');
  if (plan.habilitaCuadernoCaja) modulos.push('Cuaderno Caja');
  if (plan.habilitaDisenoFactura) {
    modulos.push('Presupuestos PDF y diseño');
  } else if (plan.habilitaPresupuestosPdf) {
    modulos.push('Presupuestos PDF');
  }
  if (plan.habilitaEvaluadorPrestamos) modulos.push('Evaluador CFT');
  if (plan.habilitaGastosFijos) modulos.push('Gastos Fijos');
  if (plan.habilitaInformeMensual) modulos.push('Informe mensual');
  if (modulos.length > 0) {
    bullets.push(`Incluye: ${modulos.join(', ')}`);
  }

  const prioridadTxt = plan.etiquetaPrioridad || plan.prioridadConsulta || 'Estándar';
  const canalesLista = Array.isArray(plan.canalesConsulta)
    ? plan.canalesConsulta.map((c) => String(c || '').trim()).filter(Boolean).join(' · ')
    : String(plan.canalesConsulta || '').trim();
  const canalesTxt = canalesLista ? ` (${canalesLista})` : '';
  bullets.push(`Atención: ${prioridadTxt}${canalesTxt}`);
  return bullets;
}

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

  const planCfgActual = resolvePlanConfig(planActual || cliente);
  const codigoActual = normalizePlanCode(planActual?.codigo || planCfgActual.codigoPlan, 'BASICO');
  const nombrePlanActual = planActual?.nombre || planCfgActual.nombreVisible || 'Plan Esencial';
  const planesComparativa = resolvePlanesComparativa({ cliente, planInfo: planActual });
  const nombreCliente = String(cliente?.Cliente || cliente?.nombre || 'Cliente').trim();
  const cuitLimpio = cleanCUIT(cliente?.CUIT || '');
  const cuitFmt = cuitLimpio.length === 11 ? formatCUIT(cuitLimpio) : cuitLimpio || 'S/D';

  const textoWhatsapp = [
    `Hola ${ESTUDIO_INFO.nombreCorto}! Soy ${nombreCliente} (CUIT ${cuitFmt}).`,
    `Actualmente tengo ${nombrePlanActual} y quiero solicitar un cambio de plan en la App.`,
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
                Planes Monotributo · {ESTUDIO_INFO.nombreCorto}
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
          {motivo && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-amber-950">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-extrabold text-xs">Funcionalidad o cupo mensual del plan</p>
                <p className="text-[11px] leading-relaxed">{motivo}</p>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-ladrillo" />
              Comparativa vigente de planes Monotributo
            </p>
            {planesComparativa.map((plan) => {
              const esActual = plan.codigoPlan === codigoActual;
              const bullets =
                Array.isArray(plan.bullets) && plan.bullets.length > 0
                  ? plan.bullets
                  : buildPlanBulletsDynamic(plan);
              return (
                <div
                  key={plan.codigoPlan}
                  className={`rounded-2xl border p-3.5 space-y-1.5 ${
                    esActual
                      ? 'bg-petroleo-50/70 border-petroleo/40'
                      : plan.codigoPlan === 'ELITE'
                        ? 'bg-hueso/40 border-hueso-border'
                        : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-black text-petroleo text-xs">{plan.nombreVisible}</span>
                      {plan.badgeDestacado && (
                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-ladrillo/15 text-ladrillo border border-ladrillo/30">
                          {plan.badgeDestacado}
                        </span>
                      )}
                      {esActual && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-petroleo text-white">
                          Tu plan actual
                        </span>
                      )}
                    </div>
                    <strong className="text-xs font-black text-petroleo tabular-nums">
                      {formatARSPlan(plan.honorarioMensualArs)}
                    </strong>
                  </div>

                  {plan.descripcionCorta && (
                    <p className="text-[11px] font-semibold text-slate-700">{plan.descripcionCorta}</p>
                  )}

                  <ul className="space-y-0.5 pt-0.5">
                    {bullets.map((item) => (
                      <li key={item} className="text-[11px] text-slate-600 flex items-center gap-1.5">
                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  {plan.notaServiciosExtra && (
                    <p className="text-[10px] font-semibold text-petroleo/90 bg-white/80 rounded-xl px-2.5 py-1.5 border border-slate-200/70">
                      {plan.notaServiciosExtra}
                    </p>
                  )}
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
