import React from 'react';
import ComprobanteActionMenu from './ComprobanteActionMenu.jsx';

/**
 * Wrapper de compatibilidad para MercadoPagoCajaCard:
 * delega al menú unificado estilo Vili (`ComprobanteActionMenu`).
 */
export default function MercadoPagoFacturaMenu({
  resuelto = null,
  disabled = false,
  ocupado = false,
  onVerFactura,
  onDescargarPdf,
  onCompartirWhatsApp,
  onDuplicar,
  onAnularFactura,
  onVerNc,
  onDescargarNc
}) {
  return (
    <ComprobanteActionMenu
      comprobante={resuelto?.factura || null}
      puedeVer={Boolean(resuelto?.puedeVer)}
      puedeDescargarPdf={Boolean(resuelto?.puedeDescargarPdf)}
      puedeCompartir={Boolean(resuelto?.puedeCompartir)}
      puedeAnular={Boolean(resuelto?.puedeAnular)}
      motivoNoAnular={resuelto?.motivoNoAnular || ''}
      estaAnulada={Boolean(resuelto?.yaAnulada)}
      anulacionPedida={Boolean(resuelto?.anulacionPedida)}
      ncNumero={resuelto?.notaCredito?.cbteNro || ''}
      notaCredito={resuelto?.notaCredito || null}
      disabled={disabled}
      ocupado={ocupado}
      compact
      onVer={onVerFactura}
      onDescargarPdf={onDescargarPdf}
      onCompartirWhatsApp={onCompartirWhatsApp}
      onDuplicar={onDuplicar}
      onAnular={onAnularFactura}
      onVerNc={onVerNc}
      onDescargarNcPdf={onDescargarNc}
    />
  );
}
