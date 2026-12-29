import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEMO_ARCA_HIST_KEY,
  DEMO_FORMATO_COMPROBANTE_KEY,
  desactivarSesionDemoSessionStorage
} from '../src/lib/demoMockData.ts';
import {
  FORMATO_COMPROBANTE,
  construirDatosTicketComprobante,
  construirHtmlTicketTermico,
  generarPdfTicketTermico,
  guardarPreferenciaFormatoComprobante,
  leerPreferenciaFormatoComprobante
} from '../src/utils/comprobanteTicket.js';

const leer = (rel) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

function installMemoryStorages() {
  const lsMap = new Map();
  const ssMap = new Map();
  const make = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  });
  const localStorage = make(lsMap);
  const sessionStorage = make(ssMap);
  globalThis.window = { localStorage, sessionStorage };
  globalThis.localStorage = localStorage;
  globalThis.sessionStorage = sessionStorage;
  return { lsMap, ssMap };
}

const CLIENTE_MOCK = {
  CUIT: '20304050607',
  Cliente: 'Kiosco El Norte',
  Localidad: 'Salta',
  Punto_Venta: 3,
  Inicio_Actividades: '01/03/2022'
};

const FACTURA_MOCK = {
  id: 'V-100',
  tipoComprobante: 'Factura C',
  cbteTipo: 11,
  numeroComprobante: '00003-00000142',
  fecha: '2026-12-28',
  concepto: 'Productos',
  conceptoCodigo: 1,
  receptorNombre: 'Consumidor Final',
  importe: 18500,
  cae: '75123456789012',
  vtoCae: '2027-01-07',
  items: [
    { descripcion: 'Gaseosa 2.25L', cantidad: 2, precioUnitario: 3500 },
    { descripcion: 'Yerba Mate 1kg', cantidad: 1, precioUnitario: 11500 }
  ]
};

const NC_MOCK = {
  ...FACTURA_MOCK,
  id: 'NC-100',
  tipoComprobante: 'Nota de Crédito C',
  cbteTipo: 13,
  numeroComprobante: '00003-00000005',
  facturaAsociada: '00003-00000142',
  items: [{ descripcion: 'Anulación venta mostrador', cantidad: 1, precioUnitario: 18500 }]
};

test('genera PDF térmico real 80 mm y 58 mm con dimensiones exactas, alto dinámico y QR ARCA', async () => {
  installMemoryStorages();

  const res80 = await generarPdfTicketTermico({
    item: FACTURA_MOCK,
    cliente: CLIENTE_MOCK,
    formato: FORMATO_COMPROBANTE.TICKET_80,
    mostrarLogoEnTicket: false
  });
  assert.equal(res80.anchoMm, 80);
  assert.ok(res80.altoMm >= 95 && res80.altoMm < 350, `altoMm inesperado: ${res80.altoMm}`);
  assert.equal(res80.filename, 'Ticket-80mm-FC-00003-00000142.pdf');
  assert.ok(res80.blob && res80.blob.size > 1000);
  assert.ok(res80.qrDataUrl.startsWith('data:image/png;base64,'));
  assert.equal(Math.round(res80.doc.internal.pageSize.getWidth()), 80);
  assert.equal(Math.round(res80.doc.internal.pageSize.getHeight()), res80.altoMm);

  const res58 = await generarPdfTicketTermico({
    item: NC_MOCK,
    cliente: CLIENTE_MOCK,
    formato: FORMATO_COMPROBANTE.TICKET_58,
    mostrarLogoEnTicket: false
  });
  assert.equal(res58.anchoMm, 58);
  assert.equal(res58.filename, 'Ticket-58mm-NCC-00003-00000005.pdf');
  assert.equal(res58.datos.metaArca.codigo, '013');
  assert.equal(res58.datos.facturaAsociada, '00003-00000142');
  assert.equal(Math.round(res58.doc.internal.pageSize.getWidth()), 58);
});

test('genera HTML térmico 100% B/N con @page exacto 58mm/80mm y leyenda legal ARCA', () => {
  installMemoryStorages();

  const datos = construirDatosTicketComprobante({
    item: FACTURA_MOCK,
    cliente: CLIENTE_MOCK,
    mostrarLogoEnTicket: false
  });
  const html58 = construirHtmlTicketTermico({
    datos,
    qrDataUrl: 'data:image/png;base64,AAA=',
    anchoMm: 58
  });
  assert.match(html58, /@page\s*\{\s*size:\s*58mm auto;\s*margin:\s*0;\s*\}/);
  assert.match(html58, /#FFFFFF/i);
  assert.match(html58, /#000000/i);
  assert.match(html58, /Comprobante Autorizado/);
  assert.match(html58, /COD\. 011/);
  assert.match(html58, /75123456789012/);

  const html80 = construirHtmlTicketTermico({
    datos,
    qrDataUrl: 'data:image/png;base64,AAA=',
    anchoMm: 80
  });
  assert.match(html80, /@page\s*\{\s*size:\s*80mm auto;\s*margin:\s*0;\s*\}/);
});

test('persiste preferencia de formato por CUIT y aísla/limpia claves del Modo Demo', () => {
  const { lsMap, ssMap } = installMemoryStorages();

  // Cuenta real en localStorage
  guardarPreferenciaFormatoComprobante(
    '20304050607',
    { formato: FORMATO_COMPROBANTE.TICKET_58, mostrarLogoEnTicket: false },
    false
  );
  const realPref = leerPreferenciaFormatoComprobante('20304050607', false);
  assert.equal(realPref.formato, 'TICKET_58');
  assert.equal(realPref.mostrarLogoEnTicket, false);
  assert.equal(ssMap.size, 0);

  // Modo Demo en sessionStorage
  guardarPreferenciaFormatoComprobante(
    '20000000000',
    { formato: FORMATO_COMPROBANTE.TICKET_80, mostrarLogoEnTicket: true },
    true
  );
  ssMap.set(DEMO_ARCA_HIST_KEY, '[]');
  ssMap.set(`${DEMO_ARCA_HIST_KEY}_meta`, '{}');
  assert.equal(ssMap.has(DEMO_FORMATO_COMPROBANTE_KEY), true);

  desactivarSesionDemoSessionStorage();
  assert.equal(ssMap.has(DEMO_ARCA_HIST_KEY), false);
  assert.equal(ssMap.has(`${DEMO_ARCA_HIST_KEY}_meta`), false);
  assert.equal(ssMap.has(DEMO_FORMATO_COMPROBANTE_KEY), false);
  // La preferencia real queda intacta
  assert.equal(lsMap.size, 1);
});

test('contratos UI de selector A4/Ticket 80/58 y acceso rápido en modales y pestañas', () => {
  const preview = leer('src/components/ComprobantePreviewModal.jsx');
  assert.match(preview, /Ticket 80 mm/);
  assert.match(preview, /Ticket 58 mm/);
  assert.match(preview, /Logo en ticket/);
  assert.match(preview, /Descargar PDF/);
  assert.match(preview, /Imprimir/);
  assert.match(preview, /Compartir/);
  assert.doesNotMatch(preview, /descargarBlob\(/);
  assert.doesNotMatch(preview, /generarComprobantePDF\(/);

  const menu = leer('src/components/ComprobanteActionMenu.jsx');
  assert.match(menu, /onTicketTermico/);
  assert.match(menu, /Ticket térmico/);

  const facturar = leer('src/components/FacturarTab.jsx');
  assert.match(facturar, /Imprimir \/ PDF Ticket \(58\/80 mm\)/);
  assert.match(facturar, /onTicketTermico/);

  const historial = leer('src/components/HistorialTab.jsx');
  assert.match(historial, /onTicketTermico/);

  const mpCard = leer('src/components/MercadoPagoCajaCard.jsx');
  assert.match(mpCard, /onTicketTermico/);

  const marca = leer('src/components/MarcaDisenoModal.jsx');
  assert.match(marca, /Formato de comprobante e impresora térmica/);
  assert.match(marca, /Mostrar logo en ticket térmico/);
});
