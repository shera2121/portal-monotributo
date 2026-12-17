import { ESTUDIO_INFO, PRECIO_UNITARIO_MAXIMO_BIENES, TOPE_CONSUMIDOR_FINAL } from '../config.js';
import { normalizarTelefonoWhatsAppAR } from './agendaClientes.js';
import { formatARS, formatCUIT } from './fiscalCalculations.js';

export const WHATSAPP_ESTUDIO_DEFAULT = '5493874071920';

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
    esTemaSensible: true
  };
}

export const BASE_CONOCIMIENTO_ASISTENTE = [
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
    responder: ({ resumenFinanciero }) => {
      if (resumenFinanciero && Number(resumenFinanciero.totalCobradoMes) > 0) {
        const libre = formatARS(resumenFinanciero.limiteLibre || 0);
        const monoYColchon = formatARS(
          resumenFinanciero.reservaMonotributoYColchon ??
            (Number(resumenFinanciero.reservaMonotributo || 0) +
              Number(resumenFinanciero.colchonFinanciero || 0))
        );
        const fijosPend = Number(resumenFinanciero.gastosFijosPendientes || 0);
        const cuotaPrest = Number(resumenFinanciero.reservaPrestamos || 0);
        const ingresoPrest = Number(resumenFinanciero.ingresoPrestamosMes || 0);

        if (resumenFinanciero.gastosSuperanCobrado) {
          return (
            `Según lo registrado en ${resumenFinanciero.nombreMes || 'este mes'}, tus gastos y obligaciones superan lo cobrado por ${formatARS(resumenFinanciero.faltanteParaCubrir || 0)}, por eso hoy tu disponible libre es $ 0,00.` +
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
      'cobros pendientes',
      'de donde sale cada caja'
    ],
    palabrasClave: ['efectivo', 'caja', 'banco', 'billetera', 'deben', 'saldo', 'cobros'],
    responder: () =>
      'Efectivo en caja suma tus ventas en efectivo (más ingresos de cambio y menos retiros en Comercio). Banco / Billetera suma cobros por transferencia, QR, Mercado Pago o tarjeta sin duplicar facturas con caja. Te deben agrupa fiados y facturas pendientes de cobro; al marcarlos como cobrados pasan al saldo real.',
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
      'En Factura C (Plan Plus o Demo), mantené apretado el botón de micrófono mientras hablás (ej: "Factura por servicios de reparación 120 mil pesos por transferencia") y soltalo para enviarlo a la IA. Si preferís un toque corto, tocá "Listo · Enviar a la IA" cuando termines de dictar para que complete el formulario.',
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
      'Podés subir fotos sacadas desde la cámara, imágenes de galería o archivos PDF (y extractos en CSV). En Plan Plus la IA lee fecha, importe y datos fiscales automáticamente; en Plan Básico sacás la foto o subís el PDF y completás solo lo necesario. Todo queda respaldado para GR Estudio.',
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
    responder: ({ cliente, calculos }) => {
      const cat = cliente?.Categoria_Actual ? `Categoría ${cliente.Categoria_Actual}` : 'tu categoría actual';
      const tope = calculos?.topeCat ? ` (${formatARS(calculos.topeCat)} anuales)` : '';
      return `La barra superior y "Mi Monotributo → ¿Cuánto?" suman lo facturado en los últimos 12 meses móviles frente al tope de ${cat}${tope}. Si vas en verde estás cubierto; cerca del 80% conviene simular la próxima factura antes de emitir para anticipar una recategorización.`;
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
      'Para el Monotributo cuentan tus compras de mercadería y gastos operativos vinculados a tu actividad (con factura o ticket respaldado). ARCA controla que en 12 meses no superen el 40% del tope de Categoría K si hacés Servicios, o el 80% si hacés Comercio. Cuotas de préstamos y retiros personales no suman acá.',
    accion: { label: 'Ver control en Mi Monotributo', tipo: 'nav', payload: { tab: 'monotributo', subTab: 'cuanto' } }
  },
  {
    id: 'cuota_mensual_vep',
    titulo: 'Cuota mensual y VEP',
    frasesClave: [
      'cuando vence mi cuota',
      'descargar vep',
      'pedir vep',
      'constancia monotributo',
      'pago vep'
    ],
    palabrasClave: ['vep', 'vence', 'vencimiento', 'constancia', 'dia 20', 'mensual'],
    pesoExtra: 2,
    responder: ({ cliente }) => {
      const dia = cliente?.Dia_Vencimiento || 20;
      const cuota = cliente?.Importe_Cuota > 0 ? ` (${formatARS(cliente.Importe_Cuota)})` : '';
      return `La cuota mensual del Monotributo${cuota} vence habitualmente el día ${dia} de cada mes. En "Mi Monotributo → Cuota / VEP" podés pedir o descargar tu VEP y tu constancia. Si cargás el comprobante como "Pago VEP / Monotributo", Inicio deja de reservarte ese monto para no descontarlo dos veces.`;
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

export function responderConsultaAsistente(
  pregunta = '',
  { cliente = null, resumenFinanciero = null, calculos = null, whatsappEstudio = '' } = {}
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
      texto: 'Escribí tu consulta (por ejemplo: extracto, seña, disponible libre, préstamo o tope) o tocá una de las preguntas rápidas.',
      accion: null,
      recomendarWhatsApp: false,
      esTemaSensible: false,
      urlWhatsapp
    };
  }

  // 1. Resguardo profesional prioritario ante temas fiscales sensibles
  const sensible = detectarTemaFiscalSensible(preguntaLimpia);
  if (sensible) {
    return {
      ...sensible,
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
    return {
      temaId: mejorTema.id,
      titulo: mejorTema.titulo,
      texto: mejorTema.responder({ cliente, resumenFinanciero, calculos, pregunta: preguntaLimpia }),
      accion: mejorTema.accion || null,
      recomendarWhatsApp: false,
      esTemaSensible: false,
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
    esTemaSensible: false,
    urlWhatsapp
  };
}
