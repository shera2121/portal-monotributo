/**
 * ============================================================================
 * LÓGICA Y DOCUMENTACIÓN LEGAL DE CONSENTIMIENTO — VERSIÓN 2.1
 * GR Servicios Contables – Estudio Impositivo Digital
 * ============================================================================
 * Módulo puro (sin dependencias de navegador obligatorias) para compartir entre
 * la App Android / Portal PWA y las pruebas unitarias automatizadas.
 */

export const VERSION_TERMINOS_VIGENTE = '2.1';
export const VERSION_PRIVACIDAD_VIGENTE = '2.1';

export const ESTUDIO_LEGAL_META = {
  responsable: 'Alfredo Germán Read',
  nombreComercial: 'GR Servicios Contables – Estudio Impositivo Digital',
  cuit: '20-30221167-2',
  domicilio: 'San Martín 315, Cerrillos, Provincia de Salta, República Argentina',
  correo: 'gr.servicioscontable@gmail.com'
};

export const DOCUMENTOS_LEGALES_V21 = [
  {
    id: 'terminos',
    numero: '01',
    tituloCorto: 'Términos (v2.1)',
    tituloCompleto: 'Documento 01 – Términos y Condiciones de Uso de la App Android y Portal de Autogestión',
    version: VERSION_TERMINOS_VIGENTE,
    secciones: [
      {
        subtitulo: '1. Identificación del prestador',
        parrafos: [
          `El servicio es proporcionado por ${ESTUDIO_LEGAL_META.nombreComercial}, cuyo responsable profesional es ${ESTUDIO_LEGAL_META.responsable}, CUIT ${ESTUDIO_LEGAL_META.cuit}, con domicilio profesional en ${ESTUDIO_LEGAL_META.domicilio}. Correo oficial de contacto: ${ESTUDIO_LEGAL_META.correo} (en adelante, EL ESTUDIO).`
        ]
      },
      {
        subtitulo: '2. Carácter voluntario y canales alternativos',
        parrafos: [
          'La utilización de la App Android y del Portal Web de Autogestión Monotributo es completamente voluntaria y complementaria al servicio profesional contratado.',
          `Si decidís no aceptar o revocar este acuerdo en cualquier momento, podrás continuar operando normalmente por los canales tradicionales del estudio (correo electrónico a ${ESTUDIO_LEGAL_META.correo} o atención presencial), sin pérdida de tus servicios contables e impositivos.`
        ]
      },
      {
        subtitulo: '3. Custodia del dispositivo y PIN personal',
        parrafos: [
          'El acceso mediante CUIT, PIN personal de acceso y/o bloqueo biométrico local del dispositivo (huella, rostro o PIN del celular) es personal e intransferible.',
          'Te comprometés a resguardar tu dispositivo móvil y credenciales, no compartir tu PIN con terceros no autorizados y avisar de inmediato a EL ESTUDIO ante pérdida, robo o acceso sospechoso.'
        ]
      },
      {
        subtitulo: '4. Alcance complementario y aceptación electrónica',
        parrafos: [
          'Las proyecciones del Simulador, el semáforo de Monotributo y las lecturas asistidas por IA tienen carácter orientativo y complementario; no reemplazan la supervisión ni el criterio profesional del contador.',
          `La aceptación electrónica registrada desde la App Android / Portal PWA acredita conformidad plena con la Versión ${VERSION_TERMINOS_VIGENTE}, conservándose constancia íntegra en PDF con fecha, hora, canal y huella criptográfica SHA-256.`
        ]
      }
    ]
  },
  {
    id: 'privacidad',
    numero: '02',
    tituloCorto: 'Privacidad (v2.1)',
    tituloCompleto: 'Documento 02 – Política de Privacidad y Protección de Datos Personales (Ley 25.326)',
    version: VERSION_PRIVACIDAD_VIGENTE,
    secciones: [
      {
        subtitulo: '1. Datos recopilados y finalidad',
        parrafos: [
          'En cumplimiento de la Ley Nacional N.° 25.326, se recopilan y tratan únicamente los datos identificatorios, fiscales, contables, financieros, documentales (facturas, tickets, PDFs, imágenes, extractos bancarios o de billeteras virtuales y dictados de voz) y registros técnicos estrictamente necesarios para prestar servicios contables, realizar seguimiento de Monotributo y gestionar obligaciones ante ARCA y DGR Salta.',
          'EL ESTUDIO nunca vende, alquila ni cede tus datos personales a terceros con fines comerciales o publicitarios.'
        ]
      },
      {
        subtitulo: '2. Transferencia internacional de datos (Art. 12, Ley 25.326)',
        parrafos: [
          'Para operar la App Android y el Portal de Autogestión intervienen proveedores tecnológicos externos que pueden alojar o procesar información fuera de la República Argentina bajo cifrado HTTPS/TLS y controles de acceso:',
          '• Google Workspace / Google Drive / Google Sheets / Google Apps Script (resguardo documental, planillas y operación administrativa).\n• Google Gemini API (lectura documental asistida por IA, ejecutada desde el servidor seguro del estudio).\n• Vercel (alojamiento de la PWA y puente técnico seguro con ARCA).\n• Telegram (utilizado únicamente como canal de notificaciones internas del estudio hacia el profesional).',
          'Al aceptar esta Política de Privacidad, prestás tu consentimiento expreso para dicha transferencia internacional con la única finalidad de ejecutar el servicio profesional contratado (Art. 12, Ley 25.326).'
        ]
      },
      {
        subtitulo: '3. Confidencialidad, secreto profesional y Clave Fiscal',
        parrafos: [
          'EL ESTUDIO resguarda toda la información bajo secreto profesional. EL ESTUDIO nunca solicitará tu Clave Fiscal personal a través de la App Android ni del Portal PWA.',
          'Si activás el acceso biométrico, tus datos biométricos permanecen exclusivamente en el hardware de tu teléfono y nunca se envían a los servidores del estudio.'
        ]
      },
      {
        subtitulo: '4. Derechos del titular y Autoridad de Control (AAIP Res. 14/2018)',
        parrafos: [
          `Podés ejercer gratuitamente tus derechos de acceso (plazo legal: 10 días corridos), rectificación, actualización, supresión y confidencialidad (plazo legal: 5 días hábiles) escribiendo a ${ESTUDIO_LEGAL_META.correo}.`,
          'La Agencia de Acceso a la Información Pública (AAIP), en su carácter de Órgano de Control de la Ley N.° 25.326 (Resolución AAIP 14/2018), tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.'
        ]
      }
    ]
  },
  {
    id: 'autorizacion',
    numero: '03',
    tituloCorto: 'Autorización (v2.1)',
    tituloCompleto: 'Documento 03 – Autorización Específica para Gestiones y Operaciones Automatizadas',
    version: VERSION_TERMINOS_VIGENTE,
    secciones: [
      {
        subtitulo: '1. Procesamiento documental y seguimiento Monotributo',
        parrafos: [
          'Autorizás a GR Servicios Contables – Estudio Impositivo Digital a procesar tus comprobantes de compras/gastos, extractos bancarios o de billeteras virtuales y registros de pagos para el seguimiento continuo de tu categoría de Monotributo, alertas Art. 20 y preparación de información fiscal.'
        ]
      },
      {
        subtitulo: '2. Gestiones ante ARCA y DGR Salta mediante delegaciones oficiales',
        parrafos: [
          'Las gestiones, consultas y trámites ante ARCA y DGR Salta se efectúan exclusivamente mediante mecanismos oficiales de delegación y autorización de servicios conferidos por vos como contribuyente, sin implicar entrega ni cesión de tu Clave Fiscal personal.'
        ]
      },
      {
        subtitulo: '3. Solicitudes de Factura C y Nota de Crédito C desde la App/Portal',
        parrafos: [
          'Las solicitudes o emisiones de Factura C y Nota de Crédito C iniciadas desde la App Android / Portal PWA quedan registradas con trazabilidad completa y sujetas a control profesional del estudio. No se autorizan automáticamente pagos bancarios ni transferencias de fondos.'
        ]
      },
      {
        subtitulo: '4. Derecho de revocación en cualquier momento',
        parrafos: [
          `Podés revocar esta autorización en cualquier momento desde la sección "Legal y Privacidad" dentro del Perfil en la App/Portal o escribiendo a ${ESTUDIO_LEGAL_META.correo}, sin efectos retroactivos sobre actuaciones válidamente realizadas.`,
          'La revocación de delegaciones oficiales ante ARCA deberá realizarse además directamente en el portal oficial de ARCA con tu Clave Fiscal.'
        ]
      }
    ]
  }
];

/**
 * Normaliza un número de versión a string comparable (ej. "2.1", "v2.1" -> "2.1", "2.0", null).
 */
export function normalizarVersionConsentimiento(ver) {
  if (ver === null || ver === undefined) return null;
  const limpio = String(ver).trim().replace(/^v(?=\d)/i, '').trim();
  if (!limpio) return null;
  return limpio;
}

/**
 * Extrae el primer enlace de Google Drive presente en Evidencia Técnica.
 */
export function extraerPdfUrlEvidencia(evidencia) {
  const str = String(evidencia || '');
  const match = str.match(/https?:\/\/drive\.google\.com\/[^\s|"'<>]+/i);
  return match ? match[0].replace(/[.,;)\]]+$/, '') : null;
}

/**
 * Evalúa si el último registro de la hoja "Registro Consentimientos" cumple
 * con la versión vigente (2.1) y estado ACEPTADO.
 *
 * Casos evaluados:
 * - Falta registro (null/undefined) -> requerido: true, aceptado: false, estado: 'PENDIENTE'
 * - Estado REVOCADO (incluso v2.1)  -> requerido: true, aceptado: false, estado: 'REVOCADO'
 * - Versión anterior (ej. v2.0)     -> requerido: true, aceptado: false, estado: 'DESACTUALIZADO'
 * - Estado ACEPTADO + v2.1 en ambos -> requerido: false, aceptado: true, estado: 'ACEPTADO'
 */
export function evaluarEstadoConsentimientoRegistro(
  ultimoRegistro,
  versionTermVigente = VERSION_TERMINOS_VIGENTE,
  versionPrivVigente = VERSION_PRIVACIDAD_VIGENTE
) {
  const vTermVig = normalizarVersionConsentimiento(versionTermVigente) || VERSION_TERMINOS_VIGENTE;
  const vPrivVig = normalizarVersionConsentimiento(versionPrivVigente) || VERSION_PRIVACIDAD_VIGENTE;

  if (!ultimoRegistro || typeof ultimoRegistro !== 'object') {
    return {
      requerido: true,
      aceptado: false,
      estado: 'PENDIENTE',
      versionVigente: vTermVig,
      versionAceptada: null,
      fechaAceptacion: null,
      fechaRevocacion: null,
      pdfUrl: null
    };
  }

  const estadoUpper = String(
    ultimoRegistro.estado || ultimoRegistro['Estado Autorización'] || ''
  )
    .trim()
    .toUpperCase();
  const verTerm = normalizarVersionConsentimiento(
    ultimoRegistro.verTerminos ??
      ultimoRegistro.versionTerminos ??
      ultimoRegistro['Versión Términos']
  );
  const verPriv = normalizarVersionConsentimiento(
    ultimoRegistro.verPrivacidad ??
      ultimoRegistro.versionPrivacidad ??
      ultimoRegistro['Versión Privacidad']
  );
  const fechaReg = String(
    ultimoRegistro.fechaRegistro ||
      ultimoRegistro.fechaAceptacion ||
      ultimoRegistro['Fecha y Hora Registro'] ||
      ''
  ).trim();
  const fechaRev = String(
    ultimoRegistro.fechaRevocacion || ultimoRegistro['Fecha Revocación'] || ''
  ).trim();
  const pdfUrl =
    String(ultimoRegistro.pdfUrl || '').trim() ||
    extraerPdfUrlEvidencia(ultimoRegistro.evidencia || ultimoRegistro['Evidencia Técnica']) ||
    null;

  if (estadoUpper === 'REVOCADO') {
    return {
      requerido: true,
      aceptado: false,
      estado: 'REVOCADO',
      versionVigente: vTermVig,
      versionAceptada: null,
      fechaAceptacion: null,
      fechaRevocacion: fechaRev || fechaReg || null,
      pdfUrl: null
    };
  }

  const esVigente =
    estadoUpper === 'ACEPTADO' && verTerm === vTermVig && verPriv === vPrivVig;

  if (esVigente) {
    return {
      requerido: false,
      aceptado: true,
      estado: 'ACEPTADO',
      versionVigente: vTermVig,
      versionAceptada: verTerm,
      fechaAceptacion: fechaReg || null,
      fechaRevocacion: null,
      pdfUrl
    };
  }

  const esDesactualizado = estadoUpper === 'ACEPTADO' && Boolean(verTerm || verPriv);
  return {
    requerido: true,
    aceptado: false,
    estado: esDesactualizado ? 'DESACTUALIZADO' : estadoUpper || 'PENDIENTE',
    versionVigente: vTermVig,
    versionAceptada: esDesactualizado ? verTerm || verPriv : null,
    fechaAceptacion: null,
    fechaRevocacion: null,
    pdfUrl: null
  };
}

/**
 * Normaliza el objeto `consentimiento` recibido desde el backend en `getPortalData`
 * o en las acciones POST. Aplica criterio fail-closed: si falta o no coincide v2.1
 * con `aceptado === true`, exige aceptación (`requerido: true`).
 */
export function normalizarConsentimientoBackend(
  raw,
  versionVigente = VERSION_TERMINOS_VIGENTE
) {
  const vVig = normalizarVersionConsentimiento(versionVigente) || VERSION_TERMINOS_VIGENTE;

  if (!raw || typeof raw !== 'object') {
    return {
      requerido: true,
      aceptado: false,
      vigente: false,
      estado: 'PENDIENTE',
      version: null,
      versionVigente: vVig,
      versionAceptada: null,
      fecha: null,
      fechaAceptacion: null,
      fechaRevocacion: null,
      pdfUrl: null
    };
  }

  const estadoUpper = String(raw.estado || '').trim().toUpperCase();
  const verAceptada = normalizarVersionConsentimiento(
    raw.versionAceptada ?? raw.version ?? raw.versionTerminos
  );
  const estaRevocado = estadoUpper === 'REVOCADO';

  const cumpleVigente =
    !estaRevocado &&
    verAceptada === vVig &&
    (raw.vigente === true ||
      (raw.requerido === false && raw.aceptado === true) ||
      (estadoUpper === 'ACEPTADO' && raw.aceptado === true));

  if (cumpleVigente) {
    const fechaOk = raw.fechaAceptacion || raw.fecha || null;
    const fechaStr = fechaOk ? String(fechaOk).trim() : null;
    return {
      requerido: false,
      aceptado: true,
      vigente: true,
      estado: 'ACEPTADO',
      version: verAceptada,
      versionVigente: vVig,
      versionAceptada: verAceptada,
      fecha: fechaStr,
      fechaAceptacion: fechaStr,
      fechaRevocacion: null,
      pdfUrl: raw.pdfUrl ? String(raw.pdfUrl).trim() : null
    };
  }

  const fechaRevStr =
    estaRevocado && (raw.fechaRevocacion || raw.fecha)
      ? String(raw.fechaRevocacion || raw.fecha).trim()
      : null;

  return {
    requerido: true,
    aceptado: false,
    vigente: false,
    estado: estaRevocado
      ? 'REVOCADO'
      : verAceptada && verAceptada !== vVig
        ? 'DESACTUALIZADO'
        : estadoUpper || 'PENDIENTE',
    version: null,
    versionVigente: vVig,
    versionAceptada: estaRevocado ? null : verAceptada,
    fecha: fechaRevStr,
    fechaAceptacion: null,
    fechaRevocacion: fechaRevStr,
    pdfUrl: null
  };
}

/**
 * Detecta si la aplicación corre como App Android (TWA), PWA instalada (standalone)
 * o navegador web tradicional, devolviendo un resumen compacto para auditoría.
 */
export function detectarCanalDispositivo() {
  if (typeof window === 'undefined') {
    return { canal: 'Portal PWA', userAgent: 'server' };
  }
  const ua = String(window.navigator?.userAgent || '').trim();
  const ref = String(document.referrer || '');
  const isTwa = ref.startsWith('android-app://');
  const isStandalone =
    Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator?.standalone === true;

  let canal = 'Portal PWA';
  if (isTwa) {
    canal = 'App Android';
  } else if (isStandalone && /android/i.test(ua)) {
    canal = 'App Android';
  } else if (isStandalone) {
    canal = 'Portal PWA (Instalada)';
  }

  return {
    canal,
    userAgent: ua.slice(0, 140)
  };
}

/**
 * Construye el payload de aceptación v2.1 esperado por Bot1 - Comprobantes PROD
 * a partir de la casilla única simplificada en ConsentimientoGate.
 */
export function construirPayloadConsentimientoUnificado({
  aceptoTodo = false,
  cliente = null,
  canal = 'Portal PWA',
  userAgent = ''
} = {}) {
  if (!aceptoTodo) {
    return {
      ok: false,
      error: 'Confirmá la casilla de aceptación para continuar.'
    };
  }
  return {
    ok: true,
    payload: {
      cuit: String(cliente?.CUIT || '').replace(/\D/g, ''),
      nombre: String(cliente?.Cliente || 'Cliente').trim() || 'Cliente',
      canal,
      userAgent,
      aceptoTerminos: true,
      aceptoPrivacidad: true,
      aceptoAutorizacion: true,
      confirmado: true,
      versionTerminos: VERSION_TERMINOS_VIGENTE,
      versionPrivacidad: VERSION_PRIVACIDAD_VIGENTE
    }
  };
}
