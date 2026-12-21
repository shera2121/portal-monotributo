import { cleanCUIT } from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

/**
 * Paleta exclusiva para comprobantes del cliente (diferenciada de los colores
 * institucionales del Estudio: #0F4C5C, #E36414, #FBF8CC).
 */
export const COLORES_MARCA_CLIENTE = [
  { id: 'negro', nombre: 'Negro Clásico', hex: '#111827' },
  { id: 'esmeralda', nombre: 'Verde Esmeralda', hex: '#047857' },
  { id: 'celeste', nombre: 'Celeste Acero', hex: '#0284C7' },
  { id: 'indigo', nombre: 'Índigo', hex: '#4338CA' },
  { id: 'cafe', nombre: 'Marrón Café', hex: '#78350F' }
];

export const ESTILOS_PLANTILLA = [
  {
    id: 'clasico',
    nombre: 'Clásico',
    descripcion: 'Bloque superior redondeado, encabezados sólidos y barra inferior recta.'
  },
  {
    id: 'ondas',
    nombre: 'Ondas',
    descripcion: 'Ondas curvas suaves en encabezado y pie con totales suavizados.'
  },
  {
    id: 'minimalista',
    nombre: 'Minimalista',
    descripcion: 'Línea divisoria fina, tabla oscura neutra y acento geométrico discreto.'
  },
  {
    id: 'dinamico',
    nombre: 'Dinámico',
    descripcion: 'Cinta diagonal superior, ondas inferiores y saludo cordial en observaciones.'
  }
];

export const CONDICIONES_IVA_OPCIONES = [
  'Responsable Monotributo',
  'IVA Responsable Inscripto',
  'IVA Sujeto Exento'
];

export const DISENO_DEFAULT = {
  logoDataUrl: '',
  estilo: 'clasico',
  colorPrincipal: '#111827',
  nombreComercial: '',
  domicilioComercial: '',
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
    estilo: ESTILOS_PLANTILLA.some((e) => e.id === guardado.estilo)
      ? guardado.estilo
      : DISENO_DEFAULT.estilo,
    colorPrincipal: /^#[0-9a-fA-F]{6}$/.test(String(guardado.colorPrincipal || ''))
      ? guardado.colorPrincipal
      : DISENO_DEFAULT.colorPrincipal
  };
}

export function guardarDisenoCliente(cuit, diseno) {
  const limpio = {
    ...DISENO_DEFAULT,
    ...diseno,
    estilo: ESTILOS_PLANTILLA.some((e) => e.id === diseno?.estilo)
      ? diseno.estilo
      : DISENO_DEFAULT.estilo,
    colorPrincipal: /^#[0-9a-fA-F]{6}$/.test(String(diseno?.colorPrincipal || ''))
      ? diseno.colorPrincipal
      : DISENO_DEFAULT.colorPrincipal
  };
  guardarJsonSeguro(keyDiseno(cuit), limpio);
  return limpio;
}

/**
 * Redimensiona un logotipo en <canvas> a un máximo de 400px en PNG/JPEG liviano
 * para incrustarlo de forma rápida y nítida en los PDFs generados con jsPDF.
 */
export function redimensionarLogoCliente(file, maxPx = 400) {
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
