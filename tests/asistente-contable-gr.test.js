import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  BASE_CONOCIMIENTO_ASISTENTE,
  STORAGE_BURBUJA_ASISTENTE_KEY,
  debeMostrarBurbujaAsistente,
  normalizarConsultaAsistente,
  obtenerSugerenciasContextuales,
  obtenerTextoBurbujaAsistente,
  parsearRespuestaRemotaAsistente,
  resolverConsultaAsistenteConRespaldo,
  responderConsultaAsistente,
  sanitizarRespuestaAsistente,
  sanitizarTextoConocimiento,
  seleccionarFragmentosBaseEscalas
} from '../src/utils/asistenteContableGR.js';
import { construirContextoAsistenteApp } from '../src/utils/contextoAsistenteApp.js';

test('BASE_CONOCIMIENTO_ASISTENTE posee al menos 20 temas curados y normalizador limpia tildes/puntuación', () => {
  assert.ok(BASE_CONOCIMIENTO_ASISTENTE.length >= 20);
  assert.equal(
    normalizarConsultaAsistente('  ¿Cómo subo mi EXTRACTO de Mercado Pago?!  '),
    'como subo mi extracto de mercado pago'
  );
});

test('obtenerSugerenciasContextuales devuelve sugerencias distintas y específicas por pestaña', () => {
  const sInicio = obtenerSugerenciasContextuales('inicio');
  const sVentas = obtenerSugerenciasContextuales('ventas');
  const sGastos = obtenerSugerenciasContextuales('gastos');
  const sMono = obtenerSugerenciasContextuales('monotributo');

  assert.equal(sInicio.length, 4);
  assert.equal(sVentas.length, 4);
  assert.equal(sGastos.length, 4);
  assert.equal(sMono.length, 4);

  assert.notDeepEqual(sInicio, sVentas);
  assert.notDeepEqual(sVentas, sGastos);
  assert.notDeepEqual(sGastos, sMono);

  assert.ok(sInicio.some((s) => /retirar/i.test(s)));
  assert.ok(sVentas.some((s) => /seña/i.test(s)));
  assert.ok(sGastos.some((s) => /extracto/i.test(s)));
  assert.ok(sMono.some((s) => /Topes/i.test(s)));
});

test('Responde con lenguaje claro y tolerancia a tildes para temas clave de la app', () => {
  // 1. Extracto Mercado Pago -> acción directa extracto
  const rExtracto = responderConsultaAsistente('como subo mi extracto de mercadopago sin tildes');
  assert.equal(rExtracto.temaId, 'extracto_banco_mp');
  assert.equal(rExtracto.recomendarWhatsApp, false);
  assert.equal(rExtracto.accion?.tipo, 'extracto');
  assert.match(rExtracto.texto, /NO suma ni duplica gastos/i);

  // 2. Seña en Factura C
  const rSena = responderConsultaAsistente('Que marco si solo me dejaron una sena?');
  assert.equal(rSena.temaId, 'factura_c_senas');
  assert.match(rSena.texto, /monto total/i);
  assert.match(rSena.texto, /Una parte/i);

  // 3. Dictado por voz
  const rVoz = responderConsultaAsistente('como funciona el dictado por voz');
  assert.equal(rVoz.temaId, 'dictado_por_voz');
  assert.match(rVoz.texto, /Listo · Enviar a la IA/i);

  // 4. Préstamo y CFT (no suma a ventas / Monotributo)
  const rPrestamo = responderConsultaAsistente('por que el prestamo no suma a mis ventas y que es el cft');
  assert.equal(rPrestamo.temaId, 'evaluador_prestamos_cft');
  assert.equal(rPrestamo.accion?.tipo, 'prestamos');
  assert.match(rPrestamo.texto, /NUNCA suma a tus ventas ni al tope del Monotributo/i);

  // 5. Consumidor Final RG 5616 (no debe caer en tema sensible de IVA)
  const rCf = responderConsultaAsistente('¿Tengo que pedir el DNI o IVA a cada cliente?');
  assert.equal(rCf.temaId, 'consumidor_final_rg5616');
  assert.equal(rCf.recomendarWhatsApp, false);
  assert.match(rCf.texto, /código 5/i);
  assert.match(rCf.texto, /10\.000\.000/);

  // 6. Gastos fijos mensuales
  const rFijos = responderConsultaAsistente('como cargo gastos fijos de alquiler e internet');
  assert.equal(rFijos.temaId, 'gastos_fijos');
  assert.equal(rFijos.accion?.tipo, 'gastosFijos');
  assert.match(rFijos.texto, /día 1/i);

  // 7. Agrupación de ventas del día en 1 Factura C
  const rAgrupar = responderConsultaAsistente('puedo juntar las ventas del dia en 1 factura');
  assert.equal(rAgrupar.temaId, 'agrupar_ventas_dia');
  assert.match(rAgrupar.texto, /Ventas varias - Caja diaria/i);
});

test('Responde dinámicamente con los números reales de resumenFinanciero al preguntar cuánto puedo retirar', () => {
  const res = responderConsultaAsistente('¿Cuánto puedo retirar hoy?', {
    cliente: { Cliente: 'Panadería Norte', CUIT: '20123456789', Categoria_Actual: 'D' },
    resumenFinanciero: {
      nombreMes: 'Diciembre',
      totalCobradoMes: 1200000,
      limiteLibre: 485000,
      reservaMonotributoYColchon: 240000,
      gastosFijosPendientes: 150000,
      reservaPrestamos: 80000,
      ingresoPrestamosMes: 500000,
      gastosSuperanCobrado: false
    }
  });

  assert.equal(res.temaId, 'tu_plata_disponible');
  assert.equal(res.recomendarWhatsApp, false);
  assert.match(res.texto, /485\.000,00/);
  assert.match(res.texto, /240\.000,00/);
  assert.match(res.texto, /150\.000,00/);
  assert.match(res.texto, /80\.000,00/);
  assert.match(res.texto, /500\.000,00/);
});

test('Activa recomendarWhatsApp: true y link con texto prearmado ante temas fiscales sensibles o desconocidos', () => {
  const consultasSensibles = [
    'me llegó una intimación de ARCA',
    'me quieren excluir del monotributo',
    'cómo paso a responsable inscripto',
    'debo ingresos brutos dgr salta',
    'tengo una multa e inspección'
  ];

  for (const consulta of consultasSensibles) {
    const r = responderConsultaAsistente(consulta, {
      cliente: { Cliente: 'Juan Test', CUIT: '20123456789' }
    });
    assert.equal(r.esTemaSensible, true, `Debe detectar sensible: ${consulta}`);
    assert.equal(r.recomendarWhatsApp, true);
    assert.match(r.texto, /Contador Público/i);
    assert.match(r.urlWhatsapp, /^https:\/\/wa\.me\/5493874071920\?text=/);
    assert.ok(decodeURIComponent(r.urlWhatsapp).includes(consulta));
  }

  // Pregunta desconocida sin coincidencia -> también recomienda WhatsApp
  const rDesconocida = responderConsultaAsistente('xyzqwerty consulta totalmente inexistente');
  assert.equal(rDesconocida.temaId, 'sin_coincidencia');
  assert.equal(rDesconocida.recomendarWhatsApp, true);
  assert.match(rDesconocida.urlWhatsapp, /^https:\/\/wa\.me\/5493874071920\?text=/);
});

test('AsistenteGRWidget.jsx y App.jsx cumplen posicionamiento responsive, ocultarBoton, Escape y acciones', () => {
  const widgetSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'AsistenteGRWidget.jsx'),
    'utf8'
  );
  assert.match(widgetSrc, /Asistente GR/);
  assert.match(widgetSrc, /Guía rápida de la app y Monotributo/);
  assert.match(widgetSrc, /bottom-24 right-4 lg:bottom-6 lg:right-6 z-40/);
  assert.match(widgetSrc, /if \(ocultarBoton\) return null;/);
  assert.match(widgetSrc, /e\.key === 'Escape'/);
  assert.match(widgetSrc, /Consultar esto con GR Estudio por WhatsApp/);
  assert.match(widgetSrc, /¿Duda puntual con tu cuenta\? Hablá con el Contador/);
  assert.match(widgetSrc, /Guía orientativa de la app · Asesoramiento formal a cargo de GR Estudio\./);

  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'App.jsx'),
    'utf8'
  );
  assert.match(appSrc, /<AsistenteGRWidget/);
  assert.match(appSrc, /ocultarBoton=/);
  assert.match(appSrc, /onAbrirExtracto=/);
  assert.match(appSrc, /onAbrirGastosFijos=/);
  assert.match(appSrc, /onAbrirPrestamos=/);
  assert.match(appSrc, /contextoApp=\{contextoAsistenteApp\}/);
});

test('construirContextoAsistenteApp arma snapshot completo con plan, cupos, honorarios, cuota, alertas y tablero sin exponer secretos', () => {
  const cliente = {
    Cliente: 'Panadería Norte SRL',
    CUIT: '20123456789',
    pin: 'SECRETO_PIN_999',
    chatId: 'CHAT_PRIVADO_123',
    Categoria_Actual: 'C',
    Importe_Cuota: 80520.12,
    Estado_Pago: 'PENDIENTE',
    Fecha_Proximo_Vencimiento: '2026-12-20',
    Dia_Vencimiento: 20,
    honorarioMensual: 65000,
    diaVtoHonorario: 10,
    estadoHonorarios: 'PAGADO',
    planInfo: {
      codigo: 'BASICO',
      nombre: 'Plan Básico',
      limites: { maxFacturasMes: 10, maxGastosMes: 15 },
      usoActual: { facturasMes: 0, gastosMes: 11 }
    }
  };

  const contextoApp = construirContextoAsistenteApp({
    cliente,
    planInfo: cliente.planInfo,
    calculos: { ventasTotales: 12000000, topeCat: 24171480.84, porcentaje: 49.6 },
    reglasMixtas: {
      esMixto: false,
      unidadPrincipal: { tipo: 'COMERCIO' },
      categoriaActual: 'C',
      facturacion12mOficial: 12000000,
      topeCat: 24171480.84,
      pctTopeCategoria: 49.6,
      art20: {
        totalGastos: 5000000,
        limiteArt20: 101288671,
        porcentajeConsumido: 4.9,
        porcentajeLimiteTexto: '80%'
      }
    },
    unidades: [{ id: 'U-1', tipo: 'COMERCIO' }],
    resumenFinanciero: {
      nombreMes: 'Diciembre',
      totalCobradoMes: 1500000,
      efectivoEnCaja: 300000,
      bancoBilletera: 1200000,
      teDeben: 80000,
      gastosMes: 200000,
      gastosFijosPendientesCount: 1,
      gastosFijosPendientes: 150000,
      cuotaMensualPrestamosActivos: 70000,
      reservaPrestamos: 70000,
      reservaMonotributoYColchon: 305520.12,
      limiteLibre: 774479.88
    },
    alertasArca: [
      { titulo: 'Cuota mensual Monotributo', fecha: '2026-12-10', origen: 'GR Estudio' },
      { titulo: 'Trámite CONSTANCIA', fecha: '2026-12-08', origen: 'Sistema' }
    ],
    solicitudesDocumentos: [
      { tipo: 'VEP', estado: 'Disponible', fecha: '2026-12-05', urlPdf: 'https://drive.google.com/file' }
    ],
    activeTab: 'inicio',
    subTab: '',
    esSesionDemo: false
  });

  const serialized = JSON.stringify(contextoApp);
  assert.equal(serialized.includes('SECRETO_PIN_999'), false);
  assert.equal(serialized.includes('CHAT_PRIVADO_123'), false);
  assert.equal(serialized.includes('EXCEL_MAESTRO'), false);

  assert.equal(contextoApp.identificacion.categoria, 'Cat. C');
  assert.equal(contextoApp.identificacion.actividadDeclarada, 'Comercio');
  assert.equal(contextoApp.plan.cupoFacturasTexto, '0/10');
  assert.equal(contextoApp.plan.cupoGastosTexto, '11/15');
  assert.equal(contextoApp.plan.gastosRestantes, 4);
  assert.match(contextoApp.honorarios.importeFormateado, /65\.000,00/);
  assert.equal(contextoApp.honorarios.diaVencimiento, 10);
  assert.equal(contextoApp.honorarios.estado, 'Pagado');
  assert.match(contextoApp.cuotaMonotributo.importeFormateado, /80\.520,12/);
  assert.equal(contextoApp.cuotaMonotributo.estado, 'Pendiente / No pagado');
  assert.equal(contextoApp.buzonAlertas.cantidad, 2);
  assert.equal(contextoApp.documentosEstudio.cantidad, 1);

  // Preguntas reales sobre datos visibles responden exacto con derivarEstudio: false
  const rPlan = responderConsultaAsistente('¿cuál es mi plan?', { contextoApp });
  assert.equal(rPlan.derivarEstudio, false);
  assert.match(rPlan.texto, /Plan Esencial/);
  assert.match(rPlan.texto, /0 de 10 facturas/);
  assert.match(rPlan.texto, /11 de 15 gastos/);

  const rGastosRest = responderConsultaAsistente('¿cuántos gastos me quedan este mes?', { contextoApp });
  assert.equal(rGastosRest.derivarEstudio, false);
  assert.match(rGastosRest.texto, /te quedan 4/);

  const rHon = responderConsultaAsistente('¿de cuánto es el honorario del estudio y ya pagué los honorarios?', { contextoApp });
  assert.equal(rHon.derivarEstudio, false);
  assert.match(rHon.texto, /65\.000,00/);
  assert.match(rHon.texto, /Pagado/);
  assert.match(rHon.texto, /día 10/);

  const rAlertas = responderConsultaAsistente('¿qué alertas tengo?', { contextoApp });
  assert.equal(rAlertas.derivarEstudio, false);
  assert.match(rAlertas.texto, /2 alertas/i);
  assert.match(rAlertas.texto, /Cuota mensual Monotributo/);

  const rCuota = responderConsultaAsistente('¿ya pagué la cuota del monotributo?', { contextoApp });
  assert.equal(rCuota.derivarEstudio, false);
  assert.match(rCuota.texto, /80\.520,12/);
  assert.match(rCuota.texto, /Pendiente \/ No pagado/);
});

test('Marca blanca y citación legal oficial: sanitiza autores/handles/URLs/archivos pero preserva RG y Leyes', () => {
  const textoSucio =
    'Autora: Cra. María López @contadora_ejemplo — Ver https://portal-externo.com/monotributo — ' +
    'Consultar en www.errepar.com o escribir a ajeno@estudioexterno.com. © Errepar Suscribirme.\n' +
    'Según la RG 5616/2024 de ARCA, el código 5 aplica a Consumidor Final debajo de $ 10.000.000 (RG 5866/2026). ' +
    'Control de compras: Art. 20 Ley de Monotributo (Ley 24.977 y Ley 27.743). Contacto oficial: gr.servicioscontable@gmail.com.';

  const limpioKb = sanitizarTextoConocimiento(textoSucio);
  assert.equal(/@contadora_ejemplo/.test(limpioKb), false);
  assert.equal(/María López/.test(limpioKb), false);
  assert.equal(/portal-externo/.test(limpioKb), false);
  assert.equal(/errepar/i.test(limpioKb), false);
  assert.equal(/ajeno@estudioexterno/.test(limpioKb), false);
  assert.match(limpioKb, /RG 5616\/2024/);
  assert.match(limpioKb, /RG 5866\/2026/);
  assert.match(limpioKb, /Art\. 20 Ley de Monotributo/);
  assert.match(limpioKb, /Ley 24\.977/);
  assert.match(limpioKb, /Ley 27\.743/);
  assert.match(limpioKb, /gr\.servicioscontable@gmail\.com/);

  const respSucia =
    'Según el PDF de la profesora Cra. Laura Gómez en [Base_Normativa_1] (carpeta de Google Drive @lauragomez https://ejemplo.com), ' +
    'de acuerdo con la RG 5616/2024 y la RG 5866/2026 no hace falta DNI debajo de $ 10.000.000, y rige Art. 20 Ley de Monotributo.';
  const respLimpia = sanitizarRespuestaAsistente(respSucia);

  assert.equal(/\[Base_Normativa_1\]/.test(respLimpia), false);
  assert.equal(/Google Drive/i.test(respLimpia), false);
  assert.equal(/Laura Gómez/.test(respLimpia), false);
  assert.equal(/@lauragomez/.test(respLimpia), false);
  assert.equal(/https:\/\/ejemplo\.com/.test(respLimpia), false);
  assert.match(respLimpia, /RG 5616\/2024/);
  assert.match(respLimpia, /RG 5866\/2026/);
  assert.match(respLimpia, /Art\. 20 Ley de Monotributo/);
});

test('parsearRespuestaRemotaAsistente sanitiza respuesta IA, normaliza acciones y cae limpio ante fallo', () => {
  const okParsed = parsearRespuestaRemotaAsistente(
    {
      ok: true,
      respuesta: 'Según el archivo de Drive @alguien: según la RG 5866/2026 podés facturar a Consumidor Final sin DNI.',
      derivarEstudio: false,
      accion: { label: 'Ir a Factura C', tipo: 'tab', payload: 'ventas:facturar' },
      modeloUsado: 'gemma-4-31b-it'
    },
    { pregunta: '¿Necesito pedir DNI?' }
  );
  assert.ok(okParsed);
  assert.equal(/@alguien/.test(okParsed.texto), false);
  assert.match(okParsed.texto, /RG 5866\/2026/);
  assert.equal(okParsed.derivarEstudio, false);
  assert.deepEqual(okParsed.accion, {
    label: 'Ir a Factura C',
    tipo: 'nav',
    payload: { tab: 'ventas', subTab: 'facturar' }
  });

  // Ante error o timeout remoto devuelve null para activar el respaldo local instantáneo
  assert.equal(parsearRespuestaRemotaAsistente({ ok: false, error: 'Timeout' }), null);
  assert.equal(parsearRespuestaRemotaAsistente(null), null);
});

test('Backend Bot1 AsistenteGR.js valida autenticación/plan sin leer planillas internas ajenas y sanitiza fuentes', () => {
  const botSrc = fs.readFileSync(
    path.resolve(process.cwd(), '..', 'apps-script-prod', 'AsistenteGR.js'),
    'utf8'
  );
  // Sin lecturas de planillas maestras o datos contables ajenos para el prompt IA
  assert.equal(/EXCEL_MAESTRO/.test(botSrc), false);
  assert.equal(/Directorio Clientes/.test(botSrc), false);
  assert.equal(/Control de Vencimientos/.test(botSrc), false);
  assert.equal(/Control de Alertas/.test(botSrc), false);
  assert.equal(/Registro de Comprobantes/.test(botSrc), false);
  // Exige autenticación y validación de plan fail-closed (Lote 2)
  assert.match(botSrc, /pwaAutenticarCliente/);
  assert.match(botSrc, /pwaValidarAccesoYLimiteRecurso_/);
  assert.match(botSrc, /AUTH_REQUIRED/);

  assert.match(botSrc, /CARPETA_KB_MONOTRIBUTO_ID/);
  assert.match(botSrc, /gemma-4-26b-a4b-it/);
  assert.match(botSrc, /asistenteSanitizarTextoConocimiento_/);
  assert.match(botSrc, /asistenteSanitizarRespuesta_/);
  assert.match(botSrc, /kbCargada/);
  assert.match(botSrc, /kbTieneTablaVigente/);
  assert.match(botSrc, /Logger\.log/);
});

test('Modo Real envía TODA pregunta a consultarRemoto sin interceptación local (ej. alquiler y energía eléctrica Cat. C)', async () => {
  const llamadas = [];
  const warns = [];

  const res = await resolverConsultaAsistenteConRespaldo({
    pregunta: 'Pregunto sobre los parámetros cuáles son esos valores de alquiler energía eléctrica, etc?',
    contextoApp: { identificacion: { categoria: 'Cat. C' } },
    esSesionDemo: false,
    timeoutMs: 20000,
    consultarRemoto: async (args) => {
      llamadas.push(args);
      return {
        ok: true,
        origen: 'ia',
        kbCargada: true,
        kbArchivos: 4,
        kbTieneTablaVigente: true,
        modeloUsado: 'gemma-4-26b-a4b-it',
        respuesta:
          'Para Categoría C, el alquiler anual máximo es $ 3.816.944,41 y la energía eléctrica máxima es 6.700 Kw anuales según la escala vigente de ARCA.',
        derivarEstudio: false,
        accion: null
      };
    },
    onFallbackWarn: (m) => warns.push(m)
  });

  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].timeoutMs, 20000);
  assert.equal(warns.length, 0);
  assert.equal(res.origen, 'ia');
  assert.equal(res.kbCargada, true);
  assert.equal(res.kbTieneTablaVigente, true);
  assert.match(res.texto, /3\.816\.944,41/);
  assert.match(res.texto, /6\.700 Kw/);
  // NO devolvió la tarjeta estática de Unidades de explotación
  assert.notEqual(res.temaId, 'unidades_explotacion');
});

test('Fallback al motor local ocurre solo ante fallo/timeout de Bot1 y dispara onFallbackWarn con el motivo', async () => {
  const warnsTimeout = [];
  const resTimeout = await resolverConsultaAsistenteConRespaldo({
    pregunta: '¿Por qué no puedo editar mis unidades?',
    esSesionDemo: false,
    timeoutMs: 20000,
    consultarRemoto: async () => ({
      ok: false,
      timeout: true,
      error: 'AbortError'
    }),
    onFallbackWarn: (m) => warnsTimeout.push(m)
  });

  assert.equal(resTimeout.origen, 'local');
  assert.equal(resTimeout.temaId, 'unidades_explotacion');
  assert.equal(warnsTimeout.length, 1);
  assert.match(warnsTimeout[0], /AbortError/);

  const warnsExcepcion = [];
  const resExcepcion = await resolverConsultaAsistenteConRespaldo({
    pregunta: '¿Cómo cargo gastos fijos?',
    esSesionDemo: false,
    consultarRemoto: async () => {
      throw new Error('Fallo de red simulado');
    },
    onFallbackWarn: (m) => warnsExcepcion.push(m)
  });
  assert.equal(resExcepcion.origen, 'local');
  assert.equal(warnsExcepcion[0], 'Fallo de red simulado');
});

test('seleccionarFragmentosBaseEscalas fija [Base_Escalas_Vigente] completo al inicio sin truncarlo por Docs largos', () => {
  const tablaCompleta = 'A | B | C -> Alquiler $ 3.816.944,41 | Energía 6.700 Kw | Cat K $ 126.610.838,75';
  const docGigante = 'Texto de manual muy extenso '.repeat(900); // > 20.000 chars

  const fragmentos = seleccionarFragmentosBaseEscalas(
    [
      { etiqueta: '[Base_Normativa_1]', texto: docGigante, prioridad: 70 },
      { etiqueta: '[Base_Escalas_Vigente]', texto: tablaCompleta, prioridad: 1000 }
    ],
    'valores de alquiler y energia electrica cat c',
    14000
  );

  assert.ok(fragmentos.startsWith('[Base_Escalas_Vigente]'));
  assert.ok(fragmentos.includes(tablaCompleta));
});

test('Burbuja contextual de ayuda: textos por pestaña, visibilidad y UI móvil sin solapamientos', () => {
  assert.equal(obtenerTextoBurbujaAsistente('inicio'), '¿Tenés dudas?');
  assert.equal(obtenerTextoBurbujaAsistente('ventas'), '¿Dudas para facturar?');
  assert.equal(obtenerTextoBurbujaAsistente('gastos'), '¿Dudas con tus gastos?');
  assert.equal(obtenerTextoBurbujaAsistente('monotributo'), '¿Dudas de tu Monotributo?');

  assert.equal(debeMostrarBurbujaAsistente({ abierto: false, ocultarBoton: false, burbujaCerrada: false }), true);
  assert.equal(debeMostrarBurbujaAsistente({ abierto: true, ocultarBoton: false, burbujaCerrada: false }), false);
  assert.equal(debeMostrarBurbujaAsistente({ abierto: false, ocultarBoton: true, burbujaCerrada: false }), false);
  assert.equal(debeMostrarBurbujaAsistente({ abierto: false, ocultarBoton: false, burbujaCerrada: true }), false);

  const widgetSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src', 'components', 'AsistenteGRWidget.jsx'),
    'utf8'
  );
  assert.match(widgetSrc, /Asistente GR · IA/);
  assert.match(widgetSrc, /Guía rápida/);
  assert.match(widgetSrc, /hidden lg:flex/);
  assert.match(widgetSrc, /STORAGE_BURBUJA_ASISTENTE_KEY/);
  assert.match(widgetSrc, /ASISTENTE_TIMEOUT_MS = 20000/);
  assert.match(widgetSrc, /console\.warn/);
  assert.equal(STORAGE_BURBUJA_ASISTENTE_KEY, 'gr_asistente_burbuja_oculta');
});
