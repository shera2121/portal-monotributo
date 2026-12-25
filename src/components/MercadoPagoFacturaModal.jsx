import React from 'react';
import ComprobantePreviewModal from './ComprobantePreviewModal.jsx';

/**
 * Wrapper de compatibilidad para MercadoPagoCajaCard:
 * delega al modal unificado de vista previa visual (`ComprobantePreviewModal`).
 */
export default function MercadoPagoFacturaModal(props) {
  return <ComprobantePreviewModal {...props} />;
}
