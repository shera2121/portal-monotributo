/**
 * ============================================================================
 * ARCHIVO ÚNICO DE CONFIGURACIÓN — GR ESTUDIO IMPOSITIVO DIGITAL
 * ============================================================================
 * Editá este archivo para controlar el comportamiento general de la app
 * sin necesidad de tocar el resto del código.
 *
 * También podés configurar VITE_APPS_SCRIPT_URL y VITE_USE_MOCK_DATA desde
 * las Variables de Entorno de Vercel (Settings -> Environment Variables).
 */

const metaEnv = (typeof import.meta !== 'undefined' && import.meta.env) || {};
const envMock = metaEnv.VITE_USE_MOCK_DATA;
const envAppsScriptUrl = metaEnv.VITE_APPS_SCRIPT_URL || '';

/**
 * 1. MODO PRUEBA vs. MODO REAL
 * - true  -> Usa datos realistas de demostración (Monotributista de Salta).
 * - false -> Se conecta en vivo a tu Google Apps Script / planilla real.
 *
 * Tip: Si cargás VITE_USE_MOCK_DATA=false en Vercel, se activa el modo real
 * automáticamente sin cambiar este archivo.
 */
export const USE_MOCK_DATA =
  envMock !== undefined ? String(envMock).toLowerCase() === 'true' : false;

/**
 * 2. URL DEL PUENTE DE GOOGLE APPS SCRIPT (/exec)
 * Pegá aquí la URL publicada de tu Web App de Google Apps Script
 * (o definila en Vercel como VITE_APPS_SCRIPT_URL).
 * La app también respeta la URL que haya viajado por enlace privado (?k=...)
 * o la guardada desde el Modo Contador.
 */
export const APPS_SCRIPT_URL =
  envAppsScriptUrl ||
  'https://script.google.com/macros/s/AKfycbwLNkOG4xhx9Ro33dcG3XdisBOVwwjTUyfqcaPVeXhKL1Gfnv3mgJGSzN2lCZk8cCfiYg/exec';

/**
 * 2B. URL DEL PUENTE ARCA EN VERCEL (Padrón RG 5616 y Facturación Electrónica)
 */
export const PUENTE_ARCA_URL = String(
  metaEnv.VITE_PUENTE_ARCA_URL || 'https://puente-arca-estudio.vercel.app'
).replace(/\/+$/, '');

/**
 * 2C. URL DE SUBIDA RÁPIDA DE COMPROBANTES (Centro de Control Vercel)
 */
export const DEFAULT_FAST_UPLOAD_URL =
  'https://centro-contro-lgr.vercel.app/api/portal/upload-receipt';
export const FAST_UPLOAD_URL = String(
  metaEnv.VITE_FAST_UPLOAD_URL || DEFAULT_FAST_UPLOAD_URL
).trim();

/**
 * 2D. URL DE LECTURA OCR RÁPIDA DE COMPROBANTES (Centro de Control Vercel)
 */
export const DEFAULT_FAST_ANALYZE_URL =
  'https://centro-contro-lgr.vercel.app/api/portal/analyze-receipt';
export const FAST_ANALYZE_URL = String(
  metaEnv.VITE_FAST_ANALYZE_URL || DEFAULT_FAST_ANALYZE_URL
).trim();

/**
 * 2E. URL DEL PROXY AUTENTICADO DE PADRÓN ARCA (Centro de Control Vercel)
 * Nunca exponer API_SECRET del puente ARCA en el navegador.
 */
export const DEFAULT_RECEPTOR_ARCA_URL =
  'https://centro-contro-lgr.vercel.app/api/portal/receptor';
export const RECEPTOR_ARCA_URL = String(
  metaEnv.VITE_RECEPTOR_ARCA_URL || DEFAULT_RECEPTOR_ARCA_URL
).trim();

/**
 * 2F. URL BASE DE MERCADO PAGO OAUTH Y BANDEJA DE COBROS (Centro de Control Vercel)
 * Los tokens OAuth se guardan exclusivamente cifrados en el servidor (Upstash Redis).
 */
export const DEFAULT_MP_API_BASE_URL =
  'https://centro-contro-lgr.vercel.app/api/mp';
export const MP_API_BASE_URL = String(
  metaEnv.VITE_MP_API_BASE_URL || DEFAULT_MP_API_BASE_URL
).replace(/\/+$/, '');

/**
 * 2G. URL BASE DE BORRADORES Y COLA ANTI-CAÍDAS ARCA (Centro de Control Vercel)
 * Persistencia aislada por CUIT en Redis (pf:) con protección anti-duplicados.
 */
export const DEFAULT_PORTAL_FACTURAS_API_BASE_URL =
  'https://centro-contro-lgr.vercel.app/api/portal/facturas';
export const PORTAL_FACTURAS_API_BASE_URL = String(
  metaEnv.VITE_PORTAL_FACTURAS_API_BASE_URL || DEFAULT_PORTAL_FACTURAS_API_BASE_URL
).replace(/\/+$/, '');

/**
 * 2H. URL BASE DE GR ESTUDIO CORE (Centro de Control Vercel -> Supabase SSOT)
 * Fuente autoritativa de Planes, Tarifas, Prórrogas, Overrides, Honorarios y Mora.
 */
export const DEFAULT_CORE_API_URL = 'https://centro-contro-lgr.vercel.app';
export const CORE_API_URL = String(
  metaEnv.VITE_CORE_API_URL || DEFAULT_CORE_API_URL
).replace(/\/+$/, '');

/**
 * 3. MODO DE FACTURACIÓN DIRECTA CON ARCA (SEGURIDAD)
 * MANTENER EN false: Por seguridad contable, todas las solicitudes de
 * Facturas C y Notas de Crédito C ingresan con estado "Solicitada"
 * para revisión y emisión controlada por el estudio.
 */
export const ARCA_DIRECT_MODE = false;

/**
 * 4. TOPE NORMATIVO PARA CONSUMIDOR FINAL (ARCA — RG 5866/2026)
 * Cuando el importe de una Factura C a "Consumidor Final" iguala o supera
 * este valor en pesos argentinos ($10.000.000,00), la app solicita obligatoriamente
 * DNI o CUIT y valida la Condición frente al IVA del Receptor (RG 5616).
 */
export const TOPE_CONSUMIDOR_FINAL = 10000000;

/**
 * 4B. PRECIO UNITARIO MÁXIMO PARA VENTA DE COSAS MUEBLES (ARCA — Agosto 2026)
 */
export const PRECIO_UNITARIO_MAXIMO_BIENES = 716840.77;

/**
 * 5. CLAVE PÚBLICA VAPID PARA NOTIFICACIONES PUSH NATIVAS (ANDROID / PWA)
 * Se usa únicamente para suscribir el celular del cliente con pushManager.subscribe.
 * La clave privada VAPID permanece exclusivamente en tu Centro de Control / servidor.
 */
export const VAPID_PUBLIC_KEY =
  metaEnv.VITE_VAPID_PUBLIC_KEY ||
  'BBGt5g6phAgGSygPsGTpoCDXMAUiRMuTCafeArvobXmQOBErdtG6OcpClUQO_2boH493GT0tmT6Z4ECgATejogA';

/**
 * 6. DATOS DE IDENTIDAD DEL ESTUDIO
 */
export const ESTUDIO_INFO = {
  nombreCorto: 'GR Estudio',
  nombreCompleto: 'GR Estudio Impositivo Digital',
  razonSocial: 'GR Servicios Contables',
  provinciaDefault: 'Salta',
  whatsappContacto: String(
    metaEnv.VITE_STUDIO_WHATSAPP || metaEnv.VITE_ESTUDIO_WHATSAPP || ''
  ).replace(/\D/g, ''),
  // Intervalo de auto-refresco silencioso en producción (5 minutos)
  intervaloSincronizacionMs: 300000
};

/**
 * 6. DATOS DE ACCESO DEMO (Solo visibles cuando USE_MOCK_DATA = true)
 */
export const DEMO_CREDENTIALS = {
  cuit: '20345678904',
  cuitFormateado: '20-34567890-4',
  pin: '1450788980'
};
