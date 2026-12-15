import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  BANNER_INFO_ARCA_DEFAULT,
  CARRUSEL_AUTOPLAY_MS,
  calcularSiguienteIndiceCarrusel,
  crearControladorAutoplayCarrusel,
  resolverBannersInfoArca
} from '../src/utils/novedadesCarrusel.js';

const ROOT_SRC = path.resolve(process.cwd(), 'src');
const leerArchivo = (...partes) => fs.readFileSync(path.join(ROOT_SRC, ...partes), 'utf8');

test('MiMonotributoTab ya no importa ni renderiza INFO ARCA / NovedadesBanner', () => {
  const miMonoSrc = leerArchivo('components', 'MiMonotributoTab.jsx');
  assert.doesNotMatch(miMonoSrc, /NovedadesBanner/);
  assert.doesNotMatch(miMonoSrc, /INFO ARCA/);
  assert.doesNotMatch(miMonoSrc, /Escalas Monotributo ARCA/);
});

test('InicioTab renderiza el carrusel INFO ARCA debajo de Para revisar hoy y App.jsx le pasa novedades', () => {
  const inicioSrc = leerArchivo('components', 'InicioTab.jsx');
  const appSrc = leerArchivo('App.jsx');

  assert.match(inicioSrc, /import NovedadesBanner from '\.\/NovedadesBanner\.jsx'/);
  assert.match(inicioSrc, /<NovedadesBanner novedades=\{novedades\} \/>/);

  const idxParaRevisar = inicioSrc.indexOf('Para revisar hoy');
  const idxBanner = inicioSrc.indexOf('<NovedadesBanner novedades={novedades} />');
  assert.ok(idxParaRevisar !== -1 && idxBanner > idxParaRevisar);

  assert.match(appSrc, /novedades=\{portalData\?\.novedades \|\| \[\]\}/);
});

test('resolverBannersInfoArca devuelve banner por defecto si no hay novedades y conserva banners activos', () => {
  const fallback = resolverBannersInfoArca([]);
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].id, BANNER_INFO_ARCA_DEFAULT.id);
  assert.equal(fallback[0].etiqueta, 'INFO ARCA');

  const activos = resolverBannersInfoArca([
    { id: '1', titulo: 'Banner 1', descripcion: 'Desc 1', activo: true },
    { id: '2', titulo: 'Banner Inactivo', descripcion: 'No debe verse', activo: false },
    { id: '3', titulo: 'Banner 2', descripcion: 'Desc 2', enlaceUrl: 'https://ejemplo.com/escala.pdf' }
  ]);
  assert.equal(activos.length, 2);
  assert.equal(activos[0].etiqueta, 'INFO ARCA');
  assert.equal(activos[1].id, '3');
});

test('Carrusel INFO ARCA avanza cada 5000 ms con múltiples banners y pausa al interactuar', () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    assert.equal(CARRUSEL_AUTOPLAY_MS, 5000);

    let indice = 0;
    const total = 3;
    const ctrl = crearControladorAutoplayCarrusel({
      totalSlides: total,
      intervaloMs: CARRUSEL_AUTOPLAY_MS,
      onAdvance: () => {
        indice = calcularSiguienteIndiceCarrusel(indice, 1, total);
      }
    });

    assert.equal(ctrl.iniciar(), true);

    // Antes de 5000 ms no avanza
    mock.timers.tick(4999);
    assert.equal(indice, 0);

    // A los 5000 ms avanza al slide 1
    mock.timers.tick(1);
    assert.equal(indice, 1);

    // Otros 5000 ms avanza al slide 2
    mock.timers.tick(5000);
    assert.equal(indice, 2);

    // Pausa al interactuar (onTouchStart / onPointerDown / onMouseEnter): no avanza aunque pasen varios ciclos
    ctrl.pausar();
    assert.equal(ctrl.estaPausado(), true);
    mock.timers.tick(15000);
    assert.equal(indice, 2);

    // Reanuda al finalizar interacción y vuelve a rotar circularmente (2 -> 0)
    ctrl.reanudar();
    mock.timers.tick(5000);
    assert.equal(indice, 0);

    // Limpieza al desmontar
    ctrl.destruir();
    mock.timers.tick(10000);
    assert.equal(indice, 0);
  } finally {
    mock.timers.reset();
  }
});

test('Carrusel no inicia autoplay cuando hay un único banner y NovedadesBanner incluye pausa táctil, swipe y texto sin line-clamp', () => {
  const ctrlUno = crearControladorAutoplayCarrusel({
    totalSlides: 1,
    onAdvance: () => {
      throw new Error('No debe avanzar con 1 solo banner');
    }
  });
  assert.equal(ctrlUno.iniciar(), false);
  ctrlUno.destruir();

  const bannerSrc = leerArchivo('components', 'NovedadesBanner.jsx');
  assert.match(bannerSrc, /onTouchStart=\{handleTouchStart\}/);
  assert.match(bannerSrc, /onPointerDown=\{pausarInteraccion\}/);
  assert.match(bannerSrc, /onMouseEnter=\{pausarInteraccion\}/);
  assert.match(bannerSrc, /role="tab"/);
  assert.match(bannerSrc, /Ver PDF/);
  assert.doesNotMatch(bannerSrc, /line-clamp-2/);
});
