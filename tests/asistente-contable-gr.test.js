import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  BASE_CONOCIMIENTO_ASISTENTE,
  normalizarConsultaAsistente,
  obtenerSugerenciasContextuales,
  responderConsultaAsistente
} from '../src/utils/asistenteContableGR.js';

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
});
