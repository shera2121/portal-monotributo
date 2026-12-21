/**
 * Helpers puros de navegación Web Push y preferencias de promociones (GR Estudio Digital).
 * 100% testeables en Node sin DOM.
 */

import { cleanCUIT } from './fiscalCalculations.js';
import { guardarJsonSeguro, leerJsonSeguro } from './storage.js';

export const MAPA_DESTINO_PUSH_A_URL = Object.freeze({
  inicio: '/?seccion=inicio',
  ventas: '/?seccion=ventas',
  gastos: '/?seccion=gastos',
  monotributo: '/?seccion=monotributo',
  planes: '/?seccion=planes',
  documentos: '/?seccion=documentos'
});

const PREF_PROMOS_KEY_PREFIX = 'gr_push_pref_promos_v1_';

/**
 * Resuelve el destino final de una notificación al tocarla en Android / PWA.
 * - Facturas / Notas de Crédito siempre abren /?seccion=documentos (para PDF con marca).
 * - Broadcasts / novedades respetan data.tab / data.url (pestaña interna o URL externa https://).
 */
export function resolverDestinoNotificacionPush(
  notifData = {},
  { title = '', body = '', action = '' } = {}
) {
  const data = notifData && typeof notifData === 'object' ? notifData : {};
  const texto = `${title || ''} ${body || ''}`;
  const esBroadcast =
    String(data.tipo || '').toUpperCase() === 'BROADCAST' || Boolean(data.tab);

  if (!esBroadcast) {
    const esFacturaONc =
      Boolean(data.nroFactura || data.cae) ||
      /factura|nota\s*de\s*cr[eé]dito|\bnc\b/i.test(texto);
    if (action === 'open_app' || esFacturaONc) {
      return {
        url: '/?seccion=documentos',
        tab: 'monotributo',
        seccion: 'documentos',
        esExterno: false
      };
    }
    const rawDoc = String(data.pdfUrl || data.url || '/?seccion=documentos').trim();
    const esExternoDoc = /^https?:\/\//i.test(rawDoc);
    return {
      url: rawDoc,
      tab: esExternoDoc ? 'url' : 'monotributo',
      seccion: esExternoDoc ? '' : 'documentos',
      esExterno: esExternoDoc
    };
  }

  const tabRaw = String(data.tab || '')
    .trim()
    .toLowerCase();
  if (tabRaw && Object.prototype.hasOwnProperty.call(MAPA_DESTINO_PUSH_A_URL, tabRaw)) {
    return {
      url: MAPA_DESTINO_PUSH_A_URL[tabRaw],
      tab: tabRaw,
      seccion: tabRaw,
      esExterno: false
    };
  }

  const rawUrl = String(data.url || '').trim();
  if (/^https?:\/\//i.test(rawUrl)) {
    return {
      url: rawUrl,
      tab: 'url',
      seccion: '',
      esExterno: true
    };
  }
  if (rawUrl.startsWith('/')) {
    const mSec = rawUrl.match(/[?&]seccion=([a-z0-9_-]+)/i);
    const seccion = mSec ? mSec[1].toLowerCase() : 'inicio';
    return {
      url: rawUrl,
      tab: seccion,
      seccion,
      esExterno: false
    };
  }

  return {
    url: '/?seccion=inicio',
    tab: 'inicio',
    seccion: 'inicio',
    esExterno: false
  };
}

/**
 * Mapea el query param `?seccion=...` al estado inicial de navegación de App.jsx.
 */
export function resolverRutaSeccionApp(seccionRaw = '') {
  const s = String(seccionRaw || '')
    .trim()
    .toLowerCase();
  if (s === 'cargar') {
    return {
      tab: 'gastos',
      ventasSubTab: '',
      gastosSubTab: 'cargar',
      monotributoSubTab: '',
      abrirPlanes: false
    };
  }
  if (s === 'gastos') {
    return {
      tab: 'gastos',
      ventasSubTab: '',
      gastosSubTab: '',
      monotributoSubTab: '',
      abrirPlanes: false
    };
  }
  if (s === 'pendientes' || s === 'clientes') {
    return {
      tab: 'ventas',
      ventasSubTab: s,
      gastosSubTab: '',
      monotributoSubTab: '',
      abrirPlanes: false
    };
  }
  if (s === 'ventas') {
    return {
      tab: 'ventas',
      ventasSubTab: '',
      gastosSubTab: '',
      monotributoSubTab: '',
      abrirPlanes: false
    };
  }
  if (s === 'documentos') {
    return {
      tab: 'monotributo',
      ventasSubTab: '',
      gastosSubTab: '',
      monotributoSubTab: 'cuota',
      abrirPlanes: false
    };
  }
  if (s === 'monotributo') {
    return {
      tab: 'monotributo',
      ventasSubTab: '',
      gastosSubTab: '',
      monotributoSubTab: '',
      abrirPlanes: false
    };
  }
  if (s === 'planes') {
    return {
      tab: 'inicio',
      ventasSubTab: '',
      gastosSubTab: '',
      monotributoSubTab: '',
      abrirPlanes: true
    };
  }
  return {
    tab: 'inicio',
    ventasSubTab: '',
    gastosSubTab: '',
    monotributoSubTab: '',
    abrirPlanes: false
  };
}

function keyPrefPromos(cuit = '') {
  return `${PREF_PROMOS_KEY_PREFIX}${cleanCUIT(cuit) || 'default'}`;
}

export function leerPreferenciaPromosPush(cuit = '') {
  const guardado = leerJsonSeguro(keyPrefPromos(cuit), null);
  if (guardado && typeof guardado === 'object' && typeof guardado.aceptaPromos === 'boolean') {
    return guardado.aceptaPromos;
  }
  // Activo por defecto
  return true;
}

export function guardarPreferenciaPromosPush(cuit = '', acepta = true) {
  const valor = Boolean(acepta);
  guardarJsonSeguro(keyPrefPromos(cuit), {
    cuit: cleanCUIT(cuit),
    aceptaPromos: valor,
    updatedAt: new Date().toISOString()
  });
  return valor;
}
