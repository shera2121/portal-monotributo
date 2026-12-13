import { TOPE_CONSUMIDOR_FINAL } from '../config.js';
import { cleanCUIT, formatARS } from './fiscalCalculations.js';

/**
 * Catálogo oficial RG 5616 (ARCA) de Condición frente al IVA del Receptor
 * para comprobantes Letra C (Factura C = 11, Nota de Crédito C = 13).
 * Las etiquetas se muestran siempre en español claro, sin códigos numéricos al contribuyente.
 */
export const CONDICIONES_IVA_RG5616 = [
  { id: 5, descripcion: 'Consumidor Final', requiereCuit: false },
  { id: 1, descripcion: 'IVA Responsable Inscripto', requiereCuit: true },
  { id: 6, descripcion: 'Responsable Monotributo', requiereCuit: true },
  { id: 4, descripcion: 'IVA Sujeto Exento', requiereCuit: true },
  { id: 7, descripcion: 'Sujeto No Categorizado', requiereCuit: false },
  { id: 15, descripcion: 'IVA No Alcanzado', requiereCuit: true },
  { id: 13, descripcion: 'Monotributista Social', requiereCuit: true },
  { id: 16, descripcion: 'Monotributo Trabajador Independiente Promovido', requiereCuit: true },
  { id: 10, descripcion: 'IVA Liberado – Ley N° 19.640', requiereCuit: true },
  { id: 9, descripcion: 'Cliente del Exterior', requiereCuit: false },
  { id: 8, descripcion: 'Proveedor del Exterior', requiereCuit: false }
];

export const CONDICION_CONSUMIDOR_FINAL = CONDICIONES_IVA_RG5616[0];

/**
 * Opciones visibles como respaldo cuando el padrón no responde para un receptor identificado.
 * Nunca muestra códigos numéricos al cliente monotributista.
 */
export const OPCIONES_CONDICION_IVA_FALLBACK = [
  { id: 1, descripcion: 'IVA Responsable Inscripto' },
  { id: 6, descripcion: 'Responsable Monotributo' },
  { id: 4, descripcion: 'IVA Sujeto Exento' },
  { id: 5, descripcion: 'Consumidor Final' },
  { id: 7, descripcion: 'Sujeto No Categorizado' },
  { id: 15, descripcion: 'IVA No Alcanzado' },
  { id: 13, descripcion: 'Monotributista Social' },
  { id: 16, descripcion: 'Monotributo Trabajador Independiente Promovido' },
  { id: 10, descripcion: 'IVA Liberado – Ley N° 19.640' },
  { id: 9, descripcion: 'Cliente del Exterior' }
];

function normalizarTexto(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Resuelve el par oficial { id, descripcion, requiereCuit } de RG 5616
 * a partir de un ID numérico y/o una descripción textual proveniente del padrón.
 */
export function resolverCondicionIvaRG5616(idRaw, descripcionRaw = '') {
  const idNum = Number(idRaw);
  if (Number.isInteger(idNum) && idNum > 0) {
    const porId = CONDICIONES_IVA_RG5616.find((c) => c.id === idNum);
    if (porId) {
      return {
        ...porId,
        descripcion: String(descripcionRaw || porId.descripcion).trim() || porId.descripcion
      };
    }
  }

  const txt = normalizarTexto(descripcionRaw);
  if (!txt) return null;

  if (txt.includes('consumidor final') || txt === 'cf') {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 5);
  }
  if (txt.includes('responsable inscripto') || txt === 'ri' || txt.includes('inscripto')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 1);
  }
  if (txt.includes('trabajador independiente') || txt.includes('promovido')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 16);
  }
  if (txt.includes('monotributista social') || txt.includes('monotributo social')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 13);
  }
  if (txt.includes('monotributo') || txt.includes('monotributista')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 6);
  }
  if (txt.includes('exento')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 4);
  }
  if (txt.includes('no categorizado')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 7);
  }
  if (txt.includes('no alcanzado')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 15);
  }
  if (txt.includes('19.640') || txt.includes('19640') || txt.includes('liberado')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 10);
  }
  if (txt.includes('cliente del exterior')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 9);
  }
  if (txt.includes('proveedor del exterior')) {
    return CONDICIONES_IVA_RG5616.find((c) => c.id === 8);
  }

  return null;
}

/**
 * Resuelve el CbteTipo bloqueado a Letra C para contribuyentes Monotributistas:
 * - Factura C -> 11
 * - Nota de Crédito C -> 13
 */
export function resolverCbteTipoMonotributo(tipoComprobante = 'Factura C') {
  const t = normalizarTexto(tipoComprobante);
  if (t.includes('nota') && t.includes('credito')) {
    return { cbteTipo: 13, etiqueta: 'Nota de Crédito C', letra: 'C' };
  }
  return { cbteTipo: 11, etiqueta: 'Factura C', letra: 'C' };
}

/**
 * Valida dígito verificador Módulo 11 de CUIT/CUIL argentino (11 dígitos).
 */
export function esCuitValidoModulo11(cuitRaw) {
  const cuit = cleanCUIT(cuitRaw);
  if (!/^\d{11}$/.test(cuit)) return false;
  const mult = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let suma = 0;
  for (let i = 0; i < 10; i += 1) {
    suma += Number(cuit[i]) * mult[i];
  }
  const resto = suma % 11;
  const digito = resto === 0 ? 0 : resto === 1 ? 9 : 11 - resto;
  return digito === Number(cuit[10]);
}

/**
 * Pre-validación integral RG 5616 previa a solicitar el CAE.
 * Garantiza coherencia entre CbteTipo (11 o 13), condicionIvaReceptorId, DocTipo, DocNro e importe.
 */
export function validarCoherenciaRG5616({
  tipoComprobante = 'Factura C',
  receptorTipo = 'Consumidor Final',
  receptorDocumento = '',
  condicionIvaReceptorId = null,
  condicionIvaDescripcion = '',
  importe = 0,
  facturaAsociada = ''
}) {
  const cbte = resolverCbteTipoMonotributo(tipoComprobante);
  const importeNum = Number(importe) || 0;
  const docDigitos = String(receptorDocumento || '').replace(/\D/g, '');
  const esConsumidorFinal = receptorTipo === 'Consumidor Final';

  if (cbte.cbteTipo === 13 && !String(facturaAsociada || '').trim()) {
    return {
      ok: false,
      error: 'Para emitir una Nota de Crédito C debés indicar el Número de Factura C asociada.'
    };
  }

  if (importeNum <= 0) {
    return {
      ok: false,
      error: 'Ingresá un importe total mayor a $ 0 antes de emitir.'
    };
  }

  // Caso 1: Consumidor Final (< $10.000.000 sin DNI, o con DNI 7-8 dígitos; nunca sobreescribe CUIT 11 dígitos)
  if (esConsumidorFinal && docDigitos.length !== 11) {
    const condCF = CONDICION_CONSUMIDOR_FINAL;
    const superaTope = importeNum >= TOPE_CONSUMIDOR_FINAL;

    if (!docDigitos) {
      if (superaTope) {
        return {
          ok: false,
          error: `Para operaciones de ${formatARS(TOPE_CONSUMIDOR_FINAL)} o más a Consumidor Final (RG 5866/2026), ARCA exige identificar al comprador con DNI (7-8 dígitos) o CUIT (11 dígitos) y validar CondicionIVAReceptorId.`
        };
      }
      return {
        ok: true,
        cbteTipo: cbte.cbteTipo,
        tipoComprobante: cbte.etiqueta,
        docTipo: 99,
        docNro: 0,
        condicionIvaReceptorId: condCF.id,
        CondicionIVAReceptorId: condCF.id,
        condicionIvaDescripcion: condCF.descripcion,
        etiquetaPrevia: `Comprobante automático: ${cbte.etiqueta} — Receptor: ${condCF.descripcion}`
      };
    }

    if (docDigitos.length >= 7 && docDigitos.length <= 8) {
      const condDni =
        resolverCondicionIvaRG5616(condicionIvaReceptorId, condicionIvaDescripcion) || condCF;
      return {
        ok: true,
        cbteTipo: cbte.cbteTipo,
        tipoComprobante: cbte.etiqueta,
        docTipo: 96,
        docNro: Number(docDigitos),
        condicionIvaReceptorId: condDni.id,
        CondicionIVAReceptorId: condDni.id,
        condicionIvaDescripcion: condDni.descripcion,
        etiquetaPrevia: `Comprobante automático: ${cbte.etiqueta} — Receptor: ${condDni.descripcion}`
      };
    }

    return {
      ok: false,
      error: 'El documento del Consumidor Final debe ser un DNI de 7 u 8 dígitos o un CUIT de 11 dígitos (o quedar vacío si el importe es menor al tope).'
    };
  }

  // Caso 2: Receptor identificado con CUIT (11 dígitos) / DNI específico o monto >= TOPE_CONSUMIDOR_FINAL
  if (!docDigitos) {
    return {
      ok: false,
      error: 'Ingresá el CUIT (11 dígitos) o DNI (7 u 8 dígitos) del receptor.'
    };
  }

  if (docDigitos.length !== 11 && (docDigitos.length < 7 || docDigitos.length > 8)) {
    return {
      ok: false,
      error: 'El documento del receptor debe ser un DNI válido (7 u 8 dígitos) o un CUIT válido (11 dígitos).'
    };
  }

  const docTipo = docDigitos.length === 11 ? 80 : 96;
  const docNro = Number(docDigitos);

  // Resolver condición frente al IVA del receptor (RG 5616 obligatoria, sin sobreescribir con CF si viene CUIT)
  const condResuelta = resolverCondicionIvaRG5616(
    condicionIvaReceptorId,
    condicionIvaDescripcion
  );

  if (!condResuelta) {
    return {
      ok: false,
      error: 'Falta definir la condición frente al IVA del receptor (CondicionIVAReceptorId RG 5616). Esperá la consulta automática del padrón o seleccionala manualmente de la lista.'
    };
  }

  if (condResuelta.requiereCuit && docTipo !== 80) {
    return {
      ok: false,
      error: `La condición "${condResuelta.descripcion}" exige un CUIT de 11 dígitos (no se puede emitir con DNI).`
    };
  }

  return {
    ok: true,
    cbteTipo: cbte.cbteTipo,
    tipoComprobante: cbte.etiqueta,
    docTipo,
    docNro,
    condicionIvaReceptorId: condResuelta.id,
    CondicionIVAReceptorId: condResuelta.id,
    condicionIvaDescripcion: condResuelta.descripcion,
    etiquetaPrevia: `Comprobante automático: ${cbte.etiqueta} — Receptor: ${condResuelta.descripcion}`
  };
}
