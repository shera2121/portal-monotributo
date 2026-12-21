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
  normalizarEstiloPlantilla,
  obtenerTextoContrasteHex,
  redimensionarLogoCliente
} from '../utils/marcaDiseno.js';
import LoadingOverlay from './LoadingOverlay.jsx';

function MiniPreviewComprobante({ diseno, cliente, modoVista = 'factura' }) {
  const color = /^#[0-9a-fA-F]{6}$/.test(String(diseno.colorPrincipal || ''))
    ? diseno.colorPrincipal
    : '#0F4C5C';
  const textoSobreMarca = obtenerTextoContrasteHex(color);
  const textoMarcaSobreBlanco = textoSobreMarca === '#111827' ? '#111827' : color;
  const estilo = normalizarEstiloPlantilla(diseno.estilo);
  const esPresupuesto = modoVista === 'presupuesto';
  const nombre =
    diseno.nombreComercial || cliente?.NombreFantasia || cliente?.Cliente || 'Tu Marca';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-inner">
      {/* Decoración superior */}
      <div className="relative bg-white overflow-hidden">
        {estilo === 'moderno' && (
          <div
            className="h-6 px-3.5 flex items-center justify-center text-[8px] font-black tracking-widest"
            style={{ backgroundColor: color, color: textoSobreMarca }}
          >
            {esPresupuesto ? 'PRESUPUESTO COMERCIAL' : 'ORIGINAL'}
          </div>
        )}
        {estilo === 'clasico' && (
          <div className="px-3.5 pt-2 flex items-center justify-center">
            <div className="w-full">
              <div className="h-1 w-full rounded" style={{ backgroundColor: color }} />
              {!esPresupuesto && (
                <p className="text-[7px] font-extrabold text-slate-500 text-center tracking-widest mt-1">
                  ORIGINAL
                </p>
              )}
            </div>
          </div>
        )}
        {estilo === 'minimalista' && (
          <div className="px-4 pt-2.5">
            <div className="h-0.5 w-full" style={{ backgroundColor: color }} />
            {!esPresupuesto && (
              <p className="text-[7px] font-extrabold text-slate-500 text-center tracking-widest mt-1">
                ORIGINAL
              </p>
            )}
          </div>
        )}

        {/* Contenido encabezado miniatura */}
        <div className="p-3.5 flex items-start justify-between gap-2 relative z-10">
          <div className="min-w-0 flex-1 space-y-1">
            {diseno.logoDataUrl ? (
              <img
                src={diseno.logoDataUrl}
                alt="Vista previa logotipo"
                className="h-8 max-w-[110px] object-contain"
              />
            ) : (
              <div
                className="inline-flex items-center px-2 py-0.5 rounded-md text-[8px] font-black"
                style={{ backgroundColor: color, color: textoSobreMarca }}
              >
                SIN LOGO
              </div>
            )}
            <p className="text-xs font-black truncate" style={{ color: textoMarcaSobreBlanco }}>
              {nombre}
            </p>
            <p className="text-[9px] text-slate-500 truncate">
              {diseno.condicionIva || 'Responsable Monotributo'}
            </p>
            {(diseno.whatsapp || diseno.instagramWeb) && (
              <p className="text-[8px] text-slate-400 truncate">
                {[diseno.whatsapp, diseno.instagramWeb].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>

          {/* Letra central: C/COD. 011 solo en Factura, X/NO FISCAL en Presupuesto */}
          {esPresupuesto ? (
            <div
              className="w-8 h-9 rounded-md flex flex-col items-center justify-center shrink-0 font-black border"
              style={{
                borderColor: `${color}66`,
                color: textoMarcaSobreBlanco,
                backgroundColor: `${color}12`
              }}
            >
              <span className="text-xs leading-none">X</span>
              <span className="text-[5.5px] leading-none mt-0.5">NO FISCAL</span>
            </div>
          ) : (
            <div
              className="w-8 h-9 rounded-md flex flex-col items-center justify-center shrink-0 font-black"
              style={
                estilo === 'moderno'
                  ? { backgroundColor: color, color: textoSobreMarca }
                  : { border: `1.5px solid #111827`, color: '#111827', backgroundColor: '#FFFFFF' }
              }
            >
              <span className="text-sm leading-none">C</span>
              <span className="text-[5.5px] leading-none mt-0.5">COD. 011</span>
            </div>
          )}

          {/* Bloque derecho tipo/número */}
          <div className="flex-1 flex justify-end">
            <div
              className="rounded-lg px-2.5 py-1.5 text-right max-w-[116px]"
              style={
                estilo === 'moderno'
                  ? { backgroundColor: color, color: textoSobreMarca }
                  : estilo === 'clasico'
                    ? { border: `1.5px solid ${color}`, color: textoMarcaSobreBlanco }
                    : { color: textoMarcaSobreBlanco }
              }
            >
              <p className="text-[9px] font-black leading-tight">
                {esPresupuesto ? 'PRESUPUESTO' : 'FACTURA C'}
              </p>
              <p className="text-[8px] font-mono opacity-85">
                {esPresupuesto ? 'P-0001-00000001' : '00003-00000001'}
              </p>
            </div>
          </div>
        </div>

        {/* Leyenda obligatoria de Presupuesto */}
        {esPresupuesto && (
          <div className="px-3.5 pb-2">
            <div className="rounded-md bg-amber-50 border border-amber-300 px-2 py-1 text-center text-[8px] font-extrabold text-amber-900">
              Documento no válido como factura
            </div>
          </div>
        )}

        {/* Mini barra de tabla */}
        <div className="px-3.5 pb-2.5 space-y-1.5">
          <div
            className="h-4 rounded px-2 flex items-center justify-between text-[7px] font-bold"
            style={{
              backgroundColor: estilo === 'minimalista' ? '#1F2937' : color,
              color: estilo === 'minimalista' ? '#FFFFFF' : textoSobreMarca
            }}
          >
            <span>DESCRIPCIÓN</span>
            <span>SUBTOTAL</span>
          </div>
          <div className="h-2 bg-slate-100 rounded w-full" />
          <div className="h-2 bg-slate-100 rounded w-3/4" />
        </div>

        {/* Pie legal simulado para Factura vs pie comercial para Presupuesto */}
        {!esPresupuesto ? (
          <div className="mx-3.5 mb-2.5 px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="w-7 h-7 rounded bg-white border border-slate-300 flex items-center justify-center text-[6px] font-black text-slate-600 shrink-0">
              QR
            </div>
            <div className="flex-1 min-w-0 text-[7px] text-slate-600 leading-tight">
              <p className="font-extrabold text-slate-800">ARCA · QR RG 4892</p>
              <p className="font-mono">CAE: 76012345678901 · Vto: 10 días</p>
            </div>
          </div>
        ) : null}

        {diseno.pieComercial && (
          <p className="px-3.5 pb-2 text-center text-[8px] italic text-slate-500 truncate">
            {diseno.pieComercial}
          </p>
        )}

        {/* Decoración inferior */}
        {estilo === 'moderno' && <div className="h-2 w-full" style={{ backgroundColor: color }} />}
        {estilo === 'clasico' && (
          <div className="px-3.5 pb-2">
            <div className="h-0.5 w-full" style={{ backgroundColor: color }} />
          </div>
        )}
        {estilo === 'minimalista' && (
          <div className="px-4 pb-2 flex items-center gap-1">
            <div className="h-1 w-10 rounded" style={{ backgroundColor: color }} />
            <div className="h-1 w-3 rounded opacity-40" style={{ backgroundColor: color }} />
          </div>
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
