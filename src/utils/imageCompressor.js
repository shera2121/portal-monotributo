/**
 * Procesa y comprime automáticamente imágenes de comprobantes/facturas en el cliente
 * usando HTML5 Canvas en memoria (lado mayor máximo 1024px manteniendo proporción,
 * calidad JPEG 0.70), manteniendo archivos PDF y extractos CSV sin modificar.
 */

export const DEFAULT_MAX_DIMENSION_PX = 1024;
export const DEFAULT_MAX_WIDTH_PX = DEFAULT_MAX_DIMENSION_PX;
export const DEFAULT_JPEG_QUALITY = 0.7;

export function formatBytes(bytes = 0) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Redimensiona una imagen (JPEG/PNG/WebP u otro image/*) usando <canvas> en memoria
 * para que su lado mayor no supere maxDimension (1280px) y calidad JPEG 0.75.
 */
export async function comprimirImagenCanvas(
  file,
  {
    maxDimension = DEFAULT_MAX_DIMENSION_PX,
    maxWidth = DEFAULT_MAX_DIMENSION_PX,
    quality = DEFAULT_JPEG_QUALITY
  } = {}
) {
  const limite = Math.min(
    Number(maxDimension) || DEFAULT_MAX_DIMENSION_PX,
    Number(maxWidth) || DEFAULT_MAX_DIMENSION_PX
  );
  const originalSize = Number(file?.size) || 0;

  let sourceDrawable = null;
  let origWidth = 0;
  let origHeight = 0;
  let dataUrlOriginal = '';
  let bitmapToClose = null;

  // createImageBitmap es más rápido en celulares y respeta orientación EXIF
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      sourceDrawable = bitmap;
      bitmapToClose = bitmap;
      origWidth = bitmap.width || 0;
      origHeight = bitmap.height || 0;
    } catch {
      sourceDrawable = null;
    }
  }

  if (!sourceDrawable) {
    dataUrlOriginal = await leerComoDataUrl(file);
    const img = await cargarImagen(dataUrlOriginal);
    sourceDrawable = img;
    origWidth = img.naturalWidth || img.width || 0;
    origHeight = img.naturalHeight || img.height || 0;
  }

  try {
    if (!origWidth || !origHeight) {
      throw new Error('No se pudieron leer las dimensiones de la imagen.');
    }

    const ladoMayor = Math.max(origWidth, origHeight);
    let width = origWidth;
    let height = origHeight;
    if (ladoMayor > limite) {
      const ratio = limite / ladoMayor;
      width = Math.max(1, Math.round(origWidth * ratio));
      height = Math.max(1, Math.round(origHeight * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo de compresión.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceDrawable, 0, 0, width, height);

    const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
    const compressedBase64 = compressedDataUrl.split(',')[1] || '';
    const compressedSize = Math.round((compressedBase64.length * 3) / 4);

    // Si ya era un JPEG chico que no superaba 1280px en ningún lado y al recomprimir pesó más, conservar original
    const mantenerOriginal =
      file.type === 'image/jpeg' &&
      ladoMayor <= limite &&
      originalSize > 0 &&
      compressedSize >= originalSize;

    if (mantenerOriginal) {
      const finalDataUrl = dataUrlOriginal || (await leerComoDataUrl(file));
      return {
        tipo: 'image/jpeg',
        width: origWidth,
        height: origHeight,
        tamanoFinal: originalSize,
        comprimido: false,
        dataUrl: finalDataUrl,
        base64: finalDataUrl.split(',')[1] || ''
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
  } finally {
    if (bitmapToClose && typeof bitmapToClose.close === 'function') {
      try {
        bitmapToClose.close();
      } catch {
        // Ignorar
      }
    }
  }
}

/**
 * Utilidad rápida para OCR en el cliente:
 * - Trata todo archivo que NO sea PDF (ni extracto CSV) como imagen (incluyendo fotos de
 *   cámara Android que llegan con file.type vacío o application/octet-stream).
 * - Redimensiona en <canvas> en memoria a un máximo de 1024px en su lado mayor
 *   y calidad JPEG 0.70 (~100-140 KB).
 * - Deja archivos PDF (y CSV) intactos sin recomprimir.
 */
export async function comprimirImagenParaOcr(
  file,
  {
    maxDimension = DEFAULT_MAX_DIMENSION_PX,
    quality = DEFAULT_JPEG_QUALITY
  } = {}
) {
  if (!file) throw new Error('No se seleccionó ningún archivo.');

  const originalSize = Number(file.size) || 0;
  const tipoLower = String(file.type || '').toLowerCase();
  const nombreLower = String(file.name || '').toLowerCase();
  const esPdf = tipoLower === 'application/pdf' || nombreLower.endsWith('.pdf');
  const esCsv =
    tipoLower === 'text/csv' ||
    tipoLower === 'application/csv' ||
    nombreLower.endsWith('.csv');

  // Los PDF y CSV se devuelven sin modificar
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
      dataUrl,
      base64: dataUrl.split(',')[1] || ''
    };
  }

  // Todo archivo no-PDF/no-CSV se procesa como imagen (soporta fotos de cámara Android con MIME vacío)
  let resultado;
  try {
    resultado = await comprimirImagenCanvas(file, {
      maxDimension,
      quality
    });
  } catch {
    throw new Error(
      'No se pudo procesar el archivo como imagen. Subí una foto (JPG, PNG, WEBP), un PDF o un extracto CSV.'
    );
  }

  const nombreJpg = /\.jpe?g$/i.test(String(file.name || ''))
    ? file.name
    : `${String(file.name || 'comprobante').replace(/\.[^.]+$/, '')}.jpg`;

  return {
    nombre: resultado.comprimido ? nombreJpg : file.name,
    tipo: resultado.tipo,
    tamanoOriginal: originalSize,
    tamanoFinal: resultado.tamanoFinal,
    comprimido: resultado.comprimido,
    esPdf: false,
    esCsv: false,
    width: resultado.width,
    height: resultado.height,
    previewUrl: resultado.dataUrl,
    dataUrl: resultado.dataUrl,
    base64: resultado.base64
  };
}

export async function prepararArchivoComprobante(
  file,
  {
    maxWidth = DEFAULT_MAX_DIMENSION_PX,
    maxDimension = DEFAULT_MAX_DIMENSION_PX,
    quality = DEFAULT_JPEG_QUALITY
  } = {}
) {
  const limite = Math.min(
    Number(maxWidth) || DEFAULT_MAX_DIMENSION_PX,
    Number(maxDimension) || DEFAULT_MAX_DIMENSION_PX
  );
  return comprimirImagenParaOcr(file, { maxDimension: limite, quality });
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
