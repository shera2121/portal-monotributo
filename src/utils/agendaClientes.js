/**
 * ============================================================================
 * AGENDA DE CLIENTES — PERSISTENCIA LOCAL + FUSIÓN CON BACKEND (@52)
 * ============================================================================
 * Combina automáticamente los receptores devueltos por obtenerAgendaYUltimasFacturas()
 * con contactos agregados o editados manualmente por el contribuyente (localStorage
 * aislado por CUIT), y provee búsqueda rápida de WhatsApp para PendientesTab.
 */

import { cleanCUIT, normalizarTextoSinAcentos, parseMontoSeguro } from './fiscalCalculations.js';
import { resolverCondicionIvaRG5616 } from './rg5616.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

const MANUAL_AGENDA_PREFIX = 'gr_clientes_manuales_v1_';

export const OPCIONES_IVA_AGENDA = [
  { id: 5, label: 'Consumidor Final', descripcion: 'Consumidor Final' },
  { id: 6, label: 'Monotributo', descripcion: 'Responsable Monotributo' },
  { id: 1, label: 'Responsable Inscripto', descripcion: 'IVA Responsable Inscripto' },
  { id: 4, label: 'Exento', descripcion: 'IVA Sujeto Exento' }
];

/**
 * Normaliza un número telefónico al formato WhatsApp Argentina para usar directo en https://wa.me/
 * - Limpia espacios, guiones, paréntesis y símbolo +
 * - Quita prefijos 00 o 0 inicial local
 * - Convierte números locales de 10 dígitos (ej. 3875123456 o 1151234567) anteponiendo 549
 * - Convierte 54 + 10 dígitos (sin el 9 móvil) en 549 + 10 dígitos
 * - Limpia el "15" móvil local si vino cargado (ej. 387155123456 -> 5493875123456)
 */
export function normalizarTelefonoWhatsAppAR(tel = '') {
  let digits = String(tel || '').replace(/\D/g, '');
  if (!digits) return '';

  // Prefijo internacional 0054...
  if (digits.startsWith('0054')) {
    digits = digits.slice(2);
  }
  // 540... (error común al pegar 54 + 0 + característica)
  if (digits.startsWith('540') && digits.length >= 13) {
    digits = `54${digits.slice(3)}`;
  }
  // 0 inicial en número local argentino (ej. 03875123456 -> 3875123456)
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 13)) {
    digits = digits.slice(1);
  }

  // Formato con "15" móvil sin código país (12 dígitos: cód. área + 15 + abonado)
  if (digits.length === 12 && !digits.startsWith('54')) {
    if (digits.startsWith('1115')) {
      digits = `11${digits.slice(4)}`;
    } else if (digits.slice(3, 5) === '15') {
      digits = `${digits.slice(0, 3)}${digits.slice(5)}`;
    } else if (digits.slice(4, 6) === '15') {
      digits = `${digits.slice(0, 4)}${digits.slice(6)}`;
    }
  }

  // Formato 54 + cód. área + 15 + abonado (14 dígitos)
  if (digits.length === 14 && digits.startsWith('54') && !digits.startsWith('549')) {
    const sin54 = digits.slice(2);
    if (sin54.startsWith('1115')) {
      return `54911${sin54.slice(4)}`;
    }
    if (sin54.slice(3, 5) === '15') {
      return `549${sin54.slice(0, 3)}${sin54.slice(5)}`;
    }
    if (sin54.slice(4, 6) === '15') {
      return `549${sin54.slice(0, 4)}${sin54.slice(6)}`;
    }
  }

  // Número local argentino de 10 dígitos -> anteponer 549
  if (digits.length === 10) {
    return `549${digits}`;
  }

  // 54 + 10 dígitos sin el 9 móvil -> 549 + 10 dígitos
  if (digits.length === 12 && digits.startsWith('54') && !digits.startsWith('549')) {
    return `549${digits.slice(2)}`;
  }

  return digits;
}

export function limpiarTelefonoWhatsApp(tel = '') {
  return normalizarTelefonoWhatsAppAR(tel);
}

export function formatearCondicionIvaAgenda(condId, condTexto = '') {
  const res = resolverCondicionIvaRG5616(condId, condTexto);
  if (res) {
    const opt = OPCIONES_IVA_AGENDA.find((o) => o.id === res.id);
    return {
      id: res.id,
      label: opt ? opt.label : res.descripcion,
      descripcion: res.descripcion
    };
  }
  const norm = normalizarTextoSinAcentos(condTexto);
  if (norm.includes('monotrib')) return OPCIONES_IVA_AGENDA[1];
  if (norm.includes('inscript')) return OPCIONES_IVA_AGENDA[2];
  if (norm.includes('exent')) return OPCIONES_IVA_AGENDA[3];
  return OPCIONES_IVA_AGENDA[0];
}

function claveContacto(docRaw, razonSocialRaw) {
  const doc = String(docRaw || '').replace(/\D/g, '');
  if (doc.length >= 7) return `doc:${doc}`;
  const nom = normalizarTextoSinAcentos(razonSocialRaw || '');
  return nom ? `nom:${nom}` : '';
}

export function leerContactosManuales(cuitContribuyente) {
  const cuit = cleanCUIT(cuitContribuyente);
  if (!cuit) return [];
  const data = leerJsonSeguro(`${MANUAL_AGENDA_PREFIX}${cuit}`, []);
  return Array.isArray(data) ? data : [];
}

export function guardarContactosManuales(cuitContribuyente, lista) {
  const cuit = cleanCUIT(cuitContribuyente);
  if (!cuit) return;
  guardarJsonSeguro(`${MANUAL_AGENDA_PREFIX}${cuit}`, Array.isArray(lista) ? lista : []);
}

export function upsertContactoManual(cuitContribuyente, contacto) {
  const actuales = leerContactosManuales(cuitContribuyente);
  const doc = String(contacto?.documento || contacto?.cuit || contacto?.dni || '').replace(/\D/g, '');
  const razonSocial = String(contacto?.razonSocial || '').trim();
  const ivaObj = formatearCondicionIvaAgenda(
    contacto?.condicionIvaReceptorId,
    contacto?.condicionIva
  );

  const registro = {
    id: String(contacto?.id || `CLI-${Date.now()}`),
    razonSocial,
    documento: doc,
    cuit: doc.length === 11 ? doc : '',
    dni: doc.length >= 7 && doc.length <= 8 ? doc : '',
    condicionIva: ivaObj.descripcion,
    condicionIvaLabel: ivaObj.label,
    condicionIvaReceptorId: ivaObj.id,
    domicilio: String(contacto?.domicilio || '').trim(),
    whatsapp: String(contacto?.whatsapp || '').trim(),
    email: String(contacto?.email || '').trim(),
    claveOrigen: String(contacto?.claveOrigen || claveContacto(doc, razonSocial)),
    actualizadoEn: Date.now()
  };

  const claveNueva = claveContacto(doc, razonSocial);
  const idx = actuales.findIndex(
    (c) =>
      c.id === registro.id ||
      (registro.claveOrigen && c.claveOrigen === registro.claveOrigen) ||
      (claveNueva && claveContacto(c.documento || c.cuit || c.dni, c.razonSocial) === claveNueva)
  );

  const siguiente = [...actuales];
  if (idx >= 0) {
    siguiente[idx] = { ...siguiente[idx], ...registro };
  } else {
    siguiente.unshift(registro);
  }

  guardarContactosManuales(cuitContribuyente, siguiente);
  return siguiente;
}

export function eliminarContactoManual(cuitContribuyente, idContacto) {
  const actuales = leerContactosManuales(cuitContribuyente);
  const filtrados = actuales.filter((c) => c.id !== idContacto);
  guardarContactosManuales(cuitContribuyente, filtrados);
  return filtrados;
}

/**
 * Fusiona los receptores frecuentes de ARCA/Planilla con los contactos manuales/editados
 * y calcula un listado unificado sin duplicados.
 */
export function combinarAgendaClientes(clientesFrecuentes = [], contactosManuales = []) {
  const mapa = new Map();

  for (const cf of Array.isArray(clientesFrecuentes) ? clientesFrecuentes : []) {
    if (!cf || typeof cf !== 'object') continue;
    const doc = String(cf.documento || cf.cuit || cf.dni || '').replace(/\D/g, '');
    const razon = String(cf.razonSocial || '').trim() || (doc ? `Doc. ${doc}` : 'Consumidor Final');
    const key = claveContacto(doc, razon) || `auto:${cf.id || mapa.size}`;
    const ivaObj = formatearCondicionIvaAgenda(cf.condicionIvaReceptorId, cf.condicionIva);

    mapa.set(key, {
      id: String(cf.id || key),
      claveOrigen: key,
      razonSocial: razon,
      documento: doc,
      cuit: doc.length === 11 ? doc : '',
      dni: doc.length >= 7 && doc.length <= 8 ? doc : '',
      condicionIva: ivaObj.descripcion,
      condicionIvaLabel: ivaObj.label,
      condicionIvaReceptorId: ivaObj.id,
      domicilio: String(cf.domicilio || '').trim(),
      whatsapp: String(cf.whatsapp || cf.telefono || '').trim(),
      email: String(cf.email || '').trim(),
      cantidadFacturas: Number(cf.cantidadFacturas || 0),
      totalFacturado: parseMontoSeguro(cf.totalFacturado, 0),
      origen: 'facturacion',
      esManual: false
    });
  }

  for (const man of Array.isArray(contactosManuales) ? contactosManuales : []) {
    if (!man || typeof man !== 'object') continue;
    const doc = String(man.documento || man.cuit || man.dni || '').replace(/\D/g, '');
    const razon = String(man.razonSocial || '').trim();
    if (!razon && !doc) continue;

    const key = claveContacto(doc, razon);
    const keyOrigen = man.claveOrigen && mapa.has(man.claveOrigen) ? man.claveOrigen : key;
    const ivaObj = formatearCondicionIvaAgenda(man.condicionIvaReceptorId, man.condicionIva);

    if (keyOrigen && mapa.has(keyOrigen)) {
      const base = mapa.get(keyOrigen);
      mapa.set(keyOrigen, {
        ...base,
        id: man.id || base.id,
        razonSocial: razon || base.razonSocial,
        documento: doc || base.documento,
        cuit: (doc || base.documento).length === 11 ? doc || base.documento : '',
        dni:
          (doc || base.documento).length >= 7 && (doc || base.documento).length <= 8
            ? doc || base.documento
            : '',
        condicionIva: ivaObj.descripcion,
        condicionIvaLabel: ivaObj.label,
        condicionIvaReceptorId: ivaObj.id,
        domicilio: man.domicilio || base.domicilio || '',
        whatsapp: man.whatsapp || base.whatsapp || '',
        email: man.email || base.email || '',
        esManual: true
      });
    } else {
      const finalKey = key || `man:${man.id || mapa.size}`;
      mapa.set(finalKey, {
        id: String(man.id || finalKey),
        claveOrigen: finalKey,
        razonSocial: razon || `Doc. ${doc}`,
        documento: doc,
        cuit: doc.length === 11 ? doc : '',
        dni: doc.length >= 7 && doc.length <= 8 ? doc : '',
        condicionIva: ivaObj.descripcion,
        condicionIvaLabel: ivaObj.label,
        condicionIvaReceptorId: ivaObj.id,
        domicilio: String(man.domicilio || '').trim(),
        whatsapp: String(man.whatsapp || '').trim(),
        email: String(man.email || '').trim(),
        cantidadFacturas: 0,
        totalFacturado: 0,
        origen: 'manual',
        esManual: true
      });
    }
  }

  return Array.from(mapa.values()).sort((a, b) => {
    if ((b.cantidadFacturas || 0) !== (a.cantidadFacturas || 0)) {
      return (b.cantidadFacturas || 0) - (a.cantidadFacturas || 0);
    }
    if ((b.totalFacturado || 0) !== (a.totalFacturado || 0)) {
      return (b.totalFacturado || 0) - (a.totalFacturado || 0);
    }
    return a.razonSocial.localeCompare(b.razonSocial, 'es-AR');
  });
}

/**
 * Busca el teléfono WhatsApp guardado en la agenda del contribuyente por CUIT/DNI o Razón Social.
 */
export function buscarTelefonoEnAgenda(
  cuitContribuyente,
  { cuitContraparte = '', razonSocial = '' } = {},
  clientesFrecuentes = []
) {
  const manuales = leerContactosManuales(cuitContribuyente);
  const combinados = combinarAgendaClientes(clientesFrecuentes, manuales);

  const docBuscado = String(cuitContraparte || '').replace(/\D/g, '');
  const nombreBuscado = normalizarTextoSinAcentos(razonSocial || '');

  if (docBuscado.length >= 7) {
    const porDoc = combinados.find(
      (c) => String(c.documento || '').replace(/\D/g, '') === docBuscado && limpiarTelefonoWhatsApp(c.whatsapp)
    );
    if (porDoc) return limpiarTelefonoWhatsApp(porDoc.whatsapp);
  }

  if (nombreBuscado) {
    const porNombreExacto = combinados.find(
      (c) => normalizarTextoSinAcentos(c.razonSocial) === nombreBuscado && limpiarTelefonoWhatsApp(c.whatsapp)
    );
    if (porNombreExacto) return limpiarTelefonoWhatsApp(porNombreExacto.whatsapp);

    const porNombreParcial = combinados.find((c) => {
      const n = normalizarTextoSinAcentos(c.razonSocial);
      return (
        n &&
        limpiarTelefonoWhatsApp(c.whatsapp) &&
        (n.includes(nombreBuscado) || nombreBuscado.includes(n))
      );
    });
    if (porNombreParcial) return limpiarTelefonoWhatsApp(porNombreParcial.whatsapp);
  }

  return '';
}
