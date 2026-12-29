import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ImagePlus,
  Lock,
  Palette,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  COLORES_MARCA_CLIENTE,
  CONDICIONES_IVA_OPCIONES,
  ESTILOS_PLANTILLA,
  hexARgb,
  normalizarEstiloPlantilla,
  obtenerTextoContrasteHex,
  redimensionarLogoCliente
} from '../utils/marcaDiseno.js';
import {
  FORMATO_COMPROBANTE,
  guardarPreferenciaFormatoComprobante,
  leerPreferenciaFormatoComprobante
} from '../utils/comprobanteTicket.js';
import LoadingOverlay from './LoadingOverlay.jsx';

function hexToRgba(hex, alpha = 0.08) {
  const [r, g, b] = hexARgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function MiniPreviewComprobante({ diseno, cliente, modoVista = 'factura' }) {
  const color = /^#[0-9a-fA-F]{6}$/.test(String(diseno.colorPrincipal || ''))
    ? diseno.colorPrincipal
    : '#0F4C5C';
  const textoSobreMarca = obtenerTextoContrasteHex(color);
  const textoMarcaSobreBlanco = textoSobreMarca === '#111827' ? '#111827' : color;
  const tintaSuave = hexToRgba(color, 0.09);
  const bordeSuave = hexToRgba(color, 0.28);
  const estilo = normalizarEstiloPlantilla(diseno.estilo);
  const esPresupuesto = modoVista === 'presupuesto';
  const nombre =
    diseno.nombreComercial || cliente?.NombreFantasia || cliente?.Cliente || 'Tu Marca';
  const labelEstilo =
    estilo === 'moderno' ? 'Moderno' : estilo === 'minimalista' ? 'Minimalista' : 'Clásico';

  if (estilo === 'moderno') {
    return (
      <div
        data-testid="preview-comprobante"
        data-paper-preview="true"
        data-estilo="moderno"
        className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm"
      >
        {/* Banda superior sólida a todo lo ancho */}
        <div
          className="px-3.5 pt-2 pb-3 space-y-2"
          style={{ backgroundColor: color, color: textoSobreMarca }}
        >
          <p className="text-[7px] font-black tracking-[0.2em] text-center opacity-90">
            {esPresupuesto ? 'PRESUPUESTO COMERCIAL' : 'ORIGINAL'} · {labelEstilo.toUpperCase()}
          </p>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-0.5">
              {diseno.logoDataUrl ? (
                <div className="inline-flex bg-white/95 rounded-md p-0.5">
                  <img
                    src={diseno.logoDataUrl}
                    alt="Vista previa logotipo"
                    className="h-6 max-w-[92px] object-contain"
                  />
                </div>
              ) : (
                <div
                  className="inline-flex items-center px-2 py-0.5 rounded text-[7px] font-black border border-white/35"
                  style={{ backgroundColor: 'rgba(255,255,255,0.16)', color: textoSobreMarca }}
                >
                  SIN LOGO
                </div>
              )}
              <p className="text-xs font-black truncate">{nombre}</p>
              <p className="text-[8.5px] opacity-85 truncate">
                {diseno.condicionIva || 'Responsable Monotributo'}
              </p>
            </div>

            {/* Insignia blanca limpia sobre banda sólida */}
            <div className="w-8 h-9 rounded-lg bg-white text-slate-900 shadow-sm flex flex-col items-center justify-center shrink-0 font-black">
              <span className="text-sm leading-none" style={{ color: textoMarcaSobreBlanco }}>
                {esPresupuesto ? 'X' : 'C'}
              </span>
              <span className="text-[5.2px] leading-none mt-0.5 text-slate-600">
                {esPresupuesto ? 'NO FISCAL' : 'COD. 011'}
              </span>
            </div>

            <div className="flex-1 text-right min-w-0">
              <p className="text-[9.5px] font-black leading-tight">
                {esPresupuesto ? 'PRESUPUESTO' : 'FACTURA C'}
              </p>
              <p className="text-[8px] font-mono opacity-90">
                {esPresupuesto ? 'P-0001-00000001' : '00003-00000001'}
              </p>
            </div>
          </div>
        </div>

        <div className="p-3.5 space-y-2.5">
          {esPresupuesto && (
            <div className="rounded-lg bg-amber-50 border border-amber-300 px-2 py-1 text-center text-[8px] font-extrabold text-amber-900">
              Documento no válido como factura
            </div>
          )}

          {/* Tarjeta suave teñida con el color de marca para receptor */}
          <div
            className="rounded-xl px-2.5 py-2 border"
            style={{ backgroundColor: tintaSuave, borderColor: bordeSuave }}
          >
            <p className="text-[7px] font-black uppercase" style={{ color: textoMarcaSobreBlanco }}>
              {esPresupuesto ? 'Cliente' : 'Receptor'}
            </p>
            <p className="text-[9px] font-bold text-slate-800">Consumidor Final</p>
          </div>

          {/* Tabla moderna con cabecera rellena */}
          <div className="space-y-1">
            <div
              className="h-4.5 py-1 rounded-md px-2 flex items-center justify-between text-[7px] font-extrabold"
              style={{ backgroundColor: color, color: textoSobreMarca }}
            >
              <span>DESCRIPCIÓN</span>
              <span>SUBTOTAL</span>
            </div>
            <div className="h-2.5 rounded px-2" style={{ backgroundColor: tintaSuave }} />
            <div className="h-2 bg-slate-100 rounded w-3/4" />
          </div>

          {/* Total destacado con relleno sólido de marca */}
          <div className="flex justify-end">
            <div
              className="rounded-xl px-3 py-1.5 min-w-[116px] flex items-center justify-between gap-2 font-black"
              style={{ backgroundColor: color, color: textoSobreMarca }}
            >
              <span className="text-[7px] opacity-90">TOTAL</span>
              <span className="text-[11px] tabular-nums">$ 30.000</span>
            </div>
          </div>

          {!esPresupuesto && (
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div className="w-6 h-6 rounded bg-white border border-slate-300 flex items-center justify-center text-[5.5px] font-black text-slate-600 shrink-0">
                QR
              </div>
              <div className="flex-1 min-w-0 text-[6.8px] text-slate-600 leading-tight">
                <p className="font-extrabold text-slate-800">ARCA · QR RG 4892</p>
                <p className="font-mono">CAE: 76012345678901</p>
              </div>
            </div>
          )}

          {diseno.pieComercial && (
            <p className="text-center text-[8px] italic text-slate-500 truncate">
              {diseno.pieComercial}
            </p>
          )}
        </div>
        <div className="h-2 w-full" style={{ backgroundColor: color }} />
      </div>
    );
  }

  if (estilo === 'minimalista') {
    return (
      <div
        data-testid="preview-comprobante"
        data-paper-preview="true"
        data-estilo="minimalista"
        className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm"
      >
        <div className="h-1 w-full" style={{ backgroundColor: color }} />
        <div className="p-4 space-y-3">
          {/* Encabezado aireado con acento vertical izquierdo, sin cajas */}
          <div className="flex items-start justify-between gap-2 pl-2.5 border-l-2" style={{ borderColor: color }}>
            <div className="min-w-0 flex-1 space-y-0.5">
              {diseno.logoDataUrl ? (
                <img
                  src={diseno.logoDataUrl}
                  alt="Vista previa logotipo"
                  className="h-7 max-w-[100px] object-contain"
                />
              ) : (
                <p className="text-[7px] font-extrabold uppercase tracking-widest text-slate-400">
                  {labelEstilo}
                </p>
              )}
              <p className="text-xs font-black text-slate-900 truncate">{nombre}</p>
              <p className="text-[8.5px] text-slate-500 truncate">
                {diseno.condicionIva || 'Responsable Monotributo'}
              </p>
            </div>
            <div className="text-right shrink-0 space-y-0.5">
              <p className="text-[7px] font-bold tracking-[0.18em] text-slate-400">
                {esPresupuesto ? 'NO FISCAL · X' : 'ORIGINAL · C · COD. 011'}
              </p>
              <p className="text-[10px] font-black text-slate-900 leading-tight">
                {esPresupuesto ? 'PRESUPUESTO' : 'FACTURA C'}
              </p>
              <p className="text-[8.5px] font-mono font-bold" style={{ color: textoMarcaSobreBlanco }}>
                {esPresupuesto ? 'P-0001-00000001' : '00003-00000001'}
              </p>
            </div>
          </div>

          {esPresupuesto && (
            <p className="text-center text-[8px] font-bold text-amber-800 border-y border-amber-200 py-1">
              Documento no válido como factura
            </p>
          )}

          {/* Receptor abierto sin caja */}
          <div className="pl-2 border-l border-slate-300 space-y-0.5">
            <p className="text-[6.8px] font-bold uppercase tracking-wider text-slate-400">
              {esPresupuesto ? 'Para' : 'Receptor'}
            </p>
            <p className="text-[9px] font-semibold text-slate-800">Consumidor Final</p>
          </div>

          {/* Tabla sin caja ni barra oscura, solo línea inferior fina */}
          <div className="space-y-1.5">
            <div
              className="pb-1 flex items-center justify-between text-[7px] font-extrabold tracking-wider border-b"
              style={{ borderColor: color, color: textoMarcaSobreBlanco }}
            >
              <span>DESCRIPCIÓN</span>
              <span>SUBTOTAL</span>
            </div>
            <div className="h-2 bg-slate-100/90 rounded w-full" />
            <div className="border-b border-slate-100" />
            <div className="h-2 bg-slate-100/90 rounded w-2/3" />
          </div>

          {/* Total limpio alineado a la derecha, sin relleno */}
          <div className="flex justify-end pt-1">
            <div className="border-t-2 pt-1 text-right min-w-[100px]" style={{ borderColor: color }}>
              <p className="text-[6.5px] font-bold uppercase tracking-widest text-slate-400">
                Total
              </p>
              <p
                className="text-xs font-black tabular-nums leading-tight"
                style={{ color: textoMarcaSobreBlanco }}
              >
                $ 30.000
              </p>
            </div>
          </div>

          {!esPresupuesto && (
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
              <div className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center text-[5.5px] font-bold text-slate-500 shrink-0">
                QR
              </div>
              <div className="flex-1 min-w-0 text-[6.8px] text-slate-500 leading-tight">
                <p className="font-bold text-slate-700">ARCA · QR RG 4892</p>
                <p className="font-mono">CAE: 76012345678901</p>
              </div>
            </div>
          )}

          {diseno.pieComercial && (
            <p className="text-center text-[8px] italic text-slate-400 truncate">
              {diseno.pieComercial}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Estilo CLÁSICO: blanco sobrio, recuadros y bordes finos formales en gris/negro
  return (
    <div
      data-testid="preview-comprobante"
      data-paper-preview="true"
      data-estilo="clasico"
      className="rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-sm"
    >
      <div className="h-1 w-full" style={{ backgroundColor: color }} />
      <div className="p-3 space-y-2">
        {!esPresupuesto && (
          <p className="text-[7px] font-extrabold text-slate-600 text-center tracking-[0.2em]">
            ORIGINAL · {labelEstilo.toUpperCase()}
          </p>
        )}

        {/* Cabecera formal con recuadros finos */}
        <div className="border border-slate-400 rounded-md grid grid-cols-[1fr_auto_1fr] items-stretch overflow-hidden">
          <div className="p-2 min-w-0 space-y-0.5">
            {diseno.logoDataUrl ? (
              <img
                src={diseno.logoDataUrl}
                alt="Vista previa logotipo"
                className="h-6 max-w-[90px] object-contain"
              />
            ) : (
              <div className="inline-flex items-center px-1.5 py-0.5 border border-slate-400 rounded text-[7px] font-bold text-slate-600">
                SIN LOGO
              </div>
            )}
            <p className="text-[10px] font-black text-slate-900 truncate">{nombre}</p>
            <p className="text-[8px] text-slate-600 truncate">
              {diseno.condicionIva || 'Responsable Monotributo'}
            </p>
          </div>

          <div className="w-9 border-x border-slate-400 bg-white flex flex-col items-center justify-center shrink-0 font-black">
            <span className="text-sm leading-none text-slate-900">
              {esPresupuesto ? 'X' : 'C'}
            </span>
            <span className="text-[5.2px] leading-none mt-0.5 text-slate-700">
              {esPresupuesto ? 'NO FISCAL' : 'COD. 011'}
            </span>
          </div>

          <div className="p-2 text-right min-w-0 bg-slate-50/60">
            <p className="text-[9px] font-black leading-tight" style={{ color: textoMarcaSobreBlanco }}>
              {esPresupuesto ? 'PRESUPUESTO' : 'FACTURA C'}
            </p>
            <p className="text-[7.5px] font-mono text-slate-800">
              {esPresupuesto ? 'P-0001-00000001' : '00003-00000001'}
            </p>
          </div>
        </div>

        {esPresupuesto && (
          <div className="rounded bg-amber-50 border border-amber-300 px-2 py-1 text-center text-[8px] font-extrabold text-amber-900">
            Documento no válido como factura
          </div>
        )}

        {/* Receptor con recuadro blanco y borde gris formal */}
        <div className="border border-slate-300 rounded-md px-2.5 py-1.5 bg-white">
          <p className="text-[6.8px] font-extrabold uppercase text-slate-500">
            {esPresupuesto ? 'Datos del cliente' : 'Datos del receptor'}
          </p>
          <p className="text-[8.5px] font-bold text-slate-900">Consumidor Final</p>
        </div>

        {/* Tabla clásica con encabezado gris formal y bordes finos */}
        <div className="border border-slate-300 rounded-md overflow-hidden">
          <div className="bg-slate-100 border-b border-slate-300 px-2 py-1 flex items-center justify-between text-[7px] font-black text-slate-800">
            <span>DESCRIPCIÓN</span>
            <span>SUBTOTAL</span>
          </div>
          <div className="p-2 space-y-1.5 bg-white">
            <div className="h-2 bg-slate-100 rounded w-full" />
            <div className="h-2 bg-slate-100 rounded w-3/4" />
          </div>
        </div>

        {/* Total formal blanco con borde oscuro y cifra en color de marca */}
        <div className="flex justify-end">
          <div className="border border-slate-500 bg-slate-50 rounded-md px-2.5 py-1.5 min-w-[116px] flex items-center justify-between gap-2">
            <span className="text-[7px] font-extrabold text-slate-700">TOTAL</span>
            <span
              className="text-[11px] font-black tabular-nums"
              style={{ color: textoMarcaSobreBlanco }}
            >
              $ 30.000
            </span>
          </div>
        </div>

        {!esPresupuesto && (
          <div className="px-2.5 py-1.5 rounded-md bg-white border border-slate-300 flex items-center justify-between gap-2">
            <div className="w-6 h-6 rounded bg-slate-50 border border-slate-400 flex items-center justify-center text-[5.5px] font-black text-slate-700 shrink-0">
              QR
            </div>
            <div className="flex-1 min-w-0 text-[6.8px] text-slate-700 leading-tight">
              <p className="font-extrabold text-slate-900">ARCA · QR RG 4892</p>
              <p className="font-mono">CAE: 76012345678901</p>
            </div>
          </div>
        )}

        {diseno.pieComercial && (
          <p className="text-center text-[8px] italic text-slate-500 truncate">
            {diseno.pieComercial}
          </p>
        )}
      </div>
    </div>
  );
}

export default function MarcaDisenoModal({
  abierto,
  cliente,
  disenoInicial,
  permiteDisenoFactura = true,
  minPlanDiseno = null,
  onAbrirUpgradePlan = null,
  onGuardar,
  onCerrar
}) {
  const inputLogoRef = useRef(null);
  const [borrador, setBorrador] = useState(() => ({
    ...disenoInicial,
    estilo: normalizarEstiloPlantilla(disenoInicial?.estilo)
  }));
  const [modoPreview, setModoPreview] = useState('factura');
  const [prefFormato, setPrefFormato] = useState(() =>
    leerPreferenciaFormatoComprobante(cliente?.CUIT)
  );
  const [procesandoLogo, setProcesandoLogo] = useState(false);
  const [errorLogo, setErrorLogo] = useState('');

  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCerrar?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, onCerrar]);

  if (!abierto) return null;

  const textoContrasteActual = obtenerTextoContrasteHex(borrador.colorPrincipal || '#0F4C5C');

  const handleSubirLogo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorLogo('');
    setProcesandoLogo(true);
    try {
      const { dataUrl } = await redimensionarLogoCliente(file, 320);
      setBorrador((prev) => ({ ...prev, logoDataUrl: dataUrl }));
    } catch (err) {
      setErrorLogo(err?.message || 'No se pudo procesar el logotipo.');
    } finally {
      setProcesandoLogo(false);
      if (inputLogoRef.current) inputLogoRef.current.value = '';
    }
  };

  const handleGuardar = (e) => {
    e.preventDefault();
    if (!permiteDisenoFactura) {
      onCerrar?.();
      onAbrirUpgradePlan?.({
        motivo: `Poné tu logo y colores en facturas y presupuestos · ${
          minPlanDiseno?.label || 'Disponible en planes superiores'
        }.`,
        recursoBloqueado: 'Diseño personalizado de comprobantes'
      });
      return;
    }
    guardarPreferenciaFormatoComprobante(cliente?.CUIT, prefFormato);
    onGuardar?.({
      ...borrador,
      estilo: normalizarEstiloPlantilla(borrador.estilo)
    });
    onCerrar?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onCerrar}
    >
      <LoadingOverlay visible={procesandoLogo} message="Optimizando logotipo..." />
      <div
        className="bg-white w-full max-w-lg lg:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-20 bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo">
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className="w-5 h-5 text-hueso shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black leading-tight truncate">
                Personalizar diseño de mis comprobantes
              </h3>
              <p className="text-[11px] text-petroleo-100">
                Tu logo y colores en Presupuestos, Factura C y Nota de Crédito C
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="p-1.5 rounded-xl hover:bg-white/15 transition shrink-0"
            aria-label="Cerrar personalización de diseño"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleGuardar} className="p-5 space-y-5">
          {!permiteDisenoFactura && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 flex items-start gap-2.5 text-xs text-amber-950">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-extrabold">
                  Vista previa habilitada · Poné tu logo y colores ({minPlanDiseno?.label || 'plan superior'})
                </p>
                <p className="text-[11px] text-amber-900 leading-snug">
                  Mientras tanto, tus facturas y presupuestos siguen saliendo normalmente con el diseño Clásico estándar.
                </p>
              </div>
            </div>
          )}

          {/* 1. VISTA PREVIA EN VIVO (Factura / Presupuesto) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-petroleo flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-ladrillo" />
                Vista previa en vivo
              </span>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setModoPreview('factura')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition ${
                    modoPreview === 'factura'
                      ? 'bg-white text-petroleo shadow-sm'
                      : 'text-slate-600 hover:text-petroleo'
                  }`}
                >
                  Ver como Factura
                </button>
                <button
                  type="button"
                  onClick={() => setModoPreview('presupuesto')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition ${
                    modoPreview === 'presupuesto'
                      ? 'bg-white text-petroleo shadow-sm'
                      : 'text-slate-600 hover:text-petroleo'
                  }`}
                >
                  Ver como Presupuesto
                </button>
              </div>
            </div>
            <MiniPreviewComprobante
              diseno={borrador}
              cliente={cliente}
              modoVista={modoPreview}
            />
          </div>

          {/* 2. LOGOTIPO (max 320px ancho) */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-petroleo uppercase tracking-wide">
              1. Tu logo (PNG / JPG — se ajusta solo a 320px)
            </label>
            <input
              ref={inputLogoRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleSubirLogo}
              className="hidden"
            />
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200">
              {borrador.logoDataUrl ? (
                <img
                  src={borrador.logoDataUrl}
                  alt="Logo cargado"
                  className="w-16 h-12 object-contain rounded-xl bg-white border border-slate-200 p-1 shrink-0"
                />
              ) : (
                <div className="w-16 h-12 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
                  <ImagePlus className="w-5 h-5" />
                </div>
              )}

              <div className="flex-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={procesandoLogo}
                  onClick={() => inputLogoRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-petroleo hover:bg-petroleo-dark disabled:opacity-60 text-white text-xs font-extrabold transition"
                >
                  {procesandoLogo
                    ? 'Optimizando...'
                    : borrador.logoDataUrl
                      ? 'Cambiar logo'
                      : 'Subir logo'}
                </button>
                {borrador.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setBorrador((prev) => ({ ...prev, logoDataUrl: '' }))}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-extrabold transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Quitar logo</span>
                  </button>
                )}
              </div>
            </div>
            {errorLogo && (
              <p className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorLogo}</span>
              </p>
            )}
          </div>

          {/* 3. 3 PLANTILLAS LIMPIAS */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-petroleo uppercase tracking-wide">
              2. Elegí un estilo
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {ESTILOS_PLANTILLA.map((est) => {
                const activo = normalizarEstiloPlantilla(borrador.estilo) === est.id;
                return (
                  <button
                    key={est.id}
                    type="button"
                    onClick={() => setBorrador((prev) => ({ ...prev, estilo: est.id }))}
                    className={`p-3 rounded-2xl border-2 text-left transition space-y-1 ${
                      activo
                        ? 'border-petroleo bg-petroleo-50/70 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-petroleo/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black text-petroleo">{est.nombre}</span>
                      {activo && <Check className="w-4 h-4 text-petroleo shrink-0" />}
                    </div>
                    <p className="text-[10px] text-slate-600 leading-snug">{est.descripcion}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. COLOR DE MARCA (8 presets + selector libre con contraste automático) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-extrabold text-petroleo uppercase tracking-wide">
                3. Color de marca
              </label>
              <span
                className="text-[10px] font-extrabold px-2 py-0.5 rounded-full border border-slate-200"
                style={{
                  backgroundColor: borrador.colorPrincipal,
                  color: textoContrasteActual
                }}
              >
                Texto legible automático
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {COLORES_MARCA_CLIENTE.map((col) => {
                const activo =
                  String(borrador.colorPrincipal || '').toLowerCase() === col.hex.toLowerCase();
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setBorrador((prev) => ({ ...prev, colorPrincipal: col.hex }))}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 text-xs font-extrabold transition ${
                      activo
                        ? 'border-petroleo bg-slate-50 text-slate-900 shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: col.hex }}
                    />
                    <span>{col.nombre}</span>
                  </button>
                );
              })}

              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 border-slate-200 bg-white hover:border-petroleo/40 text-xs font-extrabold text-slate-700 cursor-pointer transition">
                <input
                  type="color"
                  value={borrador.colorPrincipal}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, colorPrincipal: e.target.value }))
                  }
                  className="w-5 h-5 rounded border-0 p-0 bg-transparent cursor-pointer"
                />
                <span>Otro color</span>
              </label>
            </div>
          </div>

          {/* 5. CAMPOS COMERCIALES Y FISCALES OPCIONALES */}
          <div className="space-y-2.5 p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-petroleo block">
              4. Datos de contacto y pie (opcional)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Nombre de fantasía
                </label>
                <input
                  type="text"
                  value={borrador.nombreComercial || ''}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, nombreComercial: e.target.value }))
                  }
                  placeholder={cliente?.Cliente || 'Mi Emprendimiento'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  WhatsApp / Teléfono
                </label>
                <input
                  type="text"
                  value={borrador.whatsapp || ''}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, whatsapp: e.target.value }))
                  }
                  placeholder="Ej: 387 555-1234"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Instagram / Web
                </label>
                <input
                  type="text"
                  value={borrador.instagramWeb || ''}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, instagramWeb: e.target.value }))
                  }
                  placeholder="Ej: @minuevo.local"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Dirección comercial
                </label>
                <input
                  type="text"
                  value={borrador.domicilioComercial || ''}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, domicilioComercial: e.target.value }))
                  }
                  placeholder="Ej: San Martín 315, Salta"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Mensaje corto al pie
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={borrador.pieComercial || ''}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, pieComercial: e.target.value }))
                  }
                  placeholder="¡Gracias por elegirnos!"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  N° Ingresos Brutos
                </label>
                <input
                  type="text"
                  value={borrador.ingresosBrutos || ''}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, ingresosBrutos: e.target.value }))
                  }
                  placeholder="Ej: 20345678904"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Inicio de Actividades
                </label>
                <input
                  type="text"
                  value={borrador.inicioActividades || ''}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, inicioActividades: e.target.value }))
                  }
                  placeholder="Ej: 01/03/2021"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold text-slate-500 mb-1">
                  Condición frente al IVA
                </label>
                <select
                  value={borrador.condicionIva || 'Responsable Monotributo'}
                  onChange={(e) =>
                    setBorrador((prev) => ({ ...prev, condicionIva: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-petroleo focus:outline-none focus:border-petroleo"
                >
                  {CONDICIONES_IVA_OPCIONES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 pt-2 border-t border-slate-200/80 space-y-2">
                <label className="block text-[10px] font-extrabold uppercase tracking-wider text-petroleo">
                  Formato de comprobante e impresora térmica
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: FORMATO_COMPROBANTE.A4, label: 'PDF A4' },
                    { id: FORMATO_COMPROBANTE.TICKET_80, label: 'Ticket 80 mm' },
                    { id: FORMATO_COMPROBANTE.TICKET_58, label: 'Ticket 58 mm' }
                  ].map((opt) => {
                    const activo = prefFormato.formato === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setPrefFormato((prev) => ({ ...prev, formato: opt.id }))
                        }
                        className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition ${
                          activo
                            ? 'bg-petroleo text-hueso border-petroleo'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-petroleo/40'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefFormato.mostrarLogoEnTicket !== false}
                    onChange={(e) =>
                      setPrefFormato((prev) => ({
                        ...prev,
                        mostrarLogoEnTicket: e.target.checked
                      }))
                    }
                    className="rounded border-slate-300 accent-[#0F4C5C]"
                  />
                  <span>Mostrar logo en ticket térmico (escala de grises)</span>
                </label>
              </div>
            </div>
          </div>

          {/* Botones de acción */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={onCerrar}
              className="py-3.5 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold text-xs hover:bg-slate-50 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="py-3.5 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-md transition active:scale-[0.99]"
            >
              {permiteDisenoFactura ? 'Guardar diseño' : 'Desbloquear diseño'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
