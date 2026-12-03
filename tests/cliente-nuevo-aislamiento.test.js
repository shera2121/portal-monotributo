import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESCALA_MONOTRIBUTO,
  TOPE_CATEGORIA_K_VIGENTE
} from '../src/data/escalasMonotributo.js';
import {
  calcularEstadoMonotributo,
  esActividadVentaCosasMuebles,
  extraerActividadCliente,
  extraerCategoriaMonotributo,
  formatARS,
  normalizarCliente
} from '../src/utils/fiscalCalculations.js';
import {
  normalizarComprasCliente,
  normalizarRespuestaPortal,
  normalizarVentasCliente
} from '../src/services/api.js';
import {
  leerItemsFacturaLocal,
  leerMetaFacturaLocal,
  leerPresupuestosCliente
} from '../src/utils/marcaDiseno.js';

const CUIT_CLIENTE_NUEVO = '27401112223';
const CUIT_OTRO_CLIENTE = '20123456786';

test('Cliente nuevo (Categoría A, "Venta de muebles", 0 comprobantes) conserva Cat. A, Bienes 80% y $ 0,00', () => {
  const payloadBackend = {
    ok: true,
    consentimiento: {
      requerido: true,
      aceptado: false,
      estado: 'PENDIENTE',
      versionVigente: '2.1',
      versionAceptada: null,
      fechaAceptacion: null,
      fechaRevocacion: null,
      pdfUrl: null
    },
    cliente: {
      Cliente: 'Carpintería Norte',
      CUIT: CUIT_CLIENTE_NUEVO,
      Chat_ID: '9988',
      Categoria_Actual: 'A',
      Actividad: 'Venta de muebles',
      Total_Ventas_Facturadas: 0,
      Total_Compras_Gastos: 0,
      Estado_Pago: 'PENDIENTE'
    },
    resumen12Meses: {
      ventasAcumuladas: 0,
      comprasGastosAcumulados: 0,
      ultimaActualizacion: '19:45'
    },
    ventas: [],
    comprasGastos: [],
    alertasArca: [],
    solicitudesTramites: []
  };

  const portal = normalizarRespuestaPortal(payloadBackend, CUIT_CLIENTE_NUEVO, '9988');
  assert.ok(portal, 'Debe devolver el objeto normalizado del cliente nuevo');

  // 1. Categoría A exacta (nunca Categoría C)
  const escalaA = ESCALA_MONOTRIBUTO.find((e) => e.cat === 'A');
  assert.equal(portal.cliente.Categoria_Actual, 'A');
  assert.notEqual(portal.cliente.Categoria_Actual, 'C');
  assert.equal(portal.cliente.Tope_Categoria_Actual, escalaA.tope);
  assert.equal(portal.cliente.Importe_Cuota, escalaA.cuotaBienes);

  // 2. Actividad reconocida como Venta de cosas muebles (80% s/ Cat. K)
  assert.equal(portal.cliente.Actividad, 'Venta de muebles');
  assert.equal(portal.cliente.Tipo_Actividad_Monotributo, 'Venta de cosas muebles');
  assert.equal(portal.cliente.esVentaBienes, true);

  const calculos = calcularEstadoMonotributo(portal.cliente, 0, 0);
  const tope80Esperado = Math.round(TOPE_CATEGORIA_K_VIGENTE * 0.8 * 100) / 100;
  assert.equal(calculos.esVentaBienes, true);
  assert.equal(calculos.tipoActividadLabel, 'Venta de cosas muebles');
  assert.equal(calculos.porcLimiteTexto, '80%');
  assert.equal(calculos.limiteComprasArt20CatK, tope80Esperado);

  // 3. Cero comprobantes y $ 0,00 facturado (sin mock ni residuales)
  assert.deepEqual(portal.ventas, []);
  assert.deepEqual(portal.comprasGastos, []);
  assert.equal(portal.cliente.Total_Ventas_Facturadas, 0);
  assert.equal(portal.cliente.Total_Compras_Gastos, 0);
  assert.equal(calculos.ventasTotales, 0);
  assert.equal(calculos.comprasTotales, 0);
  assert.equal(calculos.porcentaje, 0);
  assert.equal(calculos.porcentajeComprasArt20, 0);
  assert.equal(formatARS(calculos.ventasTotales), '$ 0,00');
});

test('esActividadVentaCosasMuebles reconoce muebles, cosas muebles, bienes y comercio (case-insensitive y sin acentos)', () => {
  const casosBienes = [
    'Venta de muebles',
    'VENTA DE MUEBLES',
    'Venta de cosas muebles',
    'venta de cosas muebles',
    'Cosas Muebles',
    'Bienes',
    'BIENES',
    'Venta de bienes',
    'Comercio',
    'COMERCIO MINORISTA',
    'Actividad comercial',
    'Mercaderías',
    'Mercaderias',
    'Productos'
  ];

  for (const act of casosBienes) {
    assert.equal(
      esActividadVentaCosasMuebles(act),
      true,
      `Se esperaba que "${act}" sea reconocida como Venta de Cosas Muebles`
    );
  }

  const casosServicios = [
    'Servicios',
    'SERVICIOS',
    'Servicios profesionales',
    'Locación de servicios',
    'Locacion de servicios',
    'Prestación de servicios',
    'Venta de servicios',
    ''
  ];

  for (const act of casosServicios) {
    assert.equal(
      esActividadVentaCosasMuebles(act),
      false,
      `Se esperaba que "${act}" sea tratada como Servicios`
    );
  }
});

test('normalizarCliente soporta alias de categoría/actividad y aplica cuotaBienes vs cuotaServicios', () => {
  const escalaC = ESCALA_MONOTRIBUTO.find((e) => e.cat === 'C');

  const cliComercioCatA = normalizarCliente({
    nombre: 'Tienda Salta',
    cuit: CUIT_CLIENTE_NUEVO,
    categoriaActual: 'Categoría a',
    tipoActividad: 'Comercio'
  });
  assert.equal(cliComercioCatA.Categoria_Actual, 'A');
  assert.equal(cliComercioCatA.Actividad, 'Comercio');
  assert.equal(cliComercioCatA.esVentaBienes, true);
  assert.equal(cliComercioCatA.Tipo_Actividad_Monotributo, 'Venta de cosas muebles');

  const cliBienesCatC = normalizarCliente({
    Cliente: 'Mueblería Sur',
    CUIT: CUIT_CLIENTE_NUEVO,
    'Categoría Actual': 'Cat. C',
    'Actividad (Servicios / Cosas Muebles)': 'Bienes'
  });
  assert.equal(cliBienesCatC.Categoria_Actual, 'C');
  assert.equal(cliBienesCatC.esVentaBienes, true);
  assert.equal(cliBienesCatC.Importe_Cuota, escalaC.cuotaBienes);

  const cliServiciosCatC = normalizarCliente({
    Cliente: 'Consultora Norte',
    CUIT: CUIT_CLIENTE_NUEVO,
    categoria: 'C',
    actividad: 'Servicios profesionales'
  });
  assert.equal(cliServiciosCatC.Categoria_Actual, 'C');
  assert.equal(cliServiciosCatC.esVentaBienes, false);
  assert.equal(cliServiciosCatC.Importe_Cuota, escalaC.cuotaServicios);

  assert.equal(extraerCategoriaMonotributo({}), '');
  assert.equal(extraerActividadCliente({}), '');
});

test('Aislamiento entre CUITs: descarta facturas/compras de otro cliente y rechaza respuestas con CUIT distinto', () => {
  // 1. Respuesta con CUIT de otro cliente debe ser rechazada por completo (null)
  const respuestaOtroCuit = normalizarRespuestaPortal(
    {
      ok: true,
      cliente: {
        Cliente: 'María Garcia',
        CUIT: CUIT_OTRO_CLIENTE,
        Categoria_Actual: 'C',
        Actividad: 'Servicios'
      },
      ventas: [{ id: 'V-29', importe: 45000, descripcion: 'Ventas de tejido hombre' }]
    },
    CUIT_CLIENTE_NUEVO,
    '9988'
  );
  assert.equal(respuestaOtroCuit, null);

  // 2. Si el backend filtrara mal `ventas` e incluyera comprobantes de otro CUIT o filas vacías, se purgan a [] y $0
  const respuestaConComprobanteAjeno = normalizarRespuestaPortal(
    {
      ok: true,
      cliente: {
        Cliente: 'Carpintería Norte',
        CUIT: CUIT_CLIENTE_NUEVO,
        Categoria_Actual: 'A',
        Actividad: 'Venta de muebles',
        Total_Ventas_Facturadas: 45000
      },
      resumen12Meses: {
        ventasAcumuladas: 45000,
        comprasGastosAcumulados: 0
      },
      ventas: [
        {
          id: 'V-29',
          cuit: CUIT_OTRO_CLIENTE,
          Cliente: 'María Garcia',
          tipoComprobante: 'Factura C',
          importe: 45000,
          descripcion: 'Ventas de tejido hombre'
        },
        {
          id: 'FILA-VACIA',
          importe: 0,
          numeroComprobante: '',
          descripcion: ''
        }
      ],
      comprasGastos: [
        {
          id: 'C-99',
          cuitCliente: CUIT_OTRO_CLIENTE,
          proveedor: 'Proveedor Ajeno',
          importe: 18000
        }
      ]
    },
    CUIT_CLIENTE_NUEVO,
    '9988'
  );

  assert.ok(respuestaConComprobanteAjeno);
  assert.equal(respuestaConComprobanteAjeno.cliente.Categoria_Actual, 'A');
  assert.equal(respuestaConComprobanteAjeno.ventas.length, 0);
  assert.equal(respuestaConComprobanteAjeno.comprasGastos.length, 0);
  assert.equal(respuestaConComprobanteAjeno.cliente.Total_Ventas_Facturadas, 0);
  assert.equal(respuestaConComprobanteAjeno.resumen12Meses.ventasAcumuladas, 0);

  // 3. Compras propias con `cuitEmisor` del proveedor (ej. EDESA) NO deben descartarse
  const comprasPropias = normalizarComprasCliente(
    [
      {
        id: 'C-1',
        cuitCliente: CUIT_CLIENTE_NUEVO,
        cuitEmisor: '30654321987',
        proveedor: 'EDESA S.A.',
        importe: 32000
      }
    ],
    CUIT_CLIENTE_NUEVO,
    'Carpintería Norte'
  );
  assert.equal(comprasPropias.items.length, 1);
  assert.equal(comprasPropias.rechazadosPorCliente, 0);

  // 4. Ventas con `receptorDocumento` (CUIT del comprador) se conservan para el emisor dueño
  const ventasPropias = normalizarVentasCliente(
    [
      {
        id: 'V-1',
        cuit: CUIT_CLIENTE_NUEVO,
        receptorDocumento: '30712345678',
        receptorNombre: 'Mueblería Mayorista SRL',
        numeroComprobante: '00001-00000001',
        importe: 150000
      }
    ],
    CUIT_CLIENTE_NUEVO,
    'Carpintería Norte'
  );
  assert.equal(ventasPropias.items.length, 1);
  assert.equal(ventasPropias.rechazadosPorCliente, 0);

  // 5. Helpers locales de presupuestos/facturas no leen bucket compartido sin CUIT válido
  assert.deepEqual(leerPresupuestosCliente(''), []);
  assert.equal(leerItemsFacturaLocal('', { id: 'V-1' }), null);
  assert.equal(leerMetaFacturaLocal('', { id: 'V-1' }), null);
});
