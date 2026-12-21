import { cleanCUIT } from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

/**
 * Paleta curada y legible para comprobantes del cliente (8 colores de buen contraste).
 */
export const COLORES_MARCA_CLIENTE = [
  { id: 'petroleo', nombre: 'Azul Petróleo', hex: '#0F4C5C' },
  { id: 'ladrillo', nombre: 'Naranja Ladrillo', hex: '#E36414' },
  { id: 'marino', nombre: 'Azul Marino', hex: '#1E3A8A' },
  { id: 'bosque', nombre: 'Verde Bosque', hex: '#065F46' },
  { id: 'borgona', nombre: 'Borgoña', hex: '#881337' },
  { id: 'grafito', nombre: 'Grafito', hex: '#1E293B' },
  { id: 'violeta', nombre: 'Violeta', hex: '#4C1D95' },
  { id: 'teal', nombre: 'Verde Azulado', hex: '#0F766E' }
];

/**
 * 3 plantillas limpias compartidas entre Presupuesto, Factura C y Nota de Crédito C.
 */
export const ESTILOS_PLANTILLA = [
  {
    id: 'clasico',
    nombre: 'Clásico',
    descripcion: 'Blanco sobrio, bordes limpios e ideal para imprimir.'
  },
  {
    id: 'moderno',
    nombre: 'Moderno',
    descripcion: 'Encabezado destacado en tu color de marca y bloques claros.'
  },
  {
    id: 'minimalista',
    nombre: 'Minimalista',
    descripcion: 'Tipografía aireada con un acento sutil de tu color.'
  }
];

/**
 * Normaliza estilos heredados ('ondas', 'dinamico') a 'moderno' para compatibilidad hacia atrás.
 */
export function normalizarEstiloPlantilla(estilo = 'clasico') {
  const clean = String(estilo || 'clasico').trim().toLowerCase();
  if (clean === 'clasico' || clean === 'moderno' || clean === 'minimalista') {
    return clean;
  }
  if (clean === 'ondas' || clean === 'dinamico') {
    return 'moderno';
  }
  return 'clasico';
}

export function hexARgb(hex = '#0F4C5C') {
  const limpio = String(hex || '#0F4C5C').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(limpio)) return [15, 76, 92];
  return [
    parseInt(limpio.slice(0, 2), 16),
    parseInt(limpio.slice(2, 4), 16),
    parseInt(limpio.slice(4, 6), 16)
  ];
}

export function calcularLuminanciaRelativa(rgb = [15, 76, 92]) {
  const canales = (Array.isArray(rgb) ? rgb : [15, 76, 92]).slice(0, 3).map((v) => {
    const c = Math.max(0, Math.min(255, Number(v) || 0)) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2];
}

/**
 * Devuelve color de texto de alto contraste (blanco o gris muy oscuro) para cualquier color de fondo.
 */
export function obtenerTextoContrasteRgb(rgb = [15, 76, 92]) {
  const lum = calcularLuminanciaRelativa(rgb);
  // Contraste frente a blanco (1.0) vs negro (#111827 lum ~0.01)
  return lum > 0.36 ? [17, 24, 39] : [255, 255, 255];
}

export function obtenerTextoContrasteHex(hex = '#0F4C5C') {
  const lum = calcularLuminanciaRelativa(hexARgb(hex));
  return lum > 0.36 ? '#111827' : '#FFFFFF';
}

export const CONDICIONES_IVA_OPCIONES = [
  'Responsable Monotributo',
  'IVA Responsable Inscripto',
  'IVA Sujeto Exento'
];

export const DISENO_DEFAULT = {
  logoDataUrl: '',
  estilo: 'clasico',
  colorPrincipal: '#0F4C5C',
  nombreComercial: '',
  whatsapp: '',
  instagramWeb: '',
  domicilioComercial: '',
  pieComercial: '',
  ingresosBrutos: '',
  inicioActividades: '',
  condicionIva: 'Responsable Monotributo'
};

function keyDiseno(cuit) {
  const c = cleanCUIT(cuit) || 'default';
  return `gr_marca_diseno_v1_${c}`;
}

function keyPresupuestos(cuit) {
  const c = cleanCUIT(cuit) || 'default';
  return `gr_presupuestos_v1_${c}`;
}

function keyPresupuestosSeq(cuit) {
  const c = cleanCUIT(cuit) || 'default';
  return `gr_presupuestos_seq_v1_${c}`;
}

export function leerDisenoCliente(cuit, cliente = null) {
  const cuitLimpio = cleanCUIT(cuit);
  const guardado = cuitLimpio.length === 11 ? leerJsonSeguro(keyDiseno(cuitLimpio), null) : null;
  const base = {
    ...DISENO_DEFAULT,
    nombreComercial: cliente?.NombreFantasia || cliente?.Cliente || '',
    domicilioComercial: cliente?.Localidad ? `${cliente.Localidad}, Argentina` : 'Salta, Argentina',
    ingresosBrutos: cuitLimpio || ''
  };
  if (!guardado || typeof guardado !== 'object') return base;
  return {
    ...base,
    ...guardado,
    estilo: normalizarEstiloPlantilla(guardado.estilo),
    colorPrincipal: /^#[0-9a-fA-F]{6}$/.test(String(guardado.colorPrincipal || ''))
      ? guardado.colorPrincipal
      : DISENO_DEFAULT.colorPrincipal
  };
}

/**
 * Devuelve el diseño efectivo para emitir PDFs.
 * Si el plan no habilita personalización (`permiteDiseno === false`), vuelve al
 * formato estándar `Clásico` sin logo ni colores custom sin bloquear la emisión.
 */
export function leerDisenoEfectivoCliente(cuit, cliente = null, permiteDiseno = true) {
  const cuitLimpio = cleanCUIT(cuit);
  const estandar = {
    ...DISENO_DEFAULT,
    estilo: 'clasico',
    colorPrincipal: '#0F4C5C',
    logoDataUrl: '',
    nombreComercial: cliente?.NombreFantasia || cliente?.Cliente || '',
    domicilioComercial: cliente?.Localidad ? `${cliente.Localidad}, Argentina` : 'Salta, Argentina',
    ingresosBrutos: cuitLimpio || '',
    whatsapp: '',
    instagramWeb: '',
    pieComercial: ''
  };
  if (!permiteDiseno) {
    const guardado = cuitLimpio.length === 11 ? leerJsonSeguro(keyDiseno(cuitLimpio), null) : null;
    if (guardado && typeof guardado === 'object') {
      return {
        ...estandar,
        ingresosBrutos: guardado.ingresosBrutos || estandar.ingresosBrutos,
        inicioActividades: guardado.inicioActividades || '',
        condicionIva: guardado.condicionIva || estandar.condicionIva
      };
    }
    return estandar;
  }
  return leerDisenoCliente(cuit, cliente);
}

export function guardarDisenoCliente(cuit, diseno) {
  const limpio = {
    ...DISENO_DEFAULT,
    ...diseno,
    estilo: normalizarEstiloPlantilla(diseno?.estilo),
    colorPrincipal: /^#[0-9a-fA-F]{6}$/.test(String(diseno?.colorPrincipal || ''))
      ? diseno.colorPrincipal
      : DISENO_DEFAULT.colorPrincipal
  };
  guardarJsonSeguro(keyDiseno(cuit), limpio);
  return limpio;
}

/**
 * Redimensiona un logotipo en <canvas> a un máximo de 320px de ancho en PNG/JPEG liviano
 * para incrustarlo de forma rápida y nítida en los PDFs generados con jsPDF.
 */
export function redimensionarLogoCliente(file, maxPx = 320) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || !file.type.startsWith('image/')) {
      reject(new Error('Seleccioná una imagen válida (PNG, JPG o WEBP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo del logotipo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('La imagen del logotipo está dañada o no es compatible.'));
      img.onload = () => {
        try {
          const origW = img.naturalWidth || img.width || 1;
          const origH = img.naturalHeight || img.height || 1;
          const ratio = Math.min(1, maxPx / Math.max(origW, origH));
          const targetW = Math.max(1, Math.round(origW * ratio));
          const targetH = Math.max(1, Math.round(origH * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Tu navegador no soporta procesamiento en canvas.'));
            return;
          }

          const esJpeg = /image\/jpe?g/i.test(file.type);
          if (esJpeg) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, targetW, targetH);
          } else {
            ctx.clearRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);

          let dataUrl = esJpeg
            ? canvas.toDataURL('image/jpeg', 0.86)
            : canvas.toDataURL('image/png');

          // Si el PNG supera 220KB en base64, comprimir a JPEG liviano sobre fondo blanco
          if (!esJpeg && dataUrl.length > 290000) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          }

          resolve({
            dataUrl,
            width: targetW,
            height: targetH
          });
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// HISTORIAL LOCAL Y NUMERACIÓN CORRELATIVA DE PRESUPUESTOS (P-0001-00000001)
// ============================================================================

export function formatearNumeroPresupuesto(secuencia) {
  const num = Math.max(1, Number(secuencia) || 1);
  return `P-0001-${String(num).padStart(8, '0')}`;
}

export function previsualizarSiguienteNumeroPresupuesto(cuit) {
  const actual = Number(leerJsonSeguro(keyPresupuestosSeq(cuit), 0)) || 0;
  return formatearNumeroPresupuesto(actual + 1);
}

export function consumirSiguienteNumeroPresupuesto(cuit) {
  const actual = Number(leerJsonSeguro(keyPresupuestosSeq(cuit), 0)) || 0;
  const siguiente = actual + 1;
  guardarJsonSeguro(keyPresupuestosSeq(cuit), siguiente);
  return formatearNumeroPresupuesto(siguiente);
}

export function leerPresupuestosCliente(cuit) {
  const cuitLimpio = cleanCUIT(cuit);
  if (cuitLimpio.length !== 11) return [];
  const lista = leerJsonSeguro(keyPresupuestos(cuitLimpio), []);
  return Array.isArray(lista) ? lista : [];
}

export function guardarPresupuestoCliente(cuit, presupuesto) {
  const lista = leerPresupuestosCliente(cuit);
  const registro = {
    ...presupuesto,
    estado: presupuesto?.estado || 'Enviado'
  };
  const actualizada = [registro, ...lista.filter((p) => p.id !== registro.id)].slice(0, 50);
  guardarJsonSeguro(keyPresupuestos(cuit), actualizada);
  return actualizada;
}

export function actualizarPresupuestoCliente(cuit, id, patch = {}) {
  const lista = leerPresupuestosCliente(cuit);
  if (!id) return lista;
  const actualizada = lista.map((p) => {
    if (!p || p.id !== id) return p;
    return {
      ...p,
      ...(patch && typeof patch === 'object' ? patch : {}),
      actualizadoEn: new Date().toISOString()
    };
  });
  guardarJsonSeguro(keyPresupuestos(cuit), actualizada);
  return actualizada;
}

export function eliminarPresupuestoCliente(cuit, id) {
  const lista = leerPresupuestosCliente(cuit);
  const actualizada = lista.filter((p) => p.id !== id);
  guardarJsonSeguro(keyPresupuestos(cuit), actualizada);
  return actualizada;
}

// ============================================================================
// PERSISTENCIA LOCAL DE ÍTEMS DETALLADOS DE FACTURAS EMITIDAS DESDE PRESUPUESTO
// ============================================================================

function keyItemsFacturas(cuit) {
  const c = cleanCUIT(cuit) || 'default';
  return `gr_facturas_items_v1_${c}`;
}

export function guardarItemsFacturaLocal(cuit, claves = [], items = []) {
  if (!Array.isArray(items) || items.length === 0) return;
  const mapa = leerJsonSeguro(keyItemsFacturas(cuit), {});
  const copia = mapa && typeof mapa === 'object' ? { ...mapa } : {};
  const limpios = items.map((it) => ({
    descripcion: String(it.descripcion || 'Ítem').trim(),
    cantidad: Number(it.cantidad) || 1,
    precioUnitario: Number(it.precioUnitario) || 0
  }));

  claves
    .map((k) => String(k || '').trim())
    .filter(Boolean)
    .forEach((k) => {
      copia[k] = limpios;
    });

  // Conservar como máximo las últimas 80 claves para mantener localStorage liviano
  const keys = Object.keys(copia);
  if (keys.length > 80) {
    keys.slice(0, keys.length - 80).forEach((k) => delete copia[k]);
  }
  guardarJsonSeguro(keyItemsFacturas(cuit), copia);
}

export function leerItemsFacturaLocal(cuit, { cae, numeroComprobante, id } = {}) {
  const cuitLimpio = cleanCUIT(cuit);
  if (cuitLimpio.length !== 11) return null;
  const mapa = leerJsonSeguro(keyItemsFacturas(cuitLimpio), null);
  if (!mapa || typeof mapa !== 'object') return null;
  const candidatas = [cae, numeroComprobante, id]
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  for (const k of candidatas) {
    if (Array.isArray(mapa[k]) && mapa[k].length > 0) return mapa[k];
  }
  return null;
}

function keyMetaFacturas(cuit) {
  const c = cleanCUIT(cuit) || 'default';
  return `gr_facturas_meta_v1_${c}`;
}

export function guardarMetaFacturaLocal(cuit, claves = [], meta = {}) {
  if (!meta || typeof meta !== 'object') return;
  const mapa = leerJsonSeguro(keyMetaFacturas(cuit), {});
  const copia = mapa && typeof mapa === 'object' ? { ...mapa } : {};
  const limpio = {
    receptorNombre: String(meta.receptorNombre || '').trim(),
    receptorDocumento: String(meta.receptorDocumento || '').replace(/\D/g, ''),
    receptorDomicilio: String(meta.receptorDomicilio || '').trim(),
    condicionIvaReceptorId: Number(meta.condicionIvaReceptorId) || null,
    condicionIvaDescripcion: String(
      meta.condicionIvaDescripcion || meta.condicionIvaTexto || meta.condicionIva || ''
    ).trim(),
    docTipo: meta.docTipo !== undefined && meta.docTipo !== null ? Number(meta.docTipo) : null,
    docNro: meta.docNro !== undefined && meta.docNro !== null ? Number(meta.docNro) : null,
    cbteTipo: Number(meta.cbteTipo) || null,
    condicionVenta: String(meta.condicionVenta || '').trim(),
    concepto: String(meta.concepto || '').trim(),
    conceptoCodigo: Number(meta.conceptoCodigo) || null,
    fechaDesde: String(meta.fechaDesde || '').trim(),
    fechaHasta: String(meta.fechaHasta || '').trim(),
    vtoCae: String(
      meta.vtoCae ||
        meta.caeVto ||
        meta.caeFchVto ||
        meta.fechaVtoCae ||
        meta.vencimientoCae ||
        ''
    ).trim(),
    cae: String(meta.cae || '').trim()
  };

  claves
    .map((k) => String(k || '').trim())
    .filter(Boolean)
    .forEach((k) => {
      copia[k] = limpio;
    });

  const keys = Object.keys(copia);
  if (keys.length > 80) {
    keys.slice(0, keys.length - 80).forEach((k) => delete copia[k]);
  }
  guardarJsonSeguro(keyMetaFacturas(cuit), copia);
}

export function leerMetaFacturaLocal(cuit, { cae, numeroComprobante, id } = {}) {
  const cuitLimpio = cleanCUIT(cuit);
  if (cuitLimpio.length !== 11) return null;
  const mapa = leerJsonSeguro(keyMetaFacturas(cuitLimpio), null);
  if (!mapa || typeof mapa !== 'object') return null;
  const candidatas = [cae, numeroComprobante, id]
    .map((k) => String(k || '').trim())
    .filter(Boolean);
  for (const k of candidatas) {
    if (mapa[k] && typeof mapa[k] === 'object') return mapa[k];
  }
  return null;
}

export function blobABase64(blob) {
  return new Promise((resolve, reject) => {
    if (!blob) {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo convertir el PDF a Base64.'));
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const base64 = res.includes(',') ? res.split(',').pop().trim() : res.trim();
      resolve(base64);
    };
    reader.readAsDataURL(blob);
  });
}
