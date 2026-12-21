import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

import {
  COLORES_MARCA_CLIENTE,
  DISENO_DEFAULT,
  ESTILOS_PLANTILLA,
  calcularLuminanciaRelativa,
  hexARgb,
  leerDisenoEfectivoCliente,
  normalizarEstiloPlantilla,
  obtenerTextoContrasteHex,
  obtenerTextoContrasteRgb
} from '../src/utils/marcaDiseno.js';

import {
  ESTADOS_FISCALES,
  calcularTableroDia
} from '../src/utils/cuadernoVentas.js';

import {
  MENSAJE_EXITO_ANULACION_AUTO,
  MENSAJE_EXITO_ANULACION_MANUAL,
  MENSAJE_EXPLICACION_ANULAR_FACTURA,
  MOTIVOS_ANULACION_RAPIDOS,
  calcularFacturacionNetaVentas,
  clasificarErrorEmisionArca,
  construirPayloadNotaCredito,
  crearControlEnvioUnico,
  extraerFacturaAsociadaDeVenta,
  generarRequestIdNotaCredito,
  normalizarNumeroComprobante,
  obtenerEstadoAnulacionFactura
} from '../src/utils/flujoComercial.js';

import {
  findMinPlanForFeature,
  isFeatureEnabled,
  resolvePlanConfig,
  resolvePlanesComparativa
} from '../src/utils/planFeatures.js';

import { calcularResumenFinancieroInicio } from '../src/utils/resumenFinancieroInicio.js';
import { calcularReglasCruzadasMixtas } from '../src/utils/unidadesExplotacion.js';
import { generarComprobantePDF } from '../src/utils/pdfComprobante.js';

// ============================================================================
// BLOQUE 1: DISEÑO PERSONALIZABLE DE PDF Y BLINDAJE LEGAL ARCA
// ============================================================================

test('marcaDiseno expone las 3 plantillas limpias, 8 colores legibles y compatibilidad legacy', () => {
  assert.deepEqual(
    ESTILOS_PLANTILLA.map((e) => e.id),
    ['clasico', 'moderno', 'minimalista']
  );
  assert.equal(COLORES_MARCA_CLIENTE.length, 8);
  assert.equal(normalizarEstiloPlantilla('ondas'), 'moderno');
  assert.equal(normalizarEstiloPlantilla('dinamico'), 'moderno');
  assert.equal(normalizarEstiloPlantilla('minimalista'), 'minimalista');
  assert.equal(normalizarEstiloPlantilla('desconocido'), 'clasico');
  assert.ok('whatsapp' in DISENO_DEFAULT);
  assert.ok('instagramWeb' in DISENO_DEFAULT);
  assert.ok('pieComercial' in DISENO_DEFAULT);
});

test('cálculo de contraste WCAG garantiza texto legible sobre colores claros y oscuros', () => {
  // Color oscuro -> texto blanco
  assert.equal(obtenerTextoContrasteHex('#0F4C5C'), '#FFFFFF');
  assert.deepEqual(obtenerTextoContrasteRgb(hexARgb('#111827')), [255, 255, 255]);
  // Color muy claro (amarillo/blanco) -> texto oscuro
  assert.equal(obtenerTextoContrasteHex('#FBF8CC'), '#111827');
  assert.deepEqual(obtenerTextoContrasteRgb(hexARgb('#FFFF00')), [17, 24, 39]);
  assert.ok(calcularLuminanciaRelativa([255, 255, 255]) > 0.99);
});

test('leerDisenoEfectivoCliente vuelve a Clásico estándar cuando el plan no habilita diseño', () => {
  const cliente = { CUIT: '20302211672', Cliente: 'Juan Test', Localidad: 'Salta' };
  const ef = leerDisenoEfectivoCliente(cliente.CUIT, cliente, false);
  assert.equal(ef.estilo, 'clasico');
  assert.equal(ef.logoDataUrl, '');
  assert.equal(ef.colorPrincipal, '#0F4C5C');
  assert.equal(ef.whatsapp, '');
  assert.equal(ef.pieComercial, '');
});

test('pdfComprobante genera Factura C (COD. 011), NC C (COD. 013 + Anula Factura C) y Presupuesto sin C/CAE/QR', async () => {
  const cliente = {
    CUIT: '20302211672',
    Cliente: 'Estudio Demo',
    Localidad: 'Salta',
    Punto_Venta: 3
  };
  const receptor = {
    nombre: 'Cliente Demo S.A.',
    documento: '30703088534',
    domicilio: 'Av. Belgrano 100, Salta',
    condicionIva: 'IVA Responsable Inscripto'
  };
  const items = [{ descripcion: 'Honorarios profesionales', cantidad: 1, precioUnitario: 100000 }];

  for (const estilo of ['clasico', 'moderno', 'minimalista']) {
    // 1. Factura C
    const facPdf = await generarComprobantePDF({
      tipo: 'FACTURA',
      cliente,
      receptor,
      items,
      arcaData: {
        tipoComprobante: 'Factura C',
        cbteTipo: 11,
        numeroComprobante: '00003-00000010',
        puntoVenta: 3,
        fecha: '2026-12-20',
        cae: '76123456789012',
        vtoCae: '2026-12-30'
      },
      diseno: {
        estilo,
        colorPrincipal: '#FBF8CC', // color claro para ejercitar contraste automático
        whatsapp: '387 555-1234',
        pieComercial: '¡Gracias por elegirnos!'
      }
    });
    assert.ok(facPdf.blob);
    assert.match(facPdf.filename, /Factura_C_00003-00000010/);
    const facText = JSON.stringify(facPdf.doc.internal.pages);
    assert.ok(facText.includes('ORIGINAL'), `Factura C ${estilo} debe incluir ORIGINAL`);
    assert.ok(facText.includes('COD. 011'), `Factura C ${estilo} debe incluir COD. 011`);
    assert.ok(facText.includes('76123456789012'), `Factura C ${estilo} debe incluir CAE`);
    assert.ok(facText.includes('Responsable Monotributo'), `Factura C ${estilo} debe incluir Monotributo`);

    // 2. Nota de Crédito C
    const ncPdf = await generarComprobantePDF({
      tipo: 'FACTURA',
      cliente,
      receptor,
      items,
      arcaData: {
        tipoComprobante: 'Nota de Crédito C',
        cbteTipo: 13,
        letra: 'C',
        codigoTipo: '013',
        tituloComprobante: 'NOTA DE CRÉDITO',
        numeroComprobante: '00003-00000002',
        facturaAsociada: '00003-00000010',
        puntoVenta: 3,
        fecha: '2026-12-21',
        cae: '76987654321098',
        vtoCae: '2026-12-31'
      },
      diseno: { estilo, colorPrincipal: '#0F4C5C' }
    });
    assert.match(ncPdf.filename, /Nota_de_Credito_C_00003-00000002/);
    const ncText = JSON.stringify(ncPdf.doc.internal.pages);
    assert.ok(ncText.includes('ORIGINAL'), `NC C ${estilo} debe incluir ORIGINAL`);
    assert.ok(ncText.includes('COD. 013'), `NC C ${estilo} debe incluir COD. 013`);
    assert.ok(
      ncText.includes('Anula Factura C 00003-00000010'),
      `NC C ${estilo} debe indicar explícitamente Anula Factura C 00003-00000010`
    );

    // 3. Presupuesto (sin C, sin COD. 011, sin CAE)
    const presPdf = await generarComprobantePDF({
      tipo: 'PRESUPUESTO',
      cliente,
      receptor,
      items,
      arcaData: {
        numeroComprobante: 'P-0001-00000005',
        fecha: '2026-12-20'
      },
      diseno: {
        estilo,
        colorPrincipal: '#065F46',
        pieComercial: 'Consultas por WhatsApp'
      }
    });
    assert.match(presPdf.filename, /Presupuesto_P-0001-00000005/);
    const presText = JSON.stringify(presPdf.doc.internal.pages);
    assert.ok(presText.includes('PRESUPUESTO'));
    assert.ok(presText.includes('Documento no válido como factura'));
    assert.ok(!presText.includes('COD. 011'), `Presupuesto ${estilo} NO debe tener COD. 011`);
    assert.ok(!presText.includes('CAE N'), `Presupuesto ${estilo} NO debe tener CAE`);
    assert.ok(!presText.includes('QR RG 4892'), `Presupuesto ${estilo} NO debe tener QR fiscal`);
  }
});

// ============================================================================
// BLOQUE 2: NOTA DE CRÉDITO C (AUTOMÁTICO Y MANUAL) + ANTI-DOBLE-ANULACIÓN
// ============================================================================

test('construirPayloadNotaCredito arma CbtesAsoc, cbteTipo 13, fechas de servicio y requestId -EST', () => {
  const factura = {
    tipoComprobante: 'Factura C',
    cbteTipo: 11,
    numeroComprobante: '00003-00000042',
    puntoVenta: 3,
    fecha: '2026-11-15',
    concepto: 'Servicios',
    conceptoCodigo: 2,
    fechaDesde: '2026-11-01',
    fechaHasta: '2026-11-30',
    receptorNombre: 'MercadoLibre S.R.L.',
    receptorDocumento: '30703088534',
    docTipo: 80,
    docNro: 30703088534,
    condicionIvaReceptorId: 1,
    condicionIvaDescripcion: 'IVA Responsable Inscripto',
    importe: 150000
  };
  const cliente = { CUIT: '20302211672' };

  const pAuto = construirPayloadNotaCredito(factura, {
    motivo: 'Error de importe',
    cliente,
    esModoAutomatico: true,
    verificacionBiometrica: true,
    biometricCredentialId: 'cred-123'
  });
  assert.equal(pAuto.cbteTipo, 13);
  assert.equal(pAuto.tipoComprobante, 'Nota de Crédito C');
  assert.equal(pAuto.facturaAsociada, '00003-00000042');
  assert.equal(pAuto.importe, 150000);
  assert.deepEqual(pAuto.cbtesAsoc, [
    { Tipo: 11, PtoVta: 3, Nro: 42, Cuit: '20302211672', CbteFch: '20261115' }
  ]);
  assert.equal(pAuto.FchServDesde, '20261101');
  assert.equal(pAuto.FchServHasta, '20261130');
  assert.equal(pAuto.arcaDirectMode, true);
  assert.equal(pAuto.verificacionBiometrica, true);

  const reqManual = generarRequestIdNotaCredito(factura, { forzarColaManual: true });
  assert.ok(reqManual.endsWith('-EST'));
  const pPlanB = construirPayloadNotaCredito(factura, {
    motivo: 'Error de importe',
    cliente,
    esModoAutomatico: false,
    requestId: reqManual,
    forzarColaManual: true
  });
  assert.equal(pPlanB.arcaDirectMode, false);
  assert.equal(pPlanB.forzarColaManual, true);
  assert.equal(pPlanB.estadoFiscal, 'FACTURA_PEDIDA');
});

test('obtenerEstadoAnulacionFactura bloquea doble anulación y permite solo Facturas C activas', () => {
  const facActiva = {
    tipoComprobante: 'Factura C',
    cbteTipo: 11,
    numeroComprobante: '00003-00000010',
    cae: '76000000000010',
    estado: 'Emitida',
    importe: 50000
  };
  const ncEmitida = {
    tipoComprobante: 'Nota de Crédito C',
    cbteTipo: 13,
    numeroComprobante: '00003-00000001',
    facturaAsociada: '00003-00000010',
    cae: '76000000000099',
    estado: 'NC EMITIDA ✅',
    importe: 50000
  };
  assert.equal(obtenerEstadoAnulacionFactura(facActiva, [facActiva], {}).puedeAnular, true);
  assert.equal(obtenerEstadoAnulacionFactura(ncEmitida, [facActiva, ncEmitida], {}).puedeAnular, false);

  const conNc = obtenerEstadoAnulacionFactura(facActiva, [facActiva, ncEmitida], {});
  assert.equal(conNc.anulada, true);
  assert.equal(conNc.puedeAnular, false);
  assert.equal(conNc.ncNumero, '00003-00000001');

  const pedidaLocal = obtenerEstadoAnulacionFactura(
    facActiva,
    [facActiva],
    { '00003-00000010': { estado: 'PEDIDA', numeroFactura: '00003-00000010' } }
  );
  assert.equal(pedidaLocal.anulacionPedida, true);
  assert.equal(pedidaLocal.puedeAnular, false);
});

test('anti-doble-clic síncrono y clasificación timeout vs Plan B en NC C', () => {
  const lock = crearControlEnvioUnico();
  assert.equal(lock.iniciar({ requestId: 'NC-1' }).permitido, true);
  assert.equal(lock.iniciar({ requestId: 'NC-2' }).permitido, false);
  lock.finalizar();
  assert.equal(lock.iniciar({ requestId: 'NC-3' }).permitido, true);

  const timeoutErr = clasificarErrorEmisionArca(
    { name: 'AbortError', message: 'timeout' },
    { esModoAutomatico: true }
  );
  assert.equal(timeoutErr.tipo, 'INCERTIDUMBRE_RED');
  assert.equal(timeoutErr.permitirReintentoDirecto, false);
  assert.equal(timeoutErr.permitirDerivarEstudio, false);

  const rechazoErr = clasificarErrorEmisionArca(
    { status: 400, fromServerOkFalse: true, message: 'ARCA rechazó el comprobante' },
    { esModoAutomatico: true }
  );
  assert.equal(rechazoErr.tipo, 'ERROR_CONFIRMADO_SIN_EMISION');
  assert.equal(rechazoErr.permitirReintentoDirecto, true);
  assert.equal(rechazoErr.permitirDerivarEstudio, true);
});

// ============================================================================
// BLOQUE 3: NETEO EXACTO EN MIS TOPES (CERO DOBLE RESTA) Y CUPO MENSUAL
// ============================================================================

test('calcularFacturacionNetaVentas y resumenFinancieroInicio netean a $0 sin doble resta', () => {
  const periodo = '2026-12';
  // Caso A: Factura C sigue Emitida + NC C emitida -> neto = $0
  const casoA = [
    {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      numeroComprobante: '00003-00000005',
      fecha: '2026-12-10',
      periodo,
      cae: '7601',
      estado: 'Emitida',
      condicionVenta: 'Transferencia',
      importe: 100000
    },
    {
      tipoComprobante: 'Nota de Crédito C',
      cbteTipo: 13,
      numeroComprobante: '00003-00000001',
      facturaAsociada: '00003-00000005',
      fecha: '2026-12-11',
      periodo,
      cae: '7602',
      estado: 'NC EMITIDA ✅',
      condicionVenta: 'Transferencia',
      importe: 100000
    }
  ];
  assert.equal(calcularFacturacionNetaVentas(casoA).neto, 0);
  const resA = calcularResumenFinancieroInicio({ ventas: casoA, periodo });
  assert.equal(resA.totalCobradoMes, 0);

  // Caso B: Factura C ya marcada Anulada + NC C emitida -> neto = $0 (NO resta doble)
  const casoB = [
    { ...casoA[0], estado: 'Anulada ❌' },
    casoA[1]
  ];
  const calcB = calcularFacturacionNetaVentas(casoB);
  assert.equal(calcB.brutoFacturas, 0);
  assert.equal(calcB.descuentoNotasCredito, 0);
  assert.equal(calcB.neto, 0);

  // Caso B con otra factura válida de $80.000 -> neto DEBE ser $80.000 (nunca -$20.000)
  const casoBConOtra = [
    ...casoB,
    {
      tipoComprobante: 'Factura C',
      cbteTipo: 11,
      numeroComprobante: '00003-00000006',
      fecha: '2026-12-12',
      periodo,
      cae: '7603',
      estado: 'Emitida',
      condicionVenta: 'Transferencia',
      importe: 80000
    }
  ];
  assert.equal(calcularFacturacionNetaVentas(casoBConOtra).neto, 80000);
  const resB = calcularResumenFinancieroInicio({ ventas: casoBConOtra, periodo });
  assert.equal(resB.totalCobradoMes, 80000);
});

test('calcularTableroDia excluye movimientos ANULADA_NC de vendidoHoy y facturadoHoy', () => {
  const movs = [
    {
      id: 'm1',
      fecha: '2026-12-20',
      importe: 50000,
      medioCobro: 'Efectivo',
      estadoFiscal: ESTADOS_FISCALES.ANULADA_NC
    },
    {
      id: 'm2',
      fecha: '2026-12-20',
      importe: 30000,
      medioCobro: 'Transferencia / QR',
      estadoFiscal: ESTADOS_FISCALES.FACTURADO_ARCA
    }
  ];
  const tab = calcularTableroDia(movs, '2026-12-20');
  assert.equal(tab.vendidoHoy, 30000);
  assert.equal(tab.facturadoHoy, 30000);
});

test('Bot 1 y FacturarTab excluyen Notas de Crédito C del tope mensual Max_Facturas_Mes', () => {
  const codigoBot1 = fs.readFileSync(
    'E:\\CentroControlGR\\gas-bot-comprobantes\\Código.js',
    'utf8'
  );
  assert.ok(
    codigoBot1.includes("!(esNotaCredito && bloqueoPlanFact.errorCode === 'LIMITE_PLAN_ALCANZADO')"),
    'Bot 1 debe permitir emitir NC C aun con Max_Facturas_Mes alcanzado'
  );

  const perfilBot1 = fs.readFileSync(
    'E:\\CentroControlGR\\gas-bot-comprobantes\\PortalPWA.perfil-fiscal.js',
    'utf8'
  );
  assert.ok(
    perfilBot1.includes("tipoPedNorm.indexOf('credito') !== -1"),
    'Bot 1 no debe contabilizar Notas de Crédito C dentro de facturasMes'
  );

  const facturarSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/FacturarTab.jsx'),
    'utf8'
  );
  assert.ok(
    facturarSrc.includes('cbteInfo.cbteTipo !== 13 && limiteFacturasAlcanzado'),
    'FacturarTab no debe bloquear NC C por límite mensual'
  );
});

// ============================================================================
// BLOQUE 4: ACTIVACIONES Y PLANES, ERRORBOUNDARY E ÍCONOS LUCIDE-REACT
// ============================================================================

test('planFeatures soporta Habilita_Diseno_Factura con fallback retrocompatible', () => {
  // Sin la columna aún en Config_Planes_Monotributo -> cae a habilitaPresupuestosPdf
  const sinCol = resolvePlanConfig({
    codigoPlan: 'ELITE',
    habilitaPresupuestosPdf: true
  });
  assert.equal(sinCol.habilitaDisenoFactura, true);

  const basicoSinCol = resolvePlanConfig({
    codigoPlan: 'BASICO',
    habilitaPresupuestosPdf: false
  });
  assert.equal(basicoSinCol.habilitaDisenoFactura, false);

  // Con columna explícita Habilita_Diseno_Factura = 'SI' en PLUS
  const plusConCol = resolvePlanConfig({
    codigoPlan: 'PLUS',
    Habilita_Diseno_Factura: 'SI',
    habilitaPresupuestosPdf: false
  });
  assert.equal(plusConCol.habilitaDisenoFactura, true);
  assert.equal(isFeatureEnabled(plusConCol, 'habilitaDisenoFactura'), true);

  const planes = resolvePlanesComparativa({
    planesComparativa: [
      { codigoPlan: 'BASICO', nombreVisible: 'Plan Inicial', ordenVisual: 1, Habilita_Diseno_Factura: 'NO' },
      { codigoPlan: 'PLUS', nombreVisible: 'Plan Comercio', ordenVisual: 2, Habilita_Diseno_Factura: 'SI' },
      { codigoPlan: 'ELITE', nombreVisible: 'Plan Pro', ordenVisual: 3, Habilita_Diseno_Factura: 'SI' }
    ]
  });
  const minPlan = findMinPlanForFeature(planes, 'habilitaDisenoFactura');
  assert.equal(minPlan.codigo, 'PLUS');
  assert.equal(minPlan.label, 'Disponible desde Plan Comercio');
});

test('todos los componentes modificados importan íconos válidos de lucide-react y usan ErrorBoundary', () => {
  const lucide = require('lucide-react');
  const archivos = [
    'src/components/MarcaDisenoModal.jsx',
    'src/components/AnularFacturaModal.jsx',
    'src/components/VentasTab.jsx',
    'src/components/FacturarTab.jsx',
    'src/components/PresupuestosPanel.jsx',
    'src/components/HistorialTab.jsx',
    'src/components/CajaRapidaPanel.jsx'
  ];

  for (const rel of archivos) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const match = src.match(/import\s*\{([^}]*)\}\s*from\s*'lucide-react'/);
    if (!match) continue;
    const iconos = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const ic of iconos) {
      assert.ok(ic in lucide, `Ícono "${ic}" en ${rel} no existe en lucide-react`);
    }
  }

  // HistorialTab NO debe importar RefreshCw
  const histSrc = fs.readFileSync(path.join(ROOT, 'src/components/HistorialTab.jsx'), 'utf8');
  assert.ok(!/\bRefreshCw\b/.test(histSrc), 'HistorialTab no debe importar RefreshCw');

  // Modales con ErrorBoundary en VentasTab + Escape + lg:max-w-2xl + sm:rounded-2xl
  const ventasSrc = fs.readFileSync(path.join(ROOT, 'src/components/VentasTab.jsx'), 'utf8');
  assert.ok(ventasSrc.includes('MarcaDisenoModal'));
  assert.ok(ventasSrc.includes('AnularFacturaModal'));
  assert.ok(ventasSrc.includes('nombreModulo="Personalizar diseño"'));
  assert.ok(ventasSrc.includes('nombreModulo="Anular factura"'));

  for (const modalRel of ['src/components/MarcaDisenoModal.jsx', 'src/components/AnularFacturaModal.jsx']) {
    const mSrc = fs.readFileSync(path.join(ROOT, modalRel), 'utf8');
    assert.ok(mSrc.includes("e.key === 'Escape'"), `${modalRel} debe soportar Escape`);
    assert.ok(mSrc.includes('lg:max-w-2xl'), `${modalRel} debe soportar lg:max-w-2xl`);
    assert.ok(mSrc.includes('sm:rounded-2xl'), `${modalRel} debe usar sm:rounded-2xl`);
  }

  // Textos cotidianos clave presentes
  assert.ok(MENSAJE_EXPLICACION_ANULAR_FACTURA.includes('$ 0'));
  assert.equal(MENSAJE_EXITO_ANULACION_AUTO, '¡Listo! Factura anulada');
  assert.ok(MENSAJE_EXITO_ANULACION_MANUAL.includes('Estudio'));
  assert.equal(MOTIVOS_ANULACION_RAPIDOS.length, 4);
  assert.equal(normalizarNumeroComprobante('3-12').formateado, '00003-00000012');
  assert.equal(
    extraerFacturaAsociadaDeVenta({ descripcion: 'Anula Factura C 00003-00000012' }),
    '00003-00000012'
  );
});

test('Chequeo pre-deploy 1: Bot 1 etiqueta NOTA DE CRÉDITO C / ANULACIÓN en Sheets y Telegram (manual y Plan B)', () => {
  const codigoBot1 = fs.readFileSync(
    'E:\\CentroControlGR\\gas-bot-comprobantes\\Código.js',
    'utf8'
  );
  assert.ok(
    codigoBot1.includes("NOTA DE CRÉDITO C / ANULACIÓN"),
    'Código.js debe etiquetar claramente NOTA DE CRÉDITO C / ANULACIÓN en Sheets y Telegram'
  );
  assert.ok(
    codigoBot1.includes("forzarColaManualPwa ? ' — Derivado desde App' : ' — Cola Estudio'"),
    'Código.js debe distinguir NC C derivada por Plan B de una Factura C normal en Telegram'
  );
  assert.ok(
    codigoBot1.includes("obsPrev.indexOf('Falló auto-emisión') === -1"),
    'Deduplicación debe ignorar intentos automáticos fallidos sin CAE para no frenar el Plan B (-EST)'
  );

  const portalPwaSrc = fs.readFileSync(
    'E:\\CentroControlGR\\gas-bot-comprobantes\\PortalPWA.js',
    'utf8'
  );
  assert.ok(
    portalPwaSrc.includes("estadoApp = 'Anulada'"),
    'PortalPWA.js debe devolver estado Anulada (y no Observado / Ilegible) para filas ANULADA ❌'
  );
  assert.ok(
    portalPwaSrc.includes("estadoApp = 'NC EMITIDA ✅'"),
    'PortalPWA.js debe mapear filas NC EMITIDA ✅ correctamente'
  );
  assert.ok(
    portalPwaSrc.includes('cbteTipo: esNcFila ? 13 : 11'),
    'PortalPWA.js debe incluir cbteTipo 13 para Notas de Crédito C'
  );
  assert.ok(
    portalPwaSrc.includes('facturaAsociada: facturaAsociadaFila'),
    'PortalPWA.js debe extraer facturaAsociada en Notas de Crédito C'
  );
});

test('Chequeo pre-deploy 2: calcularReglasCruzadasMixtas (Mis Topes 12m) netea NC C sin sumar positivo ni restar doble', () => {
  const cliente = {
    CUIT: '20302211672',
    Categoria_Actual: 'C',
    Actividad: 'Servicios',
    Total_Ventas_Facturadas: 0
  };
  const fac1 = {
    tipoComprobante: 'Factura C',
    cbteTipo: 11,
    numeroComprobante: '00003-00000010',
    cae: '7601',
    estado: 'Emitida / Con CAE',
    importe: 100000
  };
  const nc1SinTilde = {
    tipoComprobante: 'Nota de Credito C', // sin tilde para validar regex
    cbteTipo: 13,
    numeroComprobante: '00003-00000001',
    facturaAsociada: '00003-00000010',
    cae: '7602',
    estado: 'NC EMITIDA ✅',
    importe: 100000
  };
  const fac2Valida = {
    tipoComprobante: 'Factura C',
    cbteTipo: 11,
    numeroComprobante: '00003-00000011',
    cae: '7603',
    estado: 'Emitida / Con CAE',
    importe: 80000
  };
  const ncPendiente = {
    tipoComprobante: 'Nota de Crédito C',
    cbteTipo: 13,
    numeroComprobante: 'Pendiente de emisión',
    facturaAsociada: '00003-00000011',
    cae: '',
    estado: 'Solicitada',
    importe: 80000
  };

  // Caso A: Factura C Emitida + NC C emitida -> neto $0 (con fac2 = $80.000; ncPendiente no resta)
  const rA = calcularReglasCruzadasMixtas({
    cliente,
    ventas: [fac1, nc1SinTilde, fac2Valida, ncPendiente]
  });
  assert.equal(rA.totalIngresosUnificado, 80000);

  // Caso B: Factura C ya marcada Anulada + NC C emitida -> NO resta doble ($80.000, nunca $0 ni negativo)
  const rB = calcularReglasCruzadasMixtas({
    cliente,
    ventas: [{ ...fac1, estado: 'Anulada' }, nc1SinTilde, fac2Valida]
  });
  assert.equal(rB.totalIngresosUnificado, 80000);

  // Caso C: Solo NC C emitida -> nunca suma en positivo
  const rC = calcularReglasCruzadasMixtas({
    cliente,
    ventas: [nc1SinTilde]
  });
  assert.equal(rC.totalIngresosUnificado, 0);
});
