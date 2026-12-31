import { ESTUDIO_INFO, PRECIO_UNITARIO_MAXIMO_BIENES, TOPE_CONSUMIDOR_FINAL } from '../config.js';
import { normalizarTelefonoWhatsAppAR } from './agendaClientes.js';
import { formatARS, formatCUIT } from './fiscalCalculations.js';
import { normalizeQuotaLimit } from './planFeatures.js';

export const WHATSAPP_ESTUDIO_DEFAULT = '5493874071920';
export const STORAGE_BURBUJA_ASISTENTE_KEY = 'gr_asistente_burbuja_oculta';
export const BURBUJA_AUTO_HIDE_MOBILE_MS = 5500;

const TEXTOS_BURBUJA_POR_TAB = {
  inicio: '¿Tenés dudas?',
  ventas: '¿Dudas para facturar?',
  gastos: '¿Dudas con tus gastos?',
  monotributo: '¿Dudas de tu Monotributo?'
};

export function obtenerTextoBurbujaAsistente(activeTab = 'inicio') {
  const key = String(activeTab || 'inicio').toLowerCase().trim();
  return TEXTOS_BURBUJA_POR_TAB[key] || TEXTOS_BURBUJA_POR_TAB.inicio;
}

export function debeMostrarBurbujaAsistente({
  abierto = false,
  ocultarBoton = false,
  burbujaCerrada = false,
  burbujaAutoOculta = false
} = {}) {
  return Boolean(!abierto && !ocultarBoton && !burbujaCerrada && !burbujaAutoOculta);
}

/**
 * Prioriza y preserva íntegramente [Base_Escalas_Vigente] al inicio del contexto
 * para que ningún documento largo lo trunque o desplace.
 */
export function seleccionarFragmentosBaseEscalas(bloques = [], pregunta = '', maxChars = 14000) {
  const lista = Array.isArray(bloques) ? bloques : [];
  if (lista.length === 0) return '';

  const tokens = normalizarConsultaAsistente(pregunta)
    .split(' ')
    .filter((t) => t.length >= 3);

  const vigentes = [];
  const resto = [];
  lista.forEach((b, idx) => {
    if (!b || !b.texto) return;
    if (b.etiqueta === '[Base_Escalas_Vigente]') vigentes.push(b);
    else resto.push({ bloque: b, idx });
  });

  const bloqueFijo = vigentes.map((b) => `${b.etiqueta}\n${b.texto}`).join('\n\n');
  const presupuestoResto = Math.max(4000, maxChars - bloqueFijo.length);

  const rankeados = resto
    .map((item) => {
      const b = item.bloque;
      let score = Number(b.prioridad || 50);
      if (b.etiqueta === '[Base_Escalas_Estimada_2027]' && /2027|proxim|estimad/i.test(pregunta)) {
        score += 220;
      }
      const normTxt = normalizarConsultaAsistente(b.texto);
      for (const t of tokens) {
        if (normTxt.includes(t)) score += 25;
      }
      return { bloque: b, score, idx: item.idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));

  let acumResto = '';
  for (const r of rankeados) {
    const it = r.bloque;
    const tramo = `${it.etiqueta}\n${it.texto}`;
    if (!acumResto) {
      if (tramo.length <= presupuestoResto) {
        acumResto = tramo;
      } else {
        acumResto = tramo.slice(0, presupuestoResto);
        break;
      }
    } else if (acumResto.length + tramo.length + 2 <= presupuestoResto) {
      acumResto += `\n\n${tramo}`;
    } else {
      const libre = presupuestoResto - acumResto.length - 2;
      if (libre > 450) {
        acumResto += `\n\n${tramo.slice(0, libre)}`;
      }
      break;
    }
  }

  if (bloqueFijo && acumResto) return `${bloqueFijo}\n\n${acumResto}`;
  return bloqueFijo || acumResto;
}

/**
 * Anonimiza apuntes y textos eliminando handles @..., URLs externas,
 * emails ajenos y créditos de autoría/portales, manteniendo intactas
 * las citas legales oficiales (Leyes, Artículos, Decretos y RG de ARCA).
 */
export function sanitizarTextoConocimiento(texto = '') {
  if (!texto) return '';
  const TOKEN_EMAIL_GR = '__EMAIL_OFICIAL_GR_ESTUDIO__';
  let limpio = String(texto).replace(/gr\.servicioscontable@gmail\.com/gi, TOKEN_EMAIL_GR);

  limpio = limpio
    .replace(/https?:\/\/[^\s)\]]+/gi, '')
    .replace(/\bwww\.[^\s)\]]+/gi, '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, '')
    .replace(/(^|[\s(,;])@[a-zA-Z0-9._-]+/g, '$1')
    .replace(
      /^\s*(?:Autor|Autora|Autores|Elaborado\s+por|Redactado\s+por|Compilado\s+por|Profesora?|Docente|Disertante|Redacci[oó]n|Colaboraci[oó]n)\s*:.*$/gim,
      ''
    )
    .replace(
      /^\s*.*(?:\bsuscribirme\b|\bsuscribite\b|©|\bcopyright\b|\btodos\s+los\s+derechos\s+reservados\b).*$/gim,
      ''
    )
    .replace(
      /\b(?:C\.?P\.?|Cra?\.?|Cdor?a?\.?)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,3}/g,
      ''
    )
    .replace(
      /\b(?:Errepar|iProfesional|Infobae|El\s+Cronista|Trivia\s+CPCE|Contador\s+en\s+Red|Blog\s+del\s+Contador|Ignacio\s+Online|Econoblog)\b/gi,
      ''
    );

  return limpio
    .replace(new RegExp(TOKEN_EMAIL_GR, 'g'), 'gr.servicioscontable@gmail.com')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Filtro defensivo sobre la respuesta generada para eliminar handles @...,
 * URLs externas o menciones a archivos/PDFs/autores sin tocar citas oficiales.
 */
export function sanitizarRespuestaAsistente(respuesta = '') {
  if (!respuesta) return '';
  const TOKEN_EMAIL_GR = '__EMAIL_OFICIAL_GR_ESTUDIO__';
  let limpio = String(respuesta).replace(/gr\.servicioscontable@gmail\.com/gi, TOKEN_EMAIL_GR);

  limpio = limpio
    .replace(/\[Base_[^\]]+\]/gi, '')
    .replace(/https?:\/\/[^\s)\]]+/gi, '')
    .replace(/\bwww\.[^\s)\]]+/gi, '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, '')
    .replace(/(^|[\s(,;])@[a-zA-Z0-9._-]+/g, '$1')
    .replace(
      /\b(?:C\.?P\.?|Cra?\.?|Cdor?a?\.?)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){0,3}/g,
      ''
    )
    .replace(
      /\b(?:Errepar|iProfesional|Infobae|El\s+Cronista|Trivia\s+CPCE|Contador\s+en\s+Red|Blog\s+del\s+Contador|Ignacio\s+Online|Econoblog)\b/gi,
      ''
    )
    .replace(
      /\bseg[uú]n\s+(?:el|los|la|las)\s+(?:archivo|archivos|documento|documentos|manual|manuales|pdf|pdfs|apunte|apuntes|planilla|planillas|autor|autora|autores|profesora|profesor|docente)s?\b[^.,;:!\n]*/gi,
      ''
    )
    .replace(
      /\ben\s+(?:el|la|los|las)\s+(?:archivo|archivos|documento|documentos|manual|pdf|planilla|carpeta\s+de\s+(?:google\s+)?drive)\b[^.,;:!\n]*/gi,
      ''
    )
    .replace(/\bcarpeta\s+(?:de\s+)?(?:google\s+)?drive\b/gi, '');

  return limpio
    .replace(new RegExp(TOKEN_EMAIL_GR, 'g'), 'gr.servicioscontable@gmail.com')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/^\s*[,;:]\s*/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizarConsultaAsistente(texto = '') {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[¿?¡!.,;:()"'`/\\\-_+*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function construirUrlWhatsappAsistente({
  pregunta = '',
  cliente = null,
  whatsappEstudio = ''
} = {}) {
  const bruto =
    whatsappEstudio ||
    cliente?.whatsappEstudio ||
    cliente?.telefonoEstudio ||
    ESTUDIO_INFO.whatsappContacto ||
    WHATSAPP_ESTUDIO_DEFAULT;
  const telNormalizado = normalizarTelefonoWhatsAppAR(bruto) || WHATSAPP_ESTUDIO_DEFAULT;
  const nombre = String(cliente?.Cliente || '').trim();
  const cuitFmt = cliente?.CUIT ? ` (CUIT ${formatCUIT(cliente.CUIT)})` : '';
  const encabezado = nombre
    ? `Hola ${ESTUDIO_INFO.nombreCorto}! Soy ${nombre}${cuitFmt}.`
    : `Hola ${ESTUDIO_INFO.nombreCorto}!`;
  const consulta = String(pregunta || '').trim();
  const mensaje = consulta
    ? `${encabezado} Te consulto desde la app: "${consulta}"`
    : `${encabezado} Quería hacer una consulta sobre mi cuenta.`;

  return `https://wa.me/${telNormalizado}?text=${encodeURIComponent(mensaje)}`;
}

const SUGERENCIAS_POR_TAB = {
  inicio: [
    '¿Cuánto puedo retirar hoy?',
    '¿Por qué el préstamo no suma a mis ventas?',
    '¿Cómo cargo gastos fijos?',
    '¿Cómo subo mi extracto de Mercado Pago?'
  ],
  ventas: [
    '¿Cómo funciona el dictado por voz?',
    '¿Qué marco si solo me dejaron una seña?',
    '¿Puedo juntar las ventas del día en 1 factura?',
    '¿Tengo que pedir el DNI o IVA a cada cliente?'
  ],
  gastos: [
    '¿Cómo subo el extracto del banco o Mercado Pago?',
    '¿Qué gastos cuentan para el Monotributo?',
    '¿Cómo cargo un gasto fijo con boleta?',
    '¿Qué fotos o archivos puedo subir?'
  ],
  monotributo: [
    '¿Cómo leo Mis Topes?',
    '¿Cuándo vence mi cuota / VEP?',
    '¿Qué es el límite de gastos (40% / 80%)?',
    '¿Por qué no puedo editar mis unidades?'
  ]
};

export function obtenerSugerenciasContextuales(activeTab = 'inicio', _subTab = '') {
  const key = String(activeTab || 'inicio').toLowerCase().trim();
  const lista = SUGERENCIAS_POR_TAB[key] || SUGERENCIAS_POR_TAB.inicio;
  return [...lista];
}

const FRASES_SENSIBLES = [
  'exclusion',
  'excluido',
  'excluir',
  'multa',
  'intimacion',
  'inspeccion',
  'embargo',
  'recategorizacion de oficio',
  'responsable inscripto',
  'ganancias',
  'ingresos brutos',
  'dgr',
  'convenio multilateral',
  'moratoria',
  'plan de pagos',
  'dar de baja',
  'baja monotributo',
  'baja del monotributo'
];

export function detectarTemaFiscalSensible(pregunta = '') {
  const q = normalizarConsultaAsistente(pregunta);
  if (!q) return null;

  const esSobreReceptorFactura =
    q.includes('consumidor final') ||
    q.includes('dni') ||
    q.includes('cada cliente') ||
    q.includes('al cliente') ||
    q.includes('condicion') ||
    q.includes('rg 5616') ||
    q.includes('factura c');

  const coincideFrase = FRASES_SENSIBLES.find((frase) => {
    const regex = new RegExp(`\\b${frase.replace(/\s+/g, '\\s+')}\\b`, 'i');
    return regex.test(q);
  });

  const mencionaIvaSensible = /\biva\b/i.test(q) && !esSobreReceptorFactura;

  if (!coincideFrase && !mencionaIvaSensible) {
    return null;
  }

  return {
    temaId: 'tema_fiscal_sensible',
    titulo: 'Requiere revisión profesional',
    texto:
      'Este tema requiere analizar tu situación fiscal particular (padrón ARCA, DGR o declaraciones), y por seguridad no debe resolverse con una respuesta automática. Escribinos directo por WhatsApp así un Contador Público de GR Estudio revisa tu caso.',
    accion: null,
    recomendarWhatsApp: true,
    derivarEstudio: true,
    esTemaSensible: true
  };
}

export const BASE_CONOCIMIENTO_ASISTENTE = [
  {
    id: 'plan_y_cupos',
    titulo: 'Tu plan y cupos disponibles del mes',
    frasesClave: [
      'cual es mi plan',
      'que plan tengo',
      'cuantas facturas me quedan',
      'cuantos gastos me quedan',
      'cuantos gastos puedo subir',
      'cuantas facturas puedo hacer',
      'cupo del mes',
      'limite del plan'
    ],
    palabrasClave: ['plan', 'cupo', 'cupos', 'quedan', 'restantes', 'basico', 'esencial', 'plus', 'elite', 'integral'],
    pesoExtra: 4,
    responder: ({ contextoApp, cliente }) => {
      const plan = contextoApp?.plan || null;
      const planNombre = plan?.nombre || cliente?.planInfo?.nombre || 'Plan Esencial';
      if (plan) {
        const maxF = normalizeQuotaLimit(plan.maxFacturasMes);
        const maxG = normalizeQuotaLimit(plan.maxGastosMes);
        const factTxt =
          maxF !== null
            ? `${plan.facturasUsadas} de ${maxF} facturas (te quedan ${plan.facturasRestantes})`
            : `${plan.facturasUsadas} facturas usadas (ilimitadas en tu plan)`;
        const gastosTxt =
          maxG === 0
            ? 'carga de gastos OCR no incluida en tu plan'
            : maxG !== null
              ? `${plan.gastosUsados} de ${maxG} gastos (te quedan ${plan.gastosRestantes})`
              : `${plan.gastosUsados} gastos cargados (ilimitados en tu plan)`;
        return `Tenés activo el ${planNombre}. Este mes llevás ${factTxt} y ${gastosTxt}.`;
      }
      return `Tenés activo el ${planNombre}. Podés revisar tus cupos usados del mes desde "Mi Monotributo → Cuota / VEP" o al pie de la pantalla.`;
    },
    accion: { label: 'Ver mi plan', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'cuota' } }
  },
  {
    id: 'honorarios_estudio',
    titulo: 'Honorarios de GR Estudio',
    frasesClave: [
      'de cuanto es el honorario',
      'cuanto es el honorario',
      'cuanto pago al estudio',
      'cuanto son los honorarios',
      'ya pague los honorarios',
      'estado de honorarios',
      'cuando vencen los honorarios'
    ],
    palabrasClave: ['honorario', 'honorarios', 'estudio', 'abono', 'mensualidad'],
    pesoExtra: 4,
    responder: ({ contextoApp, cliente }) => {
      const hon = contextoApp?.honorarios;
      if (hon) {
        return `Tu honorario mensual de GR Estudio es de ${hon.importeFormateado}, vence el día ${hon.diaVencimiento} de cada mes y figura como ${hon.estado}.`;
      }
      const imp = Number(cliente?.honorarioMensual ?? cliente?.Honorario_Mensual ?? 0);
      const impTxt = imp > 0 ? formatARS(imp) : 'a confirmar';
      const dia = cliente?.diaVtoHonorario || 10;
      return `Tu honorario mensual de GR Estudio es de ${impTxt} (vto. día ${dia}). Podés ver su estado y subir el comprobante desde "Mi Monotributo → Cuota / VEP".`;
    },
    accion: { label: 'Ver Honorarios en Cuota / VEP', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'cuota' } }
  },
  {
    id: 'alertas_y_documentos',
    titulo: 'Buzón de Alertas ARCA y Documentos',
    frasesClave: [
      'que alertas tengo',
      'tengo alertas',
      'buzon de alertas',
      'donde bajo mi constancia',
      'donde descargo el vep',
      'que documentos tengo',
      'documentos del estudio'
    ],
    palabrasClave: ['alertas', 'alerta', 'buzon', 'documentos', 'documento', 'constancia'],
    pesoExtra: 3,
    responder: ({ contextoApp }) => {
      const buz = contextoApp?.buzonAlertas;
      const docs = contextoApp?.documentosEstudio;
      if (buz || docs) {
        const cantAl = buz?.cantidad ?? 0;
        const cantDoc = docs?.cantidad ?? 0;
        const titulosAl =
          cantAl > 0 && Array.isArray(buz?.alertas)
            ? `: ${buz.alertas.slice(0, 3).map((a) => a.titulo).join(', ')}`
            : '';
        return `Tenés ${cantAl} ${cantAl === 1 ? 'alerta' : 'alertas'} en tu Buzón ARCA${titulosAl}, y ${cantDoc} ${cantDoc === 1 ? 'documento disponible' : 'documentos disponibles'} del estudio para ver o descargar en "Mi Monotributo → Cuota / VEP".`;
      }
      return 'En "Mi Monotributo → Cuota / VEP" encontrás tu Buzón de Alertas ARCA y la sección "Documentos del Estudio" para descargar tus VEPs, constancias y comprobantes enviados.';
    },
    accion: { label: 'Ir a Alertas y Documentos', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'cuota' } }
  },
  {
    id: 'tu_plata_disponible',
    titulo: 'Tu plata y disponible libre',
    frasesClave: [
      'cuanto puedo retirar',
      'cuanto puedo sacar',
      'cuanto puedo gastar',
      'disponible libre',
      'tu plata',
      'colchon 15',
      'colchon financiero'
    ],
    palabrasClave: ['retirar', 'sacar', 'gastar', 'libre', 'disponible', 'plata', 'colchon'],
    pesoExtra: 2,
    responder: ({ contextoApp, resumenFinanciero }) => {
      const tp = contextoApp?.tuPlata || null;
      const cobrado = tp ? Number(tp.cobradoMes || 0) : Number(resumenFinanciero?.totalCobradoMes || 0);
      if (cobrado > 0) {
        const libre = formatARS(tp ? tp.disponibleLibre : resumenFinanciero?.limiteLibre || 0);
        const monoYColchon = formatARS(
          tp
            ? tp.reservaMonotributoYColchon
            : resumenFinanciero?.reservaMonotributoYColchon ??
                (Number(resumenFinanciero?.reservaMonotributo || 0) +
                  Number(resumenFinanciero?.colchonFinanciero || 0))
        );
        const fijosPend = tp ? Number(tp.gastosFijosPendientesTotal || 0) : Number(resumenFinanciero?.gastosFijosPendientes || 0);
        const cuotaPrest = tp ? Number(tp.reservaPrestamos || 0) : Number(resumenFinanciero?.reservaPrestamos || 0);
        const ingresoPrest = tp ? Number(tp.ingresoPrestamosMes || 0) : Number(resumenFinanciero?.ingresoPrestamosMes || 0);
        const enDeficit = tp ? tp.gastosSuperanCobrado : resumenFinanciero?.gastosSuperanCobrado;
        const faltante = tp ? tp.faltanteParaCubrir : resumenFinanciero?.faltanteParaCubrir || 0;
        const mes = tp?.mes || resumenFinanciero?.nombreMes || 'este mes';

        if (enDeficit) {
          return (
            `Según lo registrado en ${mes}, tus gastos y obligaciones superan lo cobrado por ${formatARS(faltante)}, por eso hoy tu disponible libre es $ 0,00.` +
            (fijosPend > 0 ? ` Tenés ${formatARS(fijosPend)} en gastos fijos pendientes.` : '') +
            (cuotaPrest > 0 ? ` Tu cuota de préstamo pendiente es de ${formatARS(cuotaPrest)}.` : '') +
            ` Conviene sumar nuevos cobros o reclamar lo que te deben antes de retirar dinero.`
          );
        }

        const partes = [
          `Hoy podés gastar o retirar de tus ventas hasta ${libre} sin tocar tus obligaciones ni tu colchón.`
        ];
        partes.push(`Ya dejamos reservados ${monoYColchon} para Monotributo + Colchón del 15%.`);
        if (fijosPend > 0) {
          partes.push(`También separamos ${formatARS(fijosPend)} para tus gastos fijos pendientes.`);
        }
        if (cuotaPrest > 0) {
          partes.push(`Además reservamos ${formatARS(cuotaPrest)} para tu cuota de préstamo del mes.`);
        }
        if (ingresoPrest > 0) {
          partes.push(
            `Recordá que aparte tenés ${formatARS(ingresoPrest)} de préstamo acreditado en caja/banco (que no se mezcla con tus ventas).`
          );
        }
        return partes.join(' ');
      }

      return 'El Disponible libre es lo que te queda de lo cobrado en el mes después de restar tus gastos, gastos fijos pendientes, cuotas de préstamo, cuota de Monotributo y un colchón automático del 15%. Al registrar tu primera venta o factura del mes vas a ver el monto exacto en Inicio.';
    },
    accion: { label: 'Ver Tu plata en Inicio', tipo: 'nav', payload: { tab: 'inicio' } }
  },
  {
    id: 'efectivo_banco_te_deben',
    titulo: 'Efectivo, Banco/Billetera y Te deben',
    frasesClave: [
      'efectivo en caja',
      'banco billetera',
      'te deben',
      'cuanto me deben',
      'cobros pendientes',
      'de donde sale cada caja'
    ],
    palabrasClave: ['efectivo', 'caja', 'banco', 'billetera', 'deben', 'saldo', 'cobros'],
    responder: ({ contextoApp }) => {
      const tp = contextoApp?.tuPlata;
      if (tp) {
        return `Este mes tenés ${formatARS(tp.efectivoEnCaja)} en Efectivo en caja, ${formatARS(tp.bancoBilletera)} en Banco / Billetera y ${formatARS(tp.teDeben)} en Te deben (fiados y facturas pendientes). Efectivo suma caja presencial; Banco suma transferencias/QR sin duplicar con caja.`;
      }
      return 'Efectivo en caja suma tus ventas en efectivo (más ingresos de cambio y menos retiros en Comercio). Banco / Billetera suma cobros por transferencia, QR, Mercado Pago o tarjeta sin duplicar facturas con caja. Te deben agrupa fiados y facturas pendientes de cobro; al marcarlos como cobrados pasan al saldo real.';
    },
    accion: { label: 'Ir a Cobros pendientes', tipo: 'nav', payload: { tab: 'ventas', subTab: 'pendientes' } }
  },
  {
    id: 'cuaderno_caja_rapida',
    titulo: 'Cuaderno de Caja / Caja Rápida',
    frasesClave: [
      'caja rapida',
      'cuaderno de caja',
      'cuaderno de ventas',
      'anotar venta',
      'cierre de caja',
      'fiados',
      'cambio o retiro'
    ],
    palabrasClave: ['cuaderno', 'rapida', 'mostrador', 'fiado', 'fiados', 'cierre', 'cambio', 'retiro'],
    responder: () =>
      'Si operás con unidad Comercio, en Ventas → Caja Rápida podés anotar cada venta en 3 toques eligiendo Efectivo, Transferencia/QR, Tarjeta o Fiado. Con "± Cambio / Retiro" ajustás el efectivo físico sin contaminar tus ventas ni el Monotributo, y al final del día podés hacer el Cierre de Caja.',
    accion: { label: 'Abrir Caja Rápida', tipo: 'nav', payload: { tab: 'ventas', subTab: 'caja' } }
  },
  {
    id: 'agrupar_ventas_dia',
    titulo: 'Agrupar ventas del día en 1 Factura C',
    frasesClave: [
      'juntar las ventas del dia',
      'agrupar ventas',
      'una sola factura',
      '1 factura',
      'varias ventas en una factura',
      'ventas varias'
    ],
    palabrasClave: ['juntar', 'agrupar', 'lote', 'varias', 'chicas', 'agrupador'],
    pesoExtra: 2,
    responder: () =>
      `La regla general de ARCA es facturar cada venta al momento de cobrarla. Como excepción práctica en Caja Rápida, podés tildar varias ventas chicas de la misma fecha hechas a Consumidor Final (cuando nadie pidió factura con CUIT y el total no supera ${formatARS(TOPE_CONSUMIDOR_FINAL)}) y tocar "Agrupar en 1 Factura C" con concepto "Ventas varias - Caja diaria".`,
    accion: { label: 'Ir a Caja Rápida', tipo: 'nav', payload: { tab: 'ventas', subTab: 'caja' } }
  },
  {
    id: 'factura_c_senas',
    titulo: 'Hacer Factura C y Señas / Cobro parcial',
    frasesClave: [
      'como hago una factura',
      'hacer factura c',
      'solo me dejaron una sena',
      'dejaron una sena',
      'cobro parcial',
      'pago parcial',
      'todavia no me pagaron'
    ],
    palabrasClave: ['sena', 'parcial', 'adelanto', 'factura', 'facturar', 'cobraste'],
    pesoExtra: 2,
    responder: () =>
      'En "¿Cuánto cobraste?" poné siempre el monto total de la operación (no solo la seña). Abajo, en "¿Ya te pagaron?", elegí "Sí, ya cobré" si pagaron todo, "Todavía no" si queda a cobrar en cuenta corriente, o "Una parte" para anotar el monto exacto de la seña recibida: el saldo pendiente pasa directo a Te deben.',
    accion: { label: 'Ir a Factura C', tipo: 'nav', payload: { tab: 'ventas', subTab: 'facturar' } }
  },
  {
    id: 'dictado_por_voz',
    titulo: 'Dictado por voz en Factura C',
    frasesClave: [
      'dictado por voz',
      'dictar por voz',
      'dictar factura',
      'hablar por microfono',
      'como funciona el dictado'
    ],
    palabrasClave: ['voz', 'dictar', 'dictado', 'microfono', 'hablar', 'audio'],
    pesoExtra: 2,
    responder: () =>
      'En Factura C (Plan Plus, Plan Integral o Demo), mantené apretado el botón de micrófono mientras hablás (ej: "Factura por servicios de reparación 120 mil pesos por transferencia") y soltalo para enviarlo a la IA. Si preferís un toque corto, tocá "Listo · Enviar a la IA" cuando termines de dictar para que complete el formulario.',
    accion: { label: 'Probar en Factura C', tipo: 'nav', payload: { tab: 'ventas', subTab: 'facturar' } }
  },
  {
    id: 'consumidor_final_rg5616',
    titulo: 'Consumidor Final, DNI y Condición IVA (RG 5616)',
    frasesClave: [
      'pedir el dni o iva',
      'pedir dni a cada cliente',
      'condicion iva',
      'consumidor final',
      'rg 5616',
      'rg 5866',
      'cuando pedir cuit'
    ],
    palabrasClave: ['dni', 'consumidor', 'final', 'receptor', 'rg5616', 'rg5866', 'identificacion'],
    pesoExtra: 2,
    responder: () =>
      `A un cliente común de mostrador por debajo de ${formatARS(TOPE_CONSUMIDOR_FINAL)} NO hace falta pedirle DNI ni condición frente al IVA: dejá marcado "Consumidor Final" y la app envía automáticamente el código 5 de ARCA (RG 5616). Solo si el comprador pide factura con CUIT o la operación iguala o supera los ${formatARS(TOPE_CONSUMIDOR_FINAL)}, elegí "Con CUIT o DNI".`,
    accion: { label: 'Ir a Factura C', tipo: 'nav', payload: { tab: 'ventas', subTab: 'facturar' } }
  },
  {
    id: 'presupuestos_agenda',
    titulo: 'Presupuestos en PDF y Agenda de clientes',
    frasesClave: [
      'hacer presupuesto',
      'presupuestos en pdf',
      'agenda de clientes',
      'clientes frecuentes',
      'mandar por whatsapp'
    ],
    palabrasClave: ['presupuesto', 'presupuestos', 'agenda', 'clientes', 'frecuentes', 'pdf'],
    responder: () =>
      'Desde Ventas podés armar Presupuestos con tu marca, exportarlos a PDF o mandarlos por WhatsApp sin generar deuda fiscal en ARCA. Además, en la Agenda guardás tus clientes frecuentes una sola vez (nombre, CUIT/DNI, IVA y teléfono) para reutilizarlos en un toque.',
    accion: { label: 'Ir a Presupuestos', tipo: 'nav', payload: { tab: 'ventas', subTab: 'presupuesto' } }
  },
  {
    id: 'nota_credito_anular',
    titulo: 'Anular una factura (Nota de Crédito C)',
    frasesClave: [
      'anular una factura',
      'me equivoque en una factura',
      'nota de credito',
      'cancelar factura'
    ],
    palabrasClave: ['anular', 'credito', 'equivocar', 'equivoque', 'error', 'nc'],
    responder: () =>
      'Las facturas emitidas en ARCA no se borran: se anulan con una Nota de Crédito C. Al pie de Factura C tocá "¿Te equivocaste en una factura? Anularla (Nota de Crédito C)" e indicá el comprobante original asociado.',
    accion: { label: 'Ir a Factura C', tipo: 'nav', payload: { tab: 'ventas', subTab: 'facturar' } }
  },
  {
    id: 'cargar_gastos_foto',
    titulo: 'Cargar gastos y fotos de tickets',
    frasesClave: [
      'que fotos o archivos puedo subir',
      'cargar un gasto',
      'subir ticket',
      'sacar foto',
      'leer ticket con ia'
    ],
    palabrasClave: ['foto', 'fotos', 'archivo', 'archivos', 'ticket', 'tickets', 'comprobante', 'boleta'],
    responder: () =>
      'Podés subir fotos sacadas desde la cámara, imágenes de galería o archivos PDF (y extractos en CSV). En Plan Plus y Plan Integral la IA lee fecha, importe y datos fiscales automáticamente; en Plan Esencial podés pasarte a Plan Plus para habilitar la lectura IA de gastos y la carga de extractos. Todo queda respaldado para GR Estudio.',
    accion: { label: 'Ir a Cargar gasto', tipo: 'nav', payload: { tab: 'gastos', subTab: 'cargar' } }
  },
  {
    id: 'extracto_banco_mp',
    titulo: 'Subir Extracto Bancario / Mercado Pago',
    frasesClave: [
      'extracto de mercado pago',
      'extracto del banco',
      'resumen bancario',
      'subir extracto',
      'mercadopago csv',
      'conciliacion bancaria'
    ],
    palabrasClave: ['extracto', 'resumen', 'mercadopago', 'mercado', 'csv', 'conciliacion', 'bancario'],
    pesoExtra: 3,
    responder: () =>
      'Usá el acceso directo "Subir extracto Banco / MP" (en Inicio o en el menú lateral de PC). Eso preselecciona "Resumen Bancario / Mercado Pago", lo envía directo a GR Estudio para conciliar retenciones/percepciones SIRCREB y NO suma ni duplica gastos dentro de tu tablero diario.',
    accion: { label: 'Subir extracto ahora', tipo: 'extracto' }
  },
  {
    id: 'gastos_fijos',
    titulo: 'Gastos Fijos mensuales',
    frasesClave: [
      'gastos fijos',
      'alquiler luz internet',
      'pagado sin boleta',
      'pagar y subir boleta',
      'se reinician cada mes'
    ],
    palabrasClave: ['fijos', 'fijo', 'alquiler', 'luz', 'internet', 'honorarios', 'recurrente'],
    pesoExtra: 2,
    responder: () =>
      'En "Gastos fijos" cargás una sola vez pagos de todos los meses (alquiler, luz, internet, honorarios) y cada día 1 vuelven solos a Pendiente. Al pagar tenés 2 opciones: "Pagar y subir boleta" (precarga el comprobante y no duplica el monto) o "Pagado sin boleta" (descuenta solo de tu Banco o Efectivo sin ensuciar tus gastos fiscales).',
    accion: { label: 'Abrir Gastos fijos', tipo: 'gastosFijos' }
  },
  {
    id: 'evaluador_prestamos_cft',
    titulo: 'Evaluador de Préstamos y CFT',
    frasesClave: [
      'prestamo no suma a mis ventas',
      'evaluador de prestamos',
      'me ofrecieron un prestamo',
      'que es el cft',
      'costo financiero total',
      'no suma a monotributo'
    ],
    palabrasClave: ['prestamo', 'prestamos', 'cft', 'credito', 'bancos', 'financiero'],
    pesoExtra: 3,
    responder: () =>
      'El CFT es el costo real total que pagás (interés + IVA + gastos administrativos; como referencia en Argentina, líneas bancarias formales suelen ubicarse bastante por debajo de créditos de consumo o billeteras de tasa alta). Cuando recibís un préstamo, el dinero suma a tu Banco o Efectivo para que veas tu caja real, pero NUNCA suma a tus ventas ni al tope del Monotributo.',
    accion: {
      label: 'Evaluar préstamo',
      tipo: 'prestamos',
      payload: { solapa: 'evaluar' }
    }
  },
  {
    id: 'pagar_cuotas_prestamo',
    titulo: 'Pagar cuotas de préstamos',
    frasesClave: [
      'pagar cuota de prestamo',
      'registrar cuota',
      'cuotas del mes',
      'deshacer cuota'
    ],
    palabrasClave: ['cuota', 'cuotas', 'deshacer', 'mensual'],
    responder: () =>
      'En "Préstamos / CFT → Mis préstamos" tocás "Pagar cuota de este mes" y elegís si salió de Banco/Billetera o Efectivo en caja. Automáticamente pasa de reserva a pago realizado sin contar dos veces ni mezclarse con compras del Monotributo, y si te equivocás podés tocar "Deshacer".',
    accion: {
      label: 'Ir a Mis préstamos',
      tipo: 'prestamos',
      payload: { solapa: 'mis' }
    }
  },
  {
    id: 'mis_topes_monotributo',
    titulo: 'Cómo leer Mis Topes de Monotributo',
    frasesClave: [
      'como leo mis topes',
      'mis topes',
      'tope monotributo',
      'cuanto puedo facturar',
      'ventana movil 12 meses',
      'recategorizacion'
    ],
    palabrasClave: ['tope', 'topes', 'categoria', 'facturar', 'anual', 'recategorizacion', 'semaforo'],
    pesoExtra: 2,
    responder: ({ contextoApp, cliente, calculos }) => {
      const cat = contextoApp?.identificacion?.categoria
        ? contextoApp.identificacion.categoria
        : cliente?.Categoria_Actual
          ? `Categoría ${cliente.Categoria_Actual}`
          : 'tu categoría actual';
      const topes = contextoApp?.misTopes;
      if (topes && topes.topeCategoria > 0) {
        return `En ${cat} llevás facturados ${formatARS(topes.facturacion12m)} en los últimos 12 meses (${topes.pctFacturacionUsado}% del tope de ${formatARS(topes.topeCategoria)}, te quedan ${formatARS(topes.disponibleAntesDeSubir)} antes de recategorizar). En compras/gastos llevás ${formatARS(topes.gastosAcumulados12m)} sobre un límite de ${formatARS(topes.limiteAnualGastos)} (${topes.porcentajeTopeArt20} Art. 20 Ley de Monotributo).`;
      }
      const tope = calculos?.topeCat ? ` (${formatARS(calculos.topeCat)} anuales)` : '';
      return `La barra superior y "Mi Monotributo → Mis Topes" suman lo facturado en los últimos 12 meses móviles frente al tope de ${cat}${tope}. Si vas en verde estás cubierto; cerca del 80% conviene simular la próxima factura antes de emitir.`;
    },
    accion: { label: 'Ver Mis Topes', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'cuanto' } }
  },
  {
    id: 'limite_gastos_art20',
    titulo: 'Qué gastos cuentan y límite 40% / 80% (Art. 20)',
    frasesClave: [
      'limite de gastos 40 80',
      'que gastos cuentan para el monotributo',
      'art 20',
      'tope de compras y gastos',
      '40 por ciento 80 por ciento'
    ],
    palabrasClave: ['40', '80', 'art', '20', 'cuentan', 'compras', 'operativos', 'mercaderia'],
    pesoExtra: 2,
    responder: () =>
      'Para el Monotributo cuentan tus compras de mercadería y gastos del negocio vinculados a tu actividad (luz, internet, alquiler, insumos con factura o ticket respaldado). Según el Art. 20 de la Ley de Monotributo, ARCA controla que en 12 meses no superen el 40% del tope de Categoría K si hacés Servicios, o el 80% si hacés Comercio. Cuotas de préstamos y retiros personales no suman acá.',
    accion: { label: 'Ver control en Mi Monotributo', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'cuanto' } }
  },
  {
    id: 'cuota_mensual_vep',
    titulo: 'Cuota mensual y VEP',
    frasesClave: [
      'cuando vence mi cuota',
      'cuanto pago de monotributo',
      'ya pague la cuota',
      'ya pague el monotributo',
      'descargar vep',
      'pedir vep',
      'cuando vence mi vep',
      'constancia monotributo',
      'pago vep',
      'debito automatico',
      'debito cbu',
      'debito rechazado',
      'vep de rescate',
      'se debita solo',
      'no me debitaron'
    ],
    palabrasClave: [
      'vep',
      'vence',
      'vencimiento',
      'constancia',
      'dia 20',
      'mensual',
      'cuota',
      'monotributo',
      'debito',
      'automatico',
      'rechazado',
      'rescate'
    ],
    pesoExtra: 3,
    responder: ({ contextoApp, cliente }) => {
      const c = contextoApp?.cuotaMonotributo;
      if (c) {
        const vtoTxt = c.fechaVencimiento ? `${c.fechaVencimiento} (día ${c.diaVencimiento})` : `día ${c.diaVencimiento}`;
        if (c.esDebitoAutomatico && c.debitoRechazadoMes) {
          return `Tu cuota es de ${c.importeFormateado} (${c.medioPagoLabel}) y este mes figura como Débito rechazado. Pedí tu VEP de rescate en "Mi Monotributo → Cuota / VEP" y subí el comprobante desde ahí cuando lo pagues.`;
        }
        if (c.esDebitoAutomatico && !c.esExento) {
          return `Tenés Débito automático activo (${c.medioPagoLabel}) para tu cuota de ${c.importeFormateado}. Recordá tener saldo disponible en tu cuenta o tarjeta antes del día ${c.diaVencimiento} (vence ${vtoTxt}). No generes un VEP manual para evitar pagar doble.`;
        }
        const vepTxt = c.vepDisponible ? ' Tenés un VEP listo para descargar.' : '';
        return `Tu cuota mensual del Monotributo es de ${c.importeFormateado}, vence el ${vtoTxt} y figura como ${c.estado}.${vepTxt} Si subís el comprobante en "Mi Monotributo → Cuota / VEP", Inicio deja de reservarte ese monto para no contarlo dos veces.`;
      }
      const dia = cliente?.Dia_Vencimiento || 20;
      const cuota = cliente?.Importe_Cuota > 0 ? ` (${formatARS(cliente.Importe_Cuota)})` : '';
      return `La cuota mensual del Monotributo${cuota} vence habitualmente el día ${dia} de cada mes. En "Mi Monotributo → Cuota / VEP" podés pedir/descargar tu VEP o informar tu débito automático y pago de Honorarios para que Inicio no los reserve dos veces.`;
    },
    accion: { label: 'Ir a Cuota / VEP', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'cuota' } }
  },
  {
    id: 'unidades_explotacion',
    titulo: 'Unidades de explotación (solo lectura)',
    frasesClave: [
      'no puedo editar mis unidades',
      'editar unidades',
      'cambiar punto de venta',
      'comercio y servicios',
      'parametros fisicos'
    ],
    palabrasClave: ['unidades', 'unidad', 'editar', 'alquiler', 'superficie', 'energia', 'punto'],
    pesoExtra: 2,
    responder: () =>
      'Las unidades de explotación (Comercio, Servicios, puntos de venta, m², kWh y alquileres) están bloqueadas en solo lectura para evitar desajustes con el padrón de ARCA. Si abriste un local o cambiaste de actividad, tocá "Solicitar actualización al Estudio" y GR Estudio lo ajusta.',
    accion: { label: 'Ver Mi Actividad', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'actividad' } }
  },
  {
    id: 'modo_pc_escritorio',
    titulo: 'Uso desde computadora (Modo PC)',
    frasesClave: [
      'modo pc',
      'usar en computadora',
      'pantalla grande',
      'arrastrar pdf'
    ],
    palabrasClave: ['pc', 'computadora', 'escritorio', 'barra', 'lateral', 'arrastrar'],
    responder: () =>
      'Desde una computadora (pantalla ancha), la barra inferior pasa a ser un menú lateral fijo a la izquierda con acceso rápido a Inicio, Ventas, Gastos, Extracto Banco/MP y Mi Monotributo, con la misma cuenta y datos sincronizados al instante con tu celular.'
  },
  {
    id: 'modo_demo',
    titulo: 'Modo Demo (vista previa)',
    frasesClave: [
      'modo demo',
      'datos de prueba',
      'es real o prueba'
    ],
    palabrasClave: ['demo', 'prueba', 'ficticio', 'simulador', 'simulado'],
    responder: () =>
      'El Modo Demo usa datos de ejemplo para que pruebes facturas, caja rápida, gastos fijos y préstamos con tranquilidad: nada de lo que hagas ahí se envía a ARCA ni modifica planillas reales del estudio.'
  },
  {
    id: 'precio_unitario_maximo',
    titulo: 'Precio unitario máximo en Comercio',
    frasesClave: [
      'precio unitario maximo',
      'no me deja facturar un producto caro',
      '716840',
      'tope por producto'
    ],
    palabrasClave: ['unitario', 'producto', 'mueble', 'muebles', 'limite'],
    responder: () =>
      `En actividades de Comercio (venta de cosas muebles), ARCA fija un precio unitario máximo vigente de ${formatARS(PRECIO_UNITARIO_MAXIMO_BIENES)} por bien individual; si se supera, la app bloquea el envío y avisa al estudio. En unidades de Servicios este tope no aplica.`
  },
  {
    id: 'biometria_seguridad',
    titulo: 'Huella / PIN y seguridad',
    frasesClave: [
      'activar huella',
      'huella dactilar',
      'biometria',
      'rostro o pin'
    ],
    palabrasClave: ['huella', 'biometria', 'biometrica', 'pin', 'rostro', 'seguridad'],
    responder: () =>
      'Podés vincular la huella, rostro o PIN de tu celular para entrar rápido y confirmar facturas automáticas de forma segura. Se activa desde el aviso superior o desde el pie de la app.'
  }
];

function calcularPuntajeTema(tema, qNormalizada, tokensConsulta) {
  let score = 0;

  for (const frase of tema.frasesClave || []) {
    const fNorm = normalizarConsultaAsistente(frase);
    if (!fNorm) continue;
    if (qNormalizada === fNorm) {
      score += 12;
    } else if (qNormalizada.includes(fNorm)) {
      score += 7;
    } else {
      const fTokens = fNorm.split(' ').filter((t) => t.length >= 3);
      if (fTokens.length >= 2) {
        const hits = fTokens.filter((t) => tokensConsulta.includes(t)).length;
        if (hits === fTokens.length) score += 5;
        else if (hits >= 2 && hits >= Math.ceil(fTokens.length * 0.6)) score += 2.5;
      }
    }
  }

  for (const kw of tema.palabrasClave || []) {
    const kNorm = normalizarConsultaAsistente(kw);
    if (!kNorm) continue;
    if (tokensConsulta.includes(kNorm)) {
      score += 2;
    } else if (kNorm.length >= 5 && qNormalizada.includes(kNorm)) {
      score += 1.5;
    }
  }

  if (score > 0 && tema.pesoExtra) {
    score += tema.pesoExtra * 0.25;
  }

  return score;
}

export function normalizarAccionAsistente(accionRaw = null) {
  if (!accionRaw || typeof accionRaw !== 'object') return null;
  const label = String(accionRaw.label || '').trim();
  const tipo = String(accionRaw.tipo || '').trim();
  if (!label || !tipo) return null;

  if (tipo === 'tab' || tipo === 'nav') {
    if (typeof accionRaw.payload === 'string') {
      const [tabPart, subPart = ''] = accionRaw.payload.split(':');
      return {
        label,
        tipo: 'nav',
        payload: { tab: tabPart || 'inicio', subTab: subPart }
      };
    }
    const obj = accionRaw.payload && typeof accionRaw.payload === 'object' ? accionRaw.payload : {};
    return {
      label,
      tipo: 'nav',
      payload: { tab: obj.tab || 'inicio', subTab: obj.subTab || '' }
    };
  }

  if (tipo === 'extracto' || tipo === 'gastosFijos') {
    return { label, tipo, payload: accionRaw.payload ?? null };
  }

  if (tipo === 'prestamos') {
    const solapa =
      typeof accionRaw.payload === 'string'
        ? accionRaw.payload
        : accionRaw.payload?.solapa || 'evaluar';
    return { label, tipo: 'prestamos', payload: { solapa } };
  }

  return null;
}

export function parsearRespuestaRemotaAsistente(
  rawResp = null,
  { pregunta = '', cliente = null, whatsappEstudio = '' } = {}
) {
  const urlWhatsapp = construirUrlWhatsappAsistente({
    pregunta,
    cliente,
    whatsappEstudio
  });
  const textoBruto = String(rawResp?.respuesta || '').trim();
  if (!rawResp?.ok || !textoBruto) {
    return null;
  }

  const textoLimpio = sanitizarRespuestaAsistente(textoBruto);
  if (!textoLimpio) return null;

  const esSensible = Boolean(detectarTemaFiscalSensible(pregunta));
  const derivarEstudio = Boolean(rawResp?.derivarEstudio) || esSensible;

  return {
    temaId: 'ia_asistente_gr',
    titulo: 'Asistente GR',
    texto: textoLimpio,
    accion: normalizarAccionAsistente(rawResp?.accion),
    recomendarWhatsApp: derivarEstudio,
    derivarEstudio,
    esTemaSensible: esSensible,
    origen: 'ia',
    kbCargada: rawResp?.kbCargada !== false,
    kbArchivos: Number(rawResp?.kbArchivos || 0),
    kbTieneTablaVigente: Boolean(rawResp?.kbTieneTablaVigente),
    kbError: rawResp?.kbError || null,
    modeloUsado: rawResp?.modeloUsado || null,
    urlWhatsapp
  };
}

export async function resolverConsultaAsistenteConRespaldo({
  cuit = '',
  pin = '',
  pregunta = '',
  historial = [],
  contextoApp = null,
  cliente = null,
  resumenFinanciero = null,
  calculos = null,
  whatsappEstudio = '',
  esSesionDemo = false,
  consultarRemoto = null,
  timeoutMs = 20000,
  onFallbackWarn = null
} = {}) {
  const respuestaLocal = responderConsultaAsistente(pregunta, {
    contextoApp,
    cliente,
    resumenFinanciero,
    calculos,
    whatsappEstudio
  });

  // En Modo Demo (sin backend real), responder al instante desde el motor local si conoce el tema
  if (esSesionDemo && respuestaLocal.temaId !== 'sin_coincidencia') {
    return respuestaLocal;
  }

  // En Modo Real: TODA pregunta va primero al backend IA sin ser interceptada por el motor local
  if (typeof consultarRemoto === 'function') {
    let motivoFallback = '';
    try {
      const resRemota = await consultarRemoto({
        cuit: cuit || cliente?.CUIT || cliente?.cuit || '',
        pin,
        pregunta,
        historial,
        contextoApp,
        isDemo: esSesionDemo,
        timeoutMs
      });
      const errCode = String(resRemota?.code || resRemota?.errorCode || '').toUpperCase();
      if (
        resRemota &&
        resRemota.ok === false &&
        (errCode === 'PLAN_FEATURE_LOCKED' || errCode === 'MORA_SOLO_LECTURA' || errCode === 'CUENTA_INACTIVA')
      ) {
        return {
          temaId: 'bloqueado_plan_o_mora',
          titulo:
            errCode === 'MORA_SOLO_LECTURA'
              ? 'Cuenta en modo solo lectura'
              : 'Módulo disponible desde Plan Plus',
          texto:
            resRemota.message ||
            resRemota.mensaje ||
            resRemota.error ||
            'El Asistente GR IA no está habilitado para tu cuenta actualmente.',
          accion: null,
          derivarEstudio: false,
          recomendarWhatsApp: false,
          origen: 'bloqueado',
          bloqueado: true,
          errorCode: errCode
        };
      }
      const parsed = parsearRespuestaRemotaAsistente(resRemota, {
        pregunta,
        cliente,
        whatsappEstudio
      });
      if (parsed) {
        return parsed;
      }
      motivoFallback =
        resRemota?.error ||
        (resRemota?.timeout
          ? `Timeout superado (${timeoutMs} ms)`
          : 'Respuesta vacía o inválida de Bot1');
    } catch (err) {
      motivoFallback = err?.message || 'Error de red consultando Bot1';
    }

    if (motivoFallback) {
      onFallbackWarn?.(motivoFallback);
    }
  }

  return respuestaLocal;
}

export function responderConsultaAsistente(
  pregunta = '',
  { contextoApp = null, cliente = null, resumenFinanciero = null, calculos = null, whatsappEstudio = '' } = {}
) {
  const preguntaLimpia = String(pregunta || '').trim();
  const qNorm = normalizarConsultaAsistente(preguntaLimpia);
  const urlWhatsapp = construirUrlWhatsappAsistente({
    pregunta: preguntaLimpia,
    cliente,
    whatsappEstudio
  });

  if (!qNorm) {
    return {
      temaId: 'vacio',
      titulo: '¿En qué te ayudo?',
      texto: 'Escribí tu consulta (por ejemplo: plan, honorarios, extracto, seña, disponible libre o préstamo) o tocá una de las preguntas rápidas.',
      accion: null,
      recomendarWhatsApp: false,
      derivarEstudio: false,
      esTemaSensible: false,
      origen: 'local',
      urlWhatsapp
    };
  }

  // 1. Resguardo profesional prioritario ante temas fiscales sensibles
  const sensible = detectarTemaFiscalSensible(preguntaLimpia);
  if (sensible) {
    return {
      ...sensible,
      derivarEstudio: true,
      origen: 'local',
      urlWhatsapp
    };
  }

  // 2. Búsqueda por puntaje sobre la base curada
  const tokensConsulta = qNorm.split(' ').filter(Boolean);
  let mejorTema = null;
  let mejorScore = 0;

  for (const tema of BASE_CONOCIMIENTO_ASISTENTE) {
    const puntaje = calcularPuntajeTema(tema, qNorm, tokensConsulta);
    if (puntaje > mejorScore) {
      mejorScore = puntaje;
      mejorTema = tema;
    }
  }

  if (mejorTema && mejorScore >= 2) {
    const respuestaGenerada = mejorTema.responder({
      contextoApp,
      cliente,
      resumenFinanciero,
      calculos,
      pregunta: preguntaLimpia
    });
    return {
      temaId: mejorTema.id,
      titulo: mejorTema.titulo,
      texto: sanitizarRespuestaAsistente(respuestaGenerada),
      accion: mejorTema.accion || null,
      recomendarWhatsApp: false,
      derivarEstudio: false,
      esTemaSensible: false,
      origen: 'local',
      urlWhatsapp
    };
  }

  // 3. Respaldo seguro ante consultas no reconocidas -> derivar a WhatsApp GR Estudio
  return {
    temaId: 'sin_coincidencia',
    titulo: 'Te ayudamos personalmente',
    texto:
      'No encontré una guía exacta para esa consulta dentro de la app. Para darte una respuesta precisa sobre tu situación, escribinos directo por WhatsApp y te responde GR Estudio.',
    accion: null,
    recomendarWhatsApp: true,
    derivarEstudio: true,
    esTemaSensible: false,
    origen: 'local',
    urlWhatsapp
  };
}
