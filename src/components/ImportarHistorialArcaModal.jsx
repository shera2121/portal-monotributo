import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
  X
} from 'lucide-react';
import {
  importarArchivoHistorialArca,
  sincronizarHistorialArcaWsfe
} from '../services/api.js';
import { formatARS } from '../utils/fiscalCalculations.js';

export default function ImportarHistorialArcaModal({
  abierto = false,
  cuit = '',
  pin = '',
  puntoVenta = null,
  ventasApp = [],
  isDemo = false,
  habilitaSemaforoTopes = true,
  soloLecturaMora = false,
  onImportComplete = null,
  onCerrar
}) {
  const [sincronizando, setSincronizando] = useState(false);
  const [progresoTexto, setProgresoTexto] = useState('');
  const [subiendoArchivo, setSubiendoArchivo] = useState(false);
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [resultado, setResultado] = useState(null); // { tone, titulo, detalle, total12m, advertencias }
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!abierto) {
      setProgresoTexto('');
      setResultado(null);
      return undefined;
    }
    const onKey = (e) => {
      if (e.key === 'Escape' && !sincronizando && !subiendoArchivo) onCerrar?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [abierto, sincronizando, subiendoArchivo, onCerrar]);

  if (!abierto) return null;

  const busy = sincronizando || subiendoArchivo;
  const bloqueadoMora = !isDemo && soloLecturaMora;

  const handleSincronizarWsfe = async () => {
    setSincronizando(true);
    setResultado(null);
    setProgresoTexto('Conectando con ARCA WSFE...');

    let cursor = null;
    let done = false;
    let lotes = 0;
    let totalLeidos = 0;
    let nuevosAgregados = 0;
    let duplicadosOmitidos = 0;
    let fueraDeVentana = 0;
    let total12m = null;
    const advertencias = [];

    try {
      while (!done && lotes < 50) {
        lotes += 1;
        setProgresoTexto(
          `Lote ${lotes}: leyendo comprobantes (${totalLeidos} revisados · ${nuevosAgregados} nuevos)...`
        );

        const res = await sincronizarHistorialArcaWsfe({
          cuit,
          pin,
          ptoVta: puntoVenta || null,
          cursor,
          maxPorLote: 15,
          isDemo,
          ventasApp
        });

        if (!res || res.ok === false) {
          setResultado({
            tone: res?.errorCode === 'NO_WSFE_CONFIG' ? 'warn' : 'error',
            titulo:
              res?.errorCode === 'NO_WSFE_CONFIG'
                ? 'Todavía no tenés Punto de Venta WSFE habilitado'
                : 'No pudimos sincronizar desde ARCA',
            detalle:
              res?.error ||
              'Probá subir el archivo CSV / Excel descargado desde Mis Comprobantes Emitidos.'
          });
          if (res?.errorCode === 'NO_WSFE_CONFIG') setGuiaAbierta(true);
          return;
        }

        const chunk = res.resumen || res.acumuladoParcial;
        if (chunk) {
          totalLeidos += Number(chunk.totalLeidos) || 0;
          nuevosAgregados += Number(chunk.nuevosAgregados) || 0;
          duplicadosOmitidos += Number(chunk.duplicadosOmitidos) || 0;
          fueraDeVentana += Number(chunk.fueraDeVentana) || 0;
        }
        if (res.resumen12Meses?.total12Meses !== undefined) {
          total12m = res.resumen12Meses.total12Meses;
        }
        if (Array.isArray(res.advertencias)) {
          advertencias.push(...res.advertencias);
        }

        done = Boolean(res.done);
        cursor = res.nextCursor || null;
        if (!done && !cursor) break;
      }

      setResultado({
        tone: advertencias.length > 0 ? 'warn' : 'ok',
        titulo: isDemo
          ? 'Sincronización Demo completada'
          : 'Historial ARCA sincronizado',
        detalle: `${totalLeidos} leídos · ${nuevosAgregados} nuevos · ${duplicadosOmitidos} duplicados omitidos${fueraDeVentana > 0 ? ` · ${fueraDeVentana} anteriores a 12m` : ''}`,
        total12m,
        advertencias: advertencias.slice(0, 4)
      });

      await onImportComplete?.({ origen: 'WSFE_SYNC', nuevosAgregados });
    } catch (err) {
      setResultado({
        tone: 'error',
        titulo: 'Error al sincronizar',
        detalle: err?.message || 'Revisá tu conexión e intentá nuevamente.'
      });
    } finally {
      setSincronizando(false);
      setProgresoTexto('');
    }
  };

  const handleArchivoSeleccionado = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSubiendoArchivo(true);
    setResultado(null);
    try {
      const res = await importarArchivoHistorialArca({
        cuit,
        pin,
        file,
        isDemo,
        ventasApp
      });
      if (!res || res.ok === false) {
        setResultado({
          tone: 'error',
          titulo: 'No pudimos leer el archivo',
          detalle:
            res?.error ||
            'Verificá que sea la exportación CSV o Excel de ARCA → Mis Comprobantes Emitidos.',
          advertencias: res?.advertencias
        });
        return;
      }

      const r = res.resumen || {};
      setResultado({
        tone: res.advertencias?.length ? 'warn' : 'ok',
        titulo: `Archivo "${file.name}" importado`,
        detalle: `${r.totalLeidos ?? 0} leídos · ${r.nuevosAgregados ?? 0} nuevos · ${r.duplicadosOmitidos ?? 0} duplicados omitidos${r.fueraDeVentana ? ` · ${r.fueraDeVentana} anteriores a 12m` : ''}`,
        total12m: res.resumen12Meses?.total12Meses ?? null,
        advertencias: Array.isArray(res.advertencias) ? res.advertencias.slice(0, 4) : []
      });

      await onImportComplete?.({ origen: 'ARCA_CSV', nuevosAgregados: r.nuevosAgregados ?? 0 });
    } catch (err) {
      setResultado({
        tone: 'error',
        titulo: 'Error al importar archivo',
        detalle: err?.message || 'Intentá nuevamente en unos instantes.'
      });
    } finally {
      setSubiendoArchivo(false);
    }
  };

  const handleSimularCsvDemo = async () => {
    setSubiendoArchivo(true);
    setResultado(null);
    try {
      const res = await importarArchivoHistorialArca({
        cuit,
        pin,
        file: null,
        isDemo: true,
        ventasApp
      });
      const r = res.resumen || {};
      setResultado({
        tone: 'ok',
        titulo: 'Importación CSV Demo completada',
        detalle: `${r.totalLeidos ?? 0} leídos · ${r.nuevosAgregados ?? 0} nuevos · ${r.duplicadosOmitidos ?? 0} duplicados omitidos (incluye Nota de Crédito C que resta del tope)`,
        total12m: res.resumen12Meses?.total12Meses ?? null
      });
      await onImportComplete?.({ origen: 'ARCA_CSV', nuevosAgregados: r.nuevosAgregados ?? 0 });
    } finally {
      setSubiendoArchivo(false);
    }
  };

  const contenido = (
    <div
      className="fixed inset-0 z-[92] bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!busy) onCerrar?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Importar historial ARCA"
        className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera GR Estudio */}
        <div className="bg-[#0F4C5C] text-white px-5 py-4 flex items-center justify-between border-b-4 border-[#E36414]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <History className="w-5 h-5 text-[#FBF8CC]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-sm leading-tight truncate">
                Importar historial ARCA
              </h3>
              <p className="text-[11px] text-white/80 leading-tight">
                Últimos 12 meses · Sin duplicar facturas
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCerrar}
            className="p-1.5 rounded-xl hover:bg-white/15 shrink-0 disabled:opacity-40"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-xs">
          {/* Aviso de seguridad sin Clave Fiscal + aclaración Plan 1 / Mora */}
          <div className="rounded-2xl bg-[#FBF8CC]/55 border border-[#0F4C5C]/20 p-3 flex items-start gap-2.5 text-[#0F4C5C]">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="font-semibold leading-snug text-[11px]">
              <strong>Sin pedir tu Clave Fiscal.</strong>{' '}
              {habilitaSemaforoTopes
                ? 'Solo traemos tus comprobantes emitidos de los últimos 12 meses para calcular bien tu Semáforo de Monotributo.'
                : 'En Plan Esencial esta importación sirve únicamente para listar, consultar y duplicar tus comprobantes propios. El Semáforo de topes 12 meses se activa desde Plan Plus.'}
            </p>
          </div>

          {bloqueadoMora && (
            <div
              data-testid="importar-arca-bloqueado-mora"
              className="rounded-2xl bg-red-50 border border-red-300 p-3 text-[11px] font-bold text-red-900"
            >
              Tu cuenta está en modo solo lectura por honorarios vencidos (día 20). Regularizá el pago para volver a importar historial desde ARCA.
            </div>
          )}

          {/* Opción A: WSFE */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div>
              <p className="font-black text-[#0F4C5C] text-xs">
                Opción A · Sincronizar desde ARCA (WSFE)
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                Ideal si emitís facturas por Web Service con el estudio. Traemos los últimos 12 meses en 1 toque.
              </p>
            </div>
            <button
              type="button"
              disabled={busy || bloqueadoMora}
              onClick={handleSincronizarWsfe}
              className="w-full py-2.5 px-3 rounded-xl bg-[#0F4C5C] hover:bg-[#0B3A46] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {sincronizando ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <RefreshCw className="w-4 h-4 shrink-0" />
              )}
              <span>Sincronizar desde ARCA (WSFE)</span>
            </button>
            {progresoTexto && (
              <p className="text-[11px] font-semibold text-[#0F4C5C] text-center">
                {progresoTexto}
              </p>
            )}
          </div>

          {/* Opción B: CSV / XLSX */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
            <div>
              <p className="font-black text-[#0F4C5C] text-xs">
                Opción B · Subir archivo de ARCA (CSV / XLSX)
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                Sirve para facturas hechas en Comprobantes en Línea u otro facturador.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleArchivoSeleccionado}
              className="hidden"
              disabled={busy}
            />

            <button
              type="button"
              disabled={busy || bloqueadoMora}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2.5 px-3 rounded-xl bg-[#E36414] hover:bg-[#c8550e] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {subiendoArchivo && !isDemo ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Upload className="w-4 h-4 shrink-0" />
              )}
              <span>Subir archivo de ARCA (CSV / XLSX)</span>
            </button>

            {isDemo && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSimularCsvDemo}
                className="w-full py-2 px-3 rounded-xl border border-[#E36414]/40 bg-white text-[#E36414] font-extrabold text-[11px] flex items-center justify-center gap-1.5 hover:bg-orange-50 transition disabled:opacity-60"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Simular importación CSV (Demo)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setGuiaAbierta((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] font-bold text-[#0F4C5C] pt-1"
            >
              <span>¿Cómo descargo este archivo de ARCA?</span>
              {guiaAbierta ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            {guiaAbierta && (
              <ol className="text-[11px] text-slate-700 bg-white rounded-xl border border-slate-200 p-3 space-y-1.5 list-decimal pl-6 leading-snug">
                <li>
                  Ingresá a ARCA → <strong>Mis Comprobantes</strong> → <strong>Emitidos</strong>.
                </li>
                <li>
                  Elegí el rango de los <strong>últimos 12 meses</strong>.
                </li>
                <li>
                  Exportá en <strong>CSV o Excel</strong> y subilo acá.
                </li>
              </ol>
            )}
          </div>

          {/* Resultado */}
          {resultado && (
            <div
              className={`rounded-2xl border p-3.5 space-y-1.5 ${
                resultado.tone === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : resultado.tone === 'warn'
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-red-50 border-red-200 text-red-950'
              }`}
            >
              <div className="flex items-start gap-2">
                {resultado.tone === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-black text-xs">{resultado.titulo}</p>
                  {resultado.detalle && (
                    <p className="text-[11px] leading-snug opacity-90">{resultado.detalle}</p>
                  )}
                  {habilitaSemaforoTopes &&
                    resultado.total12m !== null &&
                    resultado.total12m !== undefined && (
                    <p className="text-[11px] font-black text-[#0F4C5C]">
                      Total últimos 12 meses: {formatARS(resultado.total12m)}
                    </p>
                  )}
                  {resultado.advertencias?.length > 0 && (
                    <ul className="list-disc pl-4 text-[10px] space-y-0.5">
                      {resultado.advertencias.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={onCerrar}
            className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs disabled:opacity-50"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(contenido, document.body);
  }
  return contenido;
}
