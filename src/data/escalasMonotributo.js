/**
 * ============================================================================
 * ESCALAS DE MONOTRIBUTO ARCA (CATEGORÍAS A a K)
 * ============================================================================
 * Archivo separado para actualizar fácilmente en cada recategorización semestral.
 *
 * Referencia actual conservada del portal original:
 * - Factor IPC aplicado a tope proyectado de ventas: 1.1184 (con Octubre 2,2%)
 * - Cuotas mensuales incluyen componente impositivo + previsional + obra social + IIBB Salta.
 * - Regla Art. 20 (Compras/Gastos): se calcula SIEMPRE sobre TOPE_CATEGORIA_K_VIGENTE:
 *     * Servicios: 40% del tope anual de Categoría K
 *     * Venta de Cosas Muebles: 80% del tope anual de Categoría K
 */

export const FACTOR_IPC = 1.1184;
export const ETIQUETA_ACTUALIZACION = 'Escala ARCA vigente + Proyección IPC (Factor 1,1184) + IIBB Salta';

/**
 * Tope Categoría K Vigente ($126.610.838,75)
 * Base legal prudente para exclusión por compras Art. 20.
 */
export const TOPE_CATEGORIA_K_VIGENTE = 126610838.75;

/**
 * Tope Categoría K Proyectado con IPC Factor 1.1184 ($141.601.562,06)
 * Base máxima anual para proyección de ventas.
 */
export const TOPE_MAXIMO_ANUAL = 141601562.06;

/**
 * Precio Unitario Máximo de venta de cosas muebles (escala ARCA vigente desde agosto 2026)
 */
export const PRECIO_UNITARIO_MAXIMO_BIENES = 716840.77;

/**
 * Umbrales de alertas Art. 20 sobre el límite de Categoría K
 */
export const UMBRAL_ALERTA_PREVENTIVA_ART20 = 0.75; // 75% -> Alerta preventiva (Amarillo)
export const UMBRAL_ALERTA_CRITICA_ART20 = 1.0;     // 100% -> Riesgo de exclusión (Rojo)

/**
 * Tabla completa Categorías A a K (valores exactos del portal original)
 */
export const CONDICIONES_PREVISIONALES_FISCALES = [
  'General',
  'Jubilado Ley 24.241',
  'Jubilado Ley Anterior',
  'Relación de Dependencia',
  'Profesional (Caja Provincial)',
  'Locación (Hasta 2 Inmuebles)',
  'Locación (Hasta 2 Inm.) + Jubilado 24.241',
  'Locación (Hasta 2 Inm.) + Exento Previsional',
  'Locación (3 Inmuebles)'
];

export const ESCALA_MONOTRIBUTO = [
  { cat: 'A', tope: 13431324.65, topeVigente: 12009410.45, impuestoServicios: 5585.77, impuestoMuebles: 5585.77, sipa: 18246.86, obraSocial: 25694.55, iibb: 8500, cuotaServicios: 58027.18, cuotaBienes: 58027.18, superficieMaxM2: 30, energiaMaxKwh: 3330, alquileresMaxAnual: 2792886.15 },
  { cat: 'B', tope: 19678452.38, topeVigente: 17595182.74, impuestoServicios: 10612.99, impuestoMuebles: 10612.99, sipa: 20071.54, obraSocial: 25694.55, iibb: 11000, cuotaServicios: 67379.08, cuotaBienes: 67379.08, superficieMaxM2: 45, energiaMaxKwh: 5000, alquileresMaxAnual: 2792886.15 },
  { cat: 'C', tope: 27591480.84, topeVigente: 24670494.31, impuestoServicios: 18246.87, impuestoMuebles: 16757.33, sipa: 22078.70, obraSocial: 25694.55, iibb: 14500, cuotaServicios: 80520.12, cuotaBienes: 79030.58, superficieMaxM2: 60, energiaMaxKwh: 6700, alquileresMaxAnual: 3816944.40 },
  { cat: 'D', tope: 34255083.76, topeVigente: 30628651.43, impuestoServicios: 29790.81, impuestoMuebles: 27742.69, sipa: 24286.57, obraSocial: 30535.55, iibb: 18000, cuotaServicios: 102612.93, cuotaBienes: 100564.81, superficieMaxM2: 85, energiaMaxKwh: 10000, alquileresMaxAnual: 3816944.40 },
  { cat: 'E', tope: 40293973.92, topeVigente: 36028231.33, impuestoServicios: 55857.75, impuestoMuebles: 44313.81, sipa: 26715.22, obraSocial: 37238.48, iibb: 23000, cuotaServicios: 142811.45, cuotaBienes: 131267.51, superficieMaxM2: 110, energiaMaxKwh: 13000, alquileresMaxAnual: 4841002.66 },
  { cat: 'F', tope: 50497615.88, topeVigente: 45151659.41, impuestoServicios: 78573.21, impuestoMuebles: 57719.65, sipa: 29386.75, obraSocial: 42824.25, iibb: 29000, cuotaServicios: 179784.21, cuotaBienes: 158930.65, superficieMaxM2: 150, energiaMaxKwh: 16500, alquileresMaxAnual: 4841002.66 },
  { cat: 'G', tope: 60388901.46, topeVigente: 53995798.87, impuestoServicios: 142995.77, impuestoMuebles: 71497.88, sipa: 41141.45, obraSocial: 46175.72, iibb: 35000, cuotaServicios: 265312.94, cuotaBienes: 193815.05, superficieMaxM2: 200, energiaMaxKwh: 20000, alquileresMaxAnual: 5865060.91 },
  { cat: 'H', tope: 91624540.16, topeVigente: 81924660.37, impuestoServicios: 409623.32, impuestoMuebles: 204811.65, sipa: 57598.02, obraSocial: 55485.34, iibb: 48000, cuotaServicios: 570706.68, cuotaBienes: 365895.01, superficieMaxM2: 200, energiaMaxKwh: 20000, alquileresMaxAnual: 8378658.45 },
  { cat: 'I', tope: 102557013.71, topeVigente: 91699761.90, impuestoServicios: 814591.82, impuestoMuebles: 325836.74, sipa: 80637.23, obraSocial: 68518.81, iibb: 62000, cuotaServicios: 1025747.86, cuotaBienes: 536992.78, superficieMaxM2: 200, energiaMaxKwh: 20000, alquileresMaxAnual: 8378658.45 },
  { cat: 'J', tope: 117446001.47, topeVigente: 105012519.20, impuestoServicios: 977510.18, impuestoMuebles: 391004.11, sipa: 112892.12, obraSocial: 76897.46, iibb: 75000, cuotaServicios: 1242299.76, cuotaBienes: 655793.69, superficieMaxM2: 200, energiaMaxKwh: 20000, alquileresMaxAnual: 8378658.45 },
  { cat: 'K', tope: 141601562.06, topeVigente: 126610838.75, impuestoServicios: 1368514.24, impuestoMuebles: 456171.44, sipa: 158048.98, obraSocial: 87882.82, iibb: 90000, cuotaServicios: 1704446.04, cuotaBienes: 792103.24, superficieMaxM2: 200, energiaMaxKwh: 20000, alquileresMaxAnual: 8378658.45 }
];

export const SIPA_CAT_A_REDUCIDO = ESCALA_MONOTRIBUTO[0].sipa;
