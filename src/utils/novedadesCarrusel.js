/**
 * Lógica pura del carrusel automático INFO ARCA (Novedades_Banners).
 * Permite compartir validación y control de temporizador entre React y pruebas unitarias.
 */

export const CARRUSEL_AUTOPLAY_MS = 5000;

export const BANNER_INFO_ARCA_DEFAULT = {
  id: 'INFO-ARCA-DEFAULT',
  etiqueta: 'INFO ARCA',
  titulo: 'Escalas Monotributo ARCA y control de tope Art. 20',
  descripcion:
    'Consultá los valores vigentes de tu categoría y controlá tus ingresos y gastos acumulados para mantener tu Monotributo al día.',
  textoBoton: 'Ver detalle',
  enlaceUrl: '',
  estilo: 'verde'
};

export function resolverBannersInfoArca(novedades = []) {
  const activos = Array.isArray(novedades)
    ? novedades
        .filter((item) => {
          if (!item || typeof item !== 'object') return false;
          if (item.activo === false || String(item.activo || '').toLowerCase() === 'false') {
            return false;
          }
          if (String(item.estado || '').toLowerCase() === 'inactivo') return false;
          const titulo = String(item.titulo || item.Titulo || item['Título'] || '').trim();
          const desc = String(
            item.descripcion || item.Descripcion || item['Descripción'] || item.texto || ''
          ).trim();
          return Boolean(titulo || desc);
        })
        .map((item, idx) => ({
          ...item,
          id: String(item.id || item.ID || item.Id || `INFO-ARCA-${idx + 1}`),
          etiqueta:
            String(item.etiqueta || item.Etiqueta || item.tag || item.categoria || '').trim() ||
            'INFO ARCA'
        }))
    : [];

  return activos.length > 0 ? activos : [BANNER_INFO_ARCA_DEFAULT];
}

export function calcularSiguienteIndiceCarrusel(indiceActual, delta, total) {
  const n = Number(total) || 0;
  if (n <= 0) return 0;
  const actual = Number(indiceActual) || 0;
  const paso = Number(delta) || 0;
  return (((actual + paso) % n) + n) % n;
}

export function crearControladorAutoplayCarrusel({
  totalSlides = 0,
  intervaloMs = CARRUSEL_AUTOPLAY_MS,
  onAdvance,
  setIntervalFn = setInterval,
  clearIntervalFn = clearInterval
} = {}) {
  let intervalId = null;
  let pausado = false;
  let destruido = false;

  const limpiar = () => {
    if (intervalId !== null) {
      clearIntervalFn(intervalId);
      intervalId = null;
    }
  };

  const iniciar = () => {
    if (destruido || Number(totalSlides) < 2) return false;
    limpiar();
    intervalId = setIntervalFn(() => {
      if (!destruido && !pausado && typeof onAdvance === 'function') {
        onAdvance();
      }
    }, intervaloMs);
    return true;
  };

  const pausar = () => {
    pausado = true;
  };

  const reanudar = () => {
    pausado = false;
  };

  const estaPausado = () => pausado;

  const destruir = () => {
    destruido = true;
    limpiar();
  };

  return {
    iniciar,
    pausar,
    reanudar,
    estaPausado,
    destruir
  };
}
