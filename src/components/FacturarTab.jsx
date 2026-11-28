import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileMinus2,
  FilePlus2,
  FileSpreadsheet,
  Fingerprint,
  Palette,
  Receipt,
  Share2,
  ShieldCheck,
  X,
  Zap
} from 'lucide-react';
import { ARCA_DIRECT_MODE, TOPE_CONSUMIDOR_FINAL } from '../config.js';
import { verificarBiometriaParaEmision } from '../utils/biometricAuth.js';
import { compartirDocumento, descargarBlob } from '../utils/documentHelpers.js';
import {
  formatARS,
  formatFechaAR,
  getHoyISO,
  getRangoMesActual,
  parseMontoSeguro
} from '../utils/fiscalCalculations.js';
import {
  blobABase64,
  guardarDisenoCliente,
  guardarItemsFacturaLocal,
  leerDisenoCliente,
  leerItemsFacturaLocal
} from '../utils/marcaDiseno.js';
import { generarComprobantePDF } from '../utils/pdfComprobante.js';
import { parsearDictadoFactura } from '../utils/voiceParser.js';
import LoadingOverlay from './LoadingOverlay.jsx';
import MarcaDisenoModal from './MarcaDisenoModal.jsx';
import PresupuestosPanel from './PresupuestosPanel.jsx';
import VoiceInputButton from './VoiceInputButton.jsx';

const CONDICIONES_VENTA = [
  'Contado',
  'Transferencia / Mercado Pago',
  'Tarjeta de Débito',
  'Tarjeta de Crédito',
  'Cuenta Corriente'
];

export default function FacturarTab({
  cliente = null,
  ventas = [],
  sesionPin = '',
  onSolicitarFactura,
  onGuardarPdfEstilizado,
  onToast
}) {
  const rangoMes = useMemo(() => getRangoMesActual(), []);

  const esModoAutomatico = Boolean(
    ARCA_DIRECT_MODE ||
      cliente?.facturacionAutomatica ||
      /autom[aá]tico|automatico_ws|direct/i.test(
        String(cliente?.Modalidad_ARCA || cliente?.Modo_Facturacion || '')
      )
  );

  const [modoSeccion, setModoSeccion] = useState('factura'); // 'factura' | 'presupuesto'
  const [disenoMarca, setDisenoMarca] = useState(() =>
    leerDisenoCliente(cliente?.CUIT, cliente)
  );
  const [modalDisenoAbierto, setModalDisenoAbierto] = useState(false);

  useEffect(() => {
    setDisenoMarca(leerDisenoCliente(cliente?.CUIT, cliente));
  }, [cliente?.CUIT]);

  const [tipoComprobante, setTipoComprobante] = useState('Factura C');
  const [facturaAsociada, setFacturaAsociada] = useState('');
  const [concepto, setConcepto] = useState('Servicios');
  const [fecha, setFecha] = useState(getHoyISO());
  const [fechaDesde, setFechaDesde] = useState(rangoMes.inicio);
  const [fechaHasta, setFechaHasta] = useState(rangoMes.fin);
  const [receptorTipo, setReceptorTipo] = useState('Consumidor Final');
  const [receptorDocumento, setReceptorDocumento] = useState('');
  const [receptorNombre, setReceptorNombre] = useState('');
  const [condicionVenta, setCondicionVenta] = useState('Transferencia / Mercado Pago');
  const [descripcion, setDescripcion] = useState('');
  const [importeStr, setImporteStr] = useState('');
  const [itemsFactura, setItemsFactura] = useState([]); // Ítems detallados heredados desde Presupuesto
  const [avisoPresupuestoConvertido, setAvisoPresupuestoConvertido] = useState('');
  const [ultimaFacturaEmitida, setUltimaFacturaEmitida] = useState(null);
  const [overlayMsg, setOverlayMsg] = useState('');
  const [errorPdf, setErrorPdf] = useState('');
  const [errorForm, setErrorForm] = useState('');
  const [avisoVoz, setAvisoVoz] = useState('');
  const [modalConfirmacion, setModalConfirmacion] = useState(false);
  const [errorModal, setErrorModal] = useState('');
  const [verificandoBio, setVerificandoBio] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const handleGuardarDiseno = (nuevoDiseno) => {
    const guardado = guardarDisenoCliente(cliente?.CUIT, nuevoDiseno);
    setDisenoMarca(guardado);
    onToast?.('¡Diseño de Mi Marca guardado! Se aplicará a tus Presupuestos y Facturas en PDF.');
  };

  const handleConvertirPresupuestoAFactura = (pres) => {
    if (!pres) return;
    setTipoComprobante('Factura C');
    setFacturaAsociada('');
    setFecha(getHoyISO());

    const docLimpio = String(pres.receptor?.documento || '').replace(/\D/g, '');
    if (docLimpio.length >= 7) {
      setReceptorTipo('CUIT / DNI específico');
      setReceptorDocumento(docLimpio);
      setReceptorNombre(pres.receptor?.nombre || '');
    } else if (Number(pres.total) >= TOPE_CONSUMIDOR_FINAL) {
      setReceptorTipo('CUIT / DNI específico');
      setReceptorDocumento('');
      setReceptorNombre(pres.receptor?.nombre || '');
    } else {
      setReceptorTipo('Consumidor Final');
      setReceptorDocumento('');
      setReceptorNombre(pres.receptor?.nombre || '');
    }

    const itemsDetallados = Array.isArray(pres.items)
      ? pres.items
          .filter((it) => it && String(it.descripcion || '').trim())
          .map((it) => ({
            descripcion: String(it.descripcion).trim(),
            cantidad: Number(it.cantidad) || 1,
            precioUnitario: Number(it.precioUnitario) || 0
          }))
      : [];

    setItemsFactura(itemsDetallados);

    const detalleItems = itemsDetallados
      .map((it) => {
        const cantTxt = it.cantidad > 1 ? `${it.cantidad}x ` : '';
        return `${cantTxt}${it.descripcion}`;
      })
      .join(' + ');

    setDescripcion(detalleItems || `Según Presupuesto ${pres.numero}`);
    setImporteStr(String(pres.total || ''));
    setErrorForm('');
    setAvisoPresupuestoConvertido(
      `Datos cargados desde Presupuesto ${pres.numero} (${pres.receptor?.nombre || 'Cliente'}) con ${itemsDetallados.length} ${itemsDetallados.length === 1 ? 'ítem detallado' : 'ítems detallados'} para la tabla del PDF.`
    );
    setModoSeccion('factura');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDictadoFactura = (transcript) => {
    const parsed = parsearDictadoFactura(transcript);
    setErrorForm('');

    if (parsed.tipoComprobante) setTipoComprobante(parsed.tipoComprobante);
    if (parsed.facturaAsociada) setFacturaAsociada(parsed.facturaAsociada);
    if (parsed.concepto) setConcepto(parsed.concepto);
    if (parsed.receptorTipo) setReceptorTipo(parsed.receptorTipo);
    if (parsed.receptorDocumento) setReceptorDocumento(parsed.receptorDocumento);
    if (parsed.condicionVenta) setCondicionVenta(parsed.condicionVenta);
    if (parsed.importe) setImporteStr(String(parsed.importe));
    if (parsed.descripcion) setDescripcion(parsed.descripcion);

    const resumenCampos =
      parsed.camposDetectados.length > 0 ? ` (${parsed.camposDetectados.join(', ')})` : '';
    setAvisoVoz(`Datos completados por voz, revisá y confirmá antes de enviar${resumenCampos}.`);
  };

  const importeNum = parseMontoSeguro(importeStr, 0);
  const superaTopeCF =
    receptorTipo === 'Consumidor Final' && importeNum >= TOPE_CONSUMIDOR_FINAL;

  const ultimas3 = useMemo(() => ventas.slice(0, 3), [ventas]);

  const validarYConfirmar = (e) => {
    e.preventDefault();
    setErrorForm('');

    if (tipoComprobante === 'Nota de Crédito C' && !facturaAsociada.trim()) {
      setErrorForm('Para emitir una Nota de Crédito C debés indicar el Número de Factura C asociada.');
      return;
    }
    if (concepto === 'Servicios' && (!fechaDesde || !fechaHasta)) {
      setErrorForm('Para Servicios indicá las fechas Desde y Hasta del período prestado.');
      return;
    }
    if (superaTopeCF) {
      setErrorForm(
        `El importe iguala o supera el tope normativo para Consumidor Final (${formatARS(TOPE_CONSUMIDOR_FINAL)}). Cambiá a "CUIT / DNI específico" e ingresá el documento del comprador.`
      );
      return;
    }
    if (receptorTipo === 'CUIT / DNI específico') {
      const docLimpio = receptorDocumento.replace(/\D/g, '');
      if (docLimpio.length < 7 || docLimpio.length > 11) {
        setErrorForm('Ingresá un DNI (7-8 dígitos) o CUIT (11 dígitos) válido para el receptor.');
        return;
      }
    }
    if (!descripcion.trim()) {
      setErrorForm('Escribí una breve descripción del servicio o producto.');
      return;
    }
    if (importeNum <= 0) {
      setErrorForm('Ingresá un importe total mayor a $ 0.');
      return;
    }

    setErrorModal('');
    setModalConfirmacion(true);
  };

  const generarPdfBrandedFactura = async (v, itemsExplicito = null) => {
    const disenoActual = leerDisenoCliente(cliente?.CUIT, cliente);
    const itemsGuardados =
      itemsExplicito && itemsExplicito.length > 0
        ? itemsExplicito
        : Array.isArray(v.items) && v.items.length > 0
          ? v.items
          : leerItemsFacturaLocal(cliente?.CUIT, {
              cae: v.cae,
              numeroComprobante: v.numeroComprobante,
              id: v.id
            });

    const itemsFinal =
      itemsGuardados && itemsGuardados.length > 0
        ? itemsGuardados
        : [
            {
              descripcion: v.descripcion || v.tipoComprobante || 'Servicios profesionales',
              cantidad: 1,
              precioUnitario: Number(v.importe) || 0
            }
          ];

    return generarComprobantePDF({
      tipo: 'FACTURA',
      cliente,
      receptor: {
        nombre: v.receptorNombre || v.receptorTipo || 'Consumidor Final',
        documento: v.receptorDocumento || ''
      },
      items: itemsFinal,
      observaciones: v.observacion || '',
      arcaData: {
        tipoComprobante: v.tipoComprobante || 'Factura C',
        numeroComprobante: v.numeroComprobante || '00001-00000001',
        puntoVenta: v.puntoVenta || cliente?.Punto_Venta || 1,
        fecha: v.fecha || getHoyISO(),
        fechaDesde: v.fechaDesde || '',
        fechaHasta: v.fechaHasta || '',
        condicionVenta: v.condicionVenta || '',
        cae: v.cae || '',
        vtoCae: v.vtoCae || v.caeVto || ''
      },
      diseno: disenoActual
    });
  };

  const handleVerDescargarPdfVenta = async (v) => {
    setErrorPdf('');
    setOverlayMsg('Generando factura con tu diseño...');
    try {
      const { blob, filename } = await generarPdfBrandedFactura(v);
      descargarBlob(blob, filename);
      onToast?.(`Factura descargada: ${filename}`);
    } catch (err) {
      const msg = err?.message || String(err) || 'Error desconocido al generar el PDF.';
      setErrorPdf(`No se pudo generar el PDF diseñado: ${msg}`);
      onToast?.(`Error PDF: ${msg}`, 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleCompartirPdfVenta = async (v, blobPre = null, filenamePre = '') => {
    setErrorPdf('');
    setOverlayMsg('Generando factura con tu diseño...');
    try {
      let blob = blobPre;
      let filename = filenamePre;
      if (!blob) {
        const resPdf = await generarPdfBrandedFactura(v);
        blob = resPdf.blob;
        filename = resPdf.filename;
      }
      const titulo = `${v.tipoComprobante || 'Factura C'} ${v.numeroComprobante || ''}`.trim();
      const texto = `${titulo} • Fecha: ${formatFechaAR(v.fecha)} • Importe: ${formatARS(v.importe)}${v.cae ? ` • CAE: ${v.cae}` : ''}`;

      const res = await compartirDocumento({
        titulo,
        texto,
        blob,
        nombreArchivo: filename || `${titulo.replace(/[^a-zA-Z0-9-_]/g, '_')}_Diseñada.pdf`
      });
      if (res.shared) {
        onToast?.(
          res.method === 'download-fallback'
            ? `PDF descargado para compartir: ${filename}`
            : 'Comprobante listo para compartir.'
        );
      }
    } catch (err) {
      const msg = err?.message || String(err) || 'Error desconocido al compartir el PDF.';
      setErrorPdf(`No se pudo generar o compartir el PDF diseñado: ${msg}`);
      onToast?.(`Error PDF: ${msg}`, 'error');
    } finally {
      setOverlayMsg('');
    }
  };

  const handleConfirmarEnvio = async () => {
    setErrorModal('');

    // En Modo Automático (AUTOMATICO_WS) se exige verificación biométrica OBLIGATORIA (WebAuthn)
    // sin ningún fallback ni bypass, tanto para Factura C como para Nota de Crédito C.
    let verificadoBiometricamente = false;
    let credentialIdVerificado = '';
    if (esModoAutomatico) {
      setVerificandoBio(true);
      try {
        const bioRes = await verificarBiometriaParaEmision({
          cuit: cliente?.CUIT || '',
          pin: sesionPin || '',
          nombre: cliente?.Cliente || ''
        });
        if (!bioRes || bioRes.ok !== true || bioRes.verified !== true || !bioRes.credentialId) {
          setErrorModal(
            `No se pudo verificar tu huella dactilar. La emisión de la ${tipoComprobante} fue bloqueada por seguridad.`
          );
          return;
        }
        verificadoBiometricamente = true;
        credentialIdVerificado = String(bioRes.credentialId);
      } catch (err) {
        setErrorModal(
          err?.message ||
            `No se pudo validar tu huella dactilar. La emisión de la ${tipoComprobante} fue bloqueada por seguridad.`
        );
        return;
      } finally {
        setVerificandoBio(false);
      }

      // Candado duro: jamás continuar si no quedó verificada la biometría
      if (verificadoBiometricamente !== true || !credentialIdVerificado) {
        setErrorModal(
          `Emisión bloqueada: se requiere huella dactilar verificada para emitir la ${tipoComprobante}.`
        );
        return;
      }
    }

    setErrorPdf('');
    setEnviando(true);
    setOverlayMsg(esModoAutomatico ? 'Autorizando factura en ARCA...' : 'Enviando solicitud...');
    try {
      const itemsParaEmitir =
        itemsFactura.length > 0
          ? itemsFactura
          : [
              {
                descripcion: descripcion.trim(),
                cantidad: 1,
                precioUnitario: importeNum
              }
            ];

      const receptorNombreFinal =
        receptorTipo === 'CUIT / DNI específico'
          ? receptorNombre.trim() || receptorDocumento.trim()
          : 'Consumidor Final';
      const receptorDocFinal =
        receptorTipo === 'CUIT / DNI específico' ? receptorDocumento.trim() : '';

      const res = await onSolicitarFactura({
        tipoComprobante,
        facturaAsociada: tipoComprobante === 'Nota de Crédito C' ? facturaAsociada.trim() : '',
        concepto,
        fecha,
        fechaDesde: concepto === 'Servicios' ? fechaDesde : '',
        fechaHasta: concepto === 'Servicios' ? fechaHasta : '',
        receptorTipo,
        receptorDocumento: receptorDocFinal,
        receptorNombre: receptorNombreFinal,
        condicionVenta,
        descripcion: descripcion.trim(),
        items: itemsParaEmitir,
        importe: importeNum,
        estado: 'Solicitada',
        arcaDirectMode: esModoAutomatico,
        modalidadArca: cliente?.Modalidad_ARCA || (esModoAutomatico ? 'AUTOMATICO_WS' : 'MANUAL_WEB'),
        modoFacturacion: esModoAutomatico ? 'AUTOMATICO_WS' : 'MANUAL_WEB',
        verificacionBiometrica: verificadoBiometricamente,
        biometricCredentialId: credentialIdVerificado
      });

      setModalConfirmacion(false);

      // Si ARCA autorizó la factura con CAE, generar inmediatamente el PDF con el diseño del cliente y respaldar en Drive
      const caeEmitido = String(res?.cae || res?.item?.cae || '').trim();
      const vtoCaeEmitido = String(
        res?.vtoCae || res?.caeVto || res?.fechaVtoCae || res?.item?.vtoCae || ''
      ).trim();
      const nroEmitido = String(
        res?.nroFormateado ||
          res?.ncFormateada ||
          res?.numeroComprobante ||
          res?.item?.numeroComprobante ||
          ''
      ).trim();
      const ptoVtaEmitido = Number(
        res?.puntoVenta || (nroEmitido.match(/^(\d{1,5})-/) || [])[1] || 1
      );

      if (itemsFactura.length > 0) {
        guardarItemsFacturaLocal(
          cliente?.CUIT,
          [caeEmitido, nroEmitido, res?.item?.id],
          itemsParaEmitir
        );
      }

      if (caeEmitido) {
        const ventaEmitida = {
          id: res?.item?.id || `FAC-${Date.now()}`,
          tipoComprobante,
          numeroComprobante: nroEmitido || String(res?.nroComprobante || '00001-00000001'),
          puntoVenta: ptoVtaEmitido,
          fecha,
          fechaDesde: concepto === 'Servicios' ? fechaDesde : '',
          fechaHasta: concepto === 'Servicios' ? fechaHasta : '',
          receptorTipo,
          receptorNombre: receptorNombreFinal,
          receptorDocumento: receptorDocFinal,
          condicionVenta,
          descripcion: descripcion.trim(),
          importe: importeNum,
          cae: caeEmitido,
          vtoCae: vtoCaeEmitido,
          items: itemsParaEmitir
        };

        setOverlayMsg('Generando factura con tu diseño...');
        try {
          const { blob, filename } = await generarPdfBrandedFactura(ventaEmitida, itemsParaEmitir);
          descargarBlob(blob, filename);
          setUltimaFacturaEmitida({ venta: ventaEmitida, blob, filename });

          // Respaldar el PDF estilizado en Base64 en Google Drive del cliente
          if (onGuardarPdfEstilizado) {
            setOverlayMsg('Guardando comprobante en Drive...');
            try {
              const pdfBase64 = await blobABase64(blob);
              await onGuardarPdfEstilizado({
                puntoVenta: ptoVtaEmitido,
                numeroComprobante: ventaEmitida.numeroComprobante,
                cae: caeEmitido,
                pdfBase64,
                fileName: filename
              });
            } catch {
              // No bloquear la entrega del PDF local si el respaldo en Drive falla
            }
          }
        } catch (errPdf) {
          const msgPdf = errPdf?.message || String(errPdf) || 'Error desconocido al armar el PDF.';
          setErrorPdf(`Factura autorizada (CAE ${caeEmitido}), pero falló la generación del PDF diseñado: ${msgPdf}`);
          onToast?.(`Error al generar PDF diseñado: ${msgPdf}`, 'error');
        }
      }

      setDescripcion('');
      setImporteStr('');
      setItemsFactura([]);
      setAvisoPresupuestoConvertido('');
      setFacturaAsociada('');
      if (receptorTipo === 'CUIT / DNI específico') {
        setReceptorDocumento('');
        setReceptorNombre('');
      }
    } catch (err) {
      setErrorModal(err?.message || `No se pudo procesar la ${tipoComprobante}.`);
    } finally {
      setEnviando(false);
      setOverlayMsg('');
    }
  };

  return (
    <div className="space-y-4">
      <LoadingOverlay visible={Boolean(overlayMsg)} message={overlayMsg} />

      {/* Selector superior: Nueva Factura ARCA | Nuevo Presupuesto + Mi Marca y Diseño */}
      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-3.5 space-y-3">
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
          <button
            type="button"
            onClick={() => setModoSeccion('factura')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              modoSeccion === 'factura'
                ? 'bg-petroleo text-white shadow-sm'
                : 'text-slate-600 hover:text-petroleo'
            }`}
          >
            <Receipt className="w-4 h-4 shrink-0" />
            <span>Nueva Factura ARCA</span>
          </button>
          <button
            type="button"
            onClick={() => setModoSeccion('presupuesto')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              modoSeccion === 'presupuesto'
                ? 'bg-ladrillo text-white shadow-sm'
                : 'text-slate-600 hover:text-ladrillo'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Nuevo Presupuesto</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setModalDisenoAbierto(true)}
          className="w-full py-2.5 px-3.5 rounded-2xl bg-hueso/80 hover:bg-hueso border border-hueso-border text-petroleo font-extrabold text-xs flex items-center justify-between gap-2 transition"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Palette className="w-4 h-4 text-ladrillo shrink-0" />
            <span className="truncate">
              Mi Marca y Diseño ({disenoMarca.estilo} •{' '}
              {disenoMarca.logoDataUrl ? 'con logo' : 'sin logo'})
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span
              className="w-4 h-4 rounded-full border border-black/15"
              style={{ backgroundColor: disenoMarca.colorPrincipal }}
            />
            <span className="text-[11px] underline">Personalizar</span>
          </span>
        </button>
      </section>

      {modoSeccion === 'presupuesto' ? (
        <PresupuestosPanel
          cliente={cliente}
          diseno={disenoMarca}
          onAbrirDiseno={() => setModalDisenoAbierto(true)}
          onConvertirAFactura={handleConvertirPresupuestoAFactura}
          onToast={onToast}
        />
      ) : (
        <>
          {/* Cabecera Factura ARCA */}
          <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-black text-petroleo leading-tight">
                  {esModoAutomatico ? 'Emitir Comprobante ARCA' : 'Solicitar Comprobante'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {esModoAutomatico
                    ? 'Modo Automático activo: te pediremos tu huella o PIN biométrico antes de emitir.'
                    : 'Tu solicitud ingresa al estudio para revisión y emisión segura en ARCA.'}
                </p>
              </div>
              {esModoAutomatico && (
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-1 rounded-full shrink-0">
                  <Zap className="w-3 h-3" />
                  Automático
                </span>
              )}
            </div>

            {errorPdf && (
              <div className="p-3.5 rounded-2xl bg-red-50 border-2 border-red-300 text-xs font-bold text-red-900 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span className="break-words">{errorPdf}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorPdf('')}
                  className="text-red-700 hover:text-red-950 shrink-0"
                  aria-label="Cerrar error de PDF"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {ultimaFacturaEmitida && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border-2 border-emerald-300 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-emerald-950 leading-tight">
                        ¡{ultimaFacturaEmitida.venta.tipoComprobante} {ultimaFacturaEmitida.venta.numeroComprobante} autorizada con tu diseño!
                      </p>
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        CAE: <strong className="font-mono">{ultimaFacturaEmitida.venta.cae}</strong> •{' '}
                        {formatARS(ultimaFacturaEmitida.venta.importe)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUltimaFacturaEmitida(null)}
                    className="text-emerald-700 hover:text-emerald-950 p-1"
                    aria-label="Cerrar aviso de factura emitida"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      descargarBlob(ultimaFacturaEmitida.blob, ultimaFacturaEmitida.filename)
                    }
                    className="py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCompartirPdfVenta(
                        ultimaFacturaEmitida.venta,
                        ultimaFacturaEmitida.blob,
                        ultimaFacturaEmitida.filename
                      )
                    }
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Compartir WhatsApp</span>
                  </button>
                </div>
              </div>
            )}

            {avisoPresupuestoConvertido && (
              <div className="p-3 rounded-2xl bg-petroleo-50 border border-petroleo/25 text-xs font-bold text-petroleo space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span>{avisoPresupuestoConvertido}</span>
                  <button
                    type="button"
                    onClick={() => setAvisoPresupuestoConvertido('')}
                    className="text-petroleo/70 hover:text-petroleo shrink-0"
                    aria-label="Cerrar aviso"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {itemsFactura.length > 0 && (
                  <div className="bg-white rounded-xl p-2.5 border border-petroleo/15 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase text-slate-500">
                        Renglones preservados para la tabla PDF ({itemsFactura.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setItemsFactura([])}
                        className="text-[10px] font-bold text-slate-500 underline"
                      >
                        Usar renglón único
                      </button>
                    </div>
                    {itemsFactura.map((it, idx) => (
                      <div key={idx} className="flex items-center justify-between text-[11px] text-slate-700">
                        <span className="truncate pr-2">
                          {it.cantidad}x {it.descripcion}
                        </span>
                        <span className="font-bold shrink-0">
                          {formatARS(it.cantidad * it.precioUnitario)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

        {/* DICTADO INTELIGENTE POR VOZ (es-AR) */}
        <VoiceInputButton
          titulo="Dictar factura por voz"
          ejemplo="Ej: Factura C a Consumidor Final por servicios de diseño, 120.000 pesos por transferencia"
          onResultadoFinal={handleDictadoFactura}
        />

        {avisoVoz && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-900 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{avisoVoz}</span>
            </div>
            <button
              type="button"
              onClick={() => setAvisoVoz('')}
              className="text-emerald-700 hover:text-emerald-950 shrink-0"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 1. Selector Factura C / Nota de Crédito C */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
          <button
            type="button"
            onClick={() => setTipoComprobante('Factura C')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              tipoComprobante === 'Factura C'
                ? 'bg-petroleo text-white shadow-sm'
                : 'text-slate-600 hover:text-petroleo'
            }`}
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Factura C</span>
          </button>
          <button
            type="button"
            onClick={() => setTipoComprobante('Nota de Crédito C')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
              tipoComprobante === 'Nota de Crédito C'
                ? 'bg-ladrillo text-white shadow-sm'
                : 'text-slate-600 hover:text-ladrillo'
            }`}
          >
            <FileMinus2 className="w-4 h-4" />
            <span>Nota de Crédito C</span>
          </button>
        </div>

        {/* 2. Formulario guiado */}
        <form onSubmit={validarYConfirmar} className="space-y-4">
          {tipoComprobante === 'Nota de Crédito C' && (
            <div className="p-3.5 rounded-2xl bg-ladrillo-50 border border-ladrillo/30 space-y-1.5">
              <label className="block text-xs font-extrabold text-ladrillo-dark">
                Número de Factura C asociada *
              </label>
              <input
                type="text"
                required
                value={facturaAsociada}
                onChange={(e) => setFacturaAsociada(e.target.value)}
                placeholder="Ej: 0002-00000418"
                className="w-full px-3.5 py-2.5 rounded-xl border-2 border-ladrillo/40 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:border-ladrillo"
              />
            </div>
          )}

          {/* Concepto y Fecha */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">Concepto</label>
              <div className="grid grid-cols-2 gap-1.5">
                {['Servicios', 'Productos'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setConcepto(c)}
                    className={`py-2.5 rounded-xl text-xs font-extrabold border-2 transition ${
                      concepto === c
                        ? 'bg-petroleo-50 border-petroleo text-petroleo'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                Fecha comprobante
              </label>
              <input
                type="date"
                required
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-petroleo"
              />
            </div>
          </div>

          {concepto === 'Servicios' && (
            <div className="grid grid-cols-2 gap-3 bg-[#F8FAFC] p-3 rounded-2xl border border-slate-200">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  Servicio Desde
                </label>
                <input
                  type="date"
                  required
                  value={fechaDesde}
                  onChange={(e) => setFechaDesde(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  Servicio Hasta
                </label>
                <input
                  type="date"
                  required
                  value={fechaHasta}
                  onChange={(e) => setFechaHasta(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>
            </div>
          )}

          {/* Receptor */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-slate-700">Receptor</label>
              <span className="text-[10px] font-semibold text-slate-500">
                Tope sin DNI: {formatARS(TOPE_CONSUMIDOR_FINAL)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {['Consumidor Final', 'CUIT / DNI específico'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setReceptorTipo(opt)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border-2 transition ${
                    receptorTipo === opt
                      ? 'bg-petroleo-50 border-petroleo text-petroleo'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>

            {receptorTipo === 'CUIT / DNI específico' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={receptorDocumento}
                  onChange={(e) => setReceptorDocumento(e.target.value)}
                  placeholder="CUIT o DNI del cliente *"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-bold focus:outline-none focus:border-petroleo"
                />
                <input
                  type="text"
                  value={receptorNombre}
                  onChange={(e) => setReceptorNombre(e.target.value)}
                  placeholder="Nombre o Razón Social (opc.)"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-medium focus:outline-none focus:border-petroleo"
                />
              </div>
            )}

            {superaTopeCF && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-extrabold">
                    Supera el tope para Consumidor Final ({formatARS(TOPE_CONSUMIDOR_FINAL)}).
                  </p>
                  <p className="text-[11px]">
                    Por normativa ARCA debés identificar al receptor con DNI o CUIT.
                  </p>
                  <button
                    type="button"
                    onClick={() => setReceptorTipo('CUIT / DNI específico')}
                    className="text-[11px] font-extrabold bg-amber-600 text-white px-3 py-1 rounded-lg"
                  >
                    Cargar DNI / CUIT ahora
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Condición de venta */}
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1">
              Condición de venta
            </label>
            <select
              value={condicionVenta}
              onChange={(e) => setCondicionVenta(e.target.value)}
              className="w-full px-3.5 py-3 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm font-semibold focus:outline-none focus:border-petroleo"
            >
              {CONDICIONES_VENTA.map((cv) => (
                <option key={cv} value={cv}>{cv}</option>
              ))}
            </select>
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1">
              Descripción del comprobante *
            </label>
            <textarea
              rows={2}
              required
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej: Honorarios por servicios de diseño y consultoría — Noviembre 2026"
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 text-sm focus:outline-none focus:border-petroleo resize-none"
            />
          </div>

          {/* Importe Total */}
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1">
              Importe Total ($) *
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-petroleo font-black text-lg">
                $
              </span>
              <input
                type="text"
                inputMode="decimal"
                required
                value={importeStr}
                onChange={(e) => setImporteStr(e.target.value)}
                placeholder="Ej: 450000"
                className="w-full pl-9 pr-4 py-3.5 rounded-2xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-lg font-black text-petroleo focus:outline-none focus:border-petroleo"
              />
            </div>
            {importeNum > 0 && (
              <p className="text-[11px] font-bold text-slate-500 mt-1">
                Total formateado: <strong className="text-petroleo">{formatARS(importeNum)}</strong>
              </p>
            )}
          </div>

          {errorForm && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorForm}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-4 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-sm shadow-md transition active:scale-[0.99]"
          >
            Solicitar {tipoComprobante}
          </button>
        </form>
      </section>

      {/* 3. ÚLTIMAS 3 SOLICITUDES */}
      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-petroleo">Últimas 3 solicitudes</h3>
          <span className="text-[11px] font-bold text-slate-500">Estado en tiempo real</span>
        </div>

        {ultimas3.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-4 bg-slate-50 rounded-2xl">
            Todavía no hay solicitudes de comprobantes registradas.
          </p>
        ) : (
          <div className="space-y-2.5">
            {ultimas3.map((v) => {
              const emitida = String(v.estado || '').toLowerCase().includes('emitida') || Boolean(v.cae);
              return (
                <div
                  key={v.id}
                  className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-petroleo">
                      {v.tipoComprobante}{' '}
                      {v.numeroComprobante && !v.numeroComprobante.includes('Pendiente')
                        ? `• ${v.numeroComprobante}`
                        : ''}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                        emitida
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-amber-100 text-amber-900 border-amber-200'
                      }`}
                    >
                      {emitida ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      {emitida ? 'Emitida con CAE' : 'Solicitada'}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-700 truncate">
                    {v.receptorNombre || v.receptorTipo} — {v.descripcion}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span>
                      {formatFechaAR(v.fecha)}
                      {v.cae ? ` • CAE: ${v.cae}` : ''}
                    </span>
                    <strong className="text-sm font-black text-slate-900">{formatARS(v.importe)}</strong>
                  </div>

                  {emitida && (
                    <div className="grid grid-cols-2 gap-2 pt-1.5">
                      <button
                        type="button"
                        onClick={() => handleVerDescargarPdfVenta(v)}
                        className="py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Ver / Descargar PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCompartirPdfVenta(v)}
                        className="py-2.5 px-3 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                      >
                        <Share2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Compartir</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* MODAL CONFIRMACIÓN SEGURA */}
      {modalConfirmacion && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-hueso" />
                <h4 className="font-extrabold text-base">Confirmar solicitud</h4>
              </div>
              <button
                type="button"
                onClick={() => setModalConfirmacion(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* En modo MANUAL_WEB muestra el cartel amarillo de revisión del estudio; en AUTOMATICO_WS se oculta */}
              {!esModoAutomatico ? (
                <div className="rounded-2xl p-3 flex items-start gap-2.5 text-xs border bg-hueso/80 border-hueso-border text-petroleo">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-ladrillo" />
                  <p>
                    Por seguridad, el comprobante se envía como <strong>“Solicitada”</strong> para que el estudio verifique los datos antes de emitir en ARCA.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl p-3 flex items-start gap-2.5 text-xs border bg-petroleo-50 border-petroleo/25 text-petroleo">
                  <Fingerprint className="w-4 h-4 shrink-0 mt-0.5 text-ladrillo" />
                  <p>
                    <strong>Emisión automática ARCA con seguridad biométrica:</strong> al confirmar te pediremos tu{' '}
                    <strong>huella, rostro o PIN del celular</strong> antes de emitir la <strong>{tipoComprobante}</strong>.
                  </p>
                </div>
              )}

              {errorModal && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorModal}</span>
                </div>
              )}

              <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
                <FilaResumen label="Comprobante" valor={tipoComprobante} destacado />
                {tipoComprobante === 'Nota de Crédito C' && (
                  <FilaResumen label="Factura asociada" valor={facturaAsociada} />
                )}
                <FilaResumen label="Fecha" valor={formatFechaAR(fecha)} />
                <FilaResumen
                  label="Concepto"
                  valor={
                    concepto === 'Servicios'
                      ? `Servicios (${formatFechaAR(fechaDesde)} al ${formatFechaAR(fechaHasta)})`
                      : 'Productos'
                  }
                />
                <FilaResumen
                  label="Receptor"
                  valor={
                    receptorTipo === 'Consumidor Final'
                      ? 'Consumidor Final'
                      : `${receptorNombre || 'Cliente'} (${receptorDocumento})`
                  }
                />
                <FilaResumen label="Condición" valor={condicionVenta} />
                <FilaResumen label="Descripción" valor={descripcion} />
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                  <span className="font-extrabold text-slate-700">Importe Total</span>
                  <span className="text-lg font-black text-petroleo">{formatARS(importeNum)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setModalConfirmacion(false)}
                  className="py-3.5 rounded-2xl border-2 border-slate-200 text-slate-700 font-extrabold text-xs hover:bg-slate-50"
                >
                  Editar datos
                </button>
                <button
                  type="button"
                  disabled={enviando || verificandoBio}
                  onClick={handleConfirmarEnvio}
                  className="py-3.5 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark disabled:opacity-60 text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-1.5"
                >
                  {esModoAutomatico && <Fingerprint className="w-4 h-4 shrink-0" />}
                  <span>
                    {verificandoBio
                      ? 'Validando huella...'
                      : enviando
                        ? esModoAutomatico
                          ? 'Emitiendo en ARCA...'
                          : 'Enviando...'
                        : esModoAutomatico
                          ? 'Validar huella y Emitir'
                          : 'Confirmar envío'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* MODAL MI MARCA Y DISEÑO (disponible desde Facturas ARCA y Presupuestos) */}
      <MarcaDisenoModal
        key={`${cliente?.CUIT || 'cli'}-${modalDisenoAbierto}`}
        abierto={modalDisenoAbierto}
        cliente={cliente}
        disenoInicial={disenoMarca}
        onGuardar={handleGuardarDiseno}
        onCerrar={() => setModalDisenoAbierto(false)}
      />
    </div>
  );
}

function FilaResumen({ label, valor, destacado = false }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-slate-500 font-semibold shrink-0">{label}:</span>
      <span className={`text-right ${destacado ? 'font-black text-petroleo' : 'font-bold text-slate-800'}`}>
        {valor}
      </span>
    </div>
  );
}
