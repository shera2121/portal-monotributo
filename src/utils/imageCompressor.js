/**
 * Procesa y comprime automáticamente imágenes de comprobantes/facturas en el cliente
 * usando HTML5 Canvas (ancho máximo 1280px manteniendo proporción, JPEG calidad 0.75),
 * manteniendo PDFs y extractos CSV sin modificar.
 */

export const DEFAULT_MAX_WIDTH_PX = 1280;
export const DEFAULT_JPEG_QUALITY = 0.75;

export function formatBytes(bytes = 0) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Redimensiona una imagen (image/*) manteniendo su proporción a un ancho máximo
 * (por defecto 1280px) y la exporta en image/jpeg con calidad 0.75 usando HTML5 Canvas.
 */
export async function comprimirImagenCanvas(
  file,
  { maxWidth = DEFAULT_MAX_WIDTH_PX, quality = DEFAULT_JPEG_QUALITY } = {}
) {
  const originalSize = Number(file?.size) || 0;
  const dataUrlOriginal = await leerComoDataUrl(file);
  const img = await cargarImagen(dataUrlOriginal);

  const origWidth = img.naturalWidth || img.width || 0;
  const origHeight = img.naturalHeight || img.height || 0;
  if (!origWidth || !origHeight) {
    throw new Error('No se pudieron leer las dimensiones de la imagen.');
  }

  let width = origWidth;
  let height = origHeight;
  if (width > maxWidth) {
    height = Math.max(1, Math.round((height * maxWidth) / width));
    width = maxWidth;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
  const compressedBase64 = compressedDataUrl.split(',')[1] || '';
  const compressedSize = Math.round((compressedBase64.length * 3) / 4);

  // Si ya era un JPEG chico que no superaba el ancho máximo y al recomprimir pesó más, conservar el original
  const mantenerOriginal =
    file.type === 'image/jpeg' &&
    origWidth <= maxWidth &&
    originalSize > 0 &&
    compressedSize >= originalSize;

  if (mantenerOriginal) {
    return {
      tipo: 'image/jpeg',
      width: origWidth,
      height: origHeight,
      tamanoFinal: originalSize,
      comprimido: false,
      dataUrl: dataUrlOriginal,
      base64: dataUrlOriginal.split(',')[1] || ''
    };
  }

  return {
    tipo: 'image/jpeg',
    width,
    height,
    tamanoFinal: compressedSize,
    comprimido: originalSize > 0 ? compressedSize < originalSize : true,
    dataUrl: compressedDataUrl,
    base64: compressedBase64
  };
}

export async function prepararArchivoComprobante(
  file,
  {
    maxWidth = DEFAULT_MAX_WIDTH_PX,
    maxDimension = DEFAULT_MAX_WIDTH_PX,
    quality = DEFAULT_JPEG_QUALITY
  } = {}
) {
  if (!file) throw new Error('No se seleccionó ningún archivo.');

  const originalSize = Number(file.size) || 0;
  const nombreLower = String(file.name || '').toLowerCase();
  const esPdf = file.type === 'application/pdf' || nombreLower.endsWith('.pdf');
  const esCsv =
    file.type === 'text/csv' ||
    file.type === 'application/csv' ||
    nombreLower.endsWith('.csv');
  const esImagen =
    String(file.type || '').startsWith('image/') ||
    /\.(jpe?g|png|webp|bmp|gif)$/i.test(nombreLower);

  if (!esImagen && !esPdf && !esCsv) {
    throw new Error('Formato no soportado. Subí una foto (JPG, PNG, WEBP), un PDF o un extracto CSV.');
  }

  // Los PDF y CSV se envían sin modificar
  if (esPdf || esCsv) {
    const dataUrl = await leerComoDataUrl(file);
    return {
      nombre: file.name,
      tipo: esCsv ? 'text/csv' : 'application/pdf',
      tamanoOriginal: originalSize,
      tamanoFinal: originalSize,
      comprimido: false,
      esPdf,
      esCsv,
      previewUrl: esCsv ? '' : dataUrl,
      base64: dataUrl.split(',')[1] || ''
    };
  }

  // Toda imagen (image/*) pasa por compresión HTML5 Canvas (máx. 1280px de ancho, JPEG 0.75)
  const anchoObjetivo = Math.min(Number(maxWidth) || DEFAULT_MAX_WIDTH_PX, Number(maxDimension) || DEFAULT_MAX_WIDTH_PX);
  const resultado = await comprimirImagenCanvas(file, {
    maxWidth: anchoObjetivo,
    quality
  });

  return {
    nombre: file.name,
    tipo: resultado.tipo,
    tamanoOriginal: originalSize,
    tamanoFinal: resultado.tamanoFinal,
    comprimido: resultado.comprimido,
    esPdf: false,
    esCsv: false,
    width: resultado.width,
    height: resultado.height,
    previewUrl: resultado.dataUrl,
    base64: resultado.base64
  };
}

function leerComoDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function cargarImagen(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo procesar la imagen.'));
    img.src = src;
  });
}
