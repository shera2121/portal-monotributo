export const MEDIOS_PAGO_MONO = {
  VEP: 'VEP',
  DEBITO_AUTOMATICO_CBU: 'DEBITO_AUTOMATICO_CBU',
  DEBITO_AUTOMATICO_TARJETA: 'DEBITO_AUTOMATICO_TARJETA'
};

export function normalizarMedioPagoMono(input = null) {
  const raw =
    typeof input === 'string'
      ? input
      : input?.medioPagoMono ?? input?.Medio_Pago_Mono ?? '';
  const up = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (!up) return MEDIOS_PAGO_MONO.VEP;
  if (up.includes('TARJETA')) return MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_TARJETA;
  if (up.includes('DEBITO') || up.includes('CBU') || up.includes('AUTO')) {
    return MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_CBU;
  }
  return MEDIOS_PAGO_MONO.VEP;
}

export function esDebitoRechazadoMes(cliente = null) {
  if (!cliente || typeof cliente !== 'object') return false;
  if (cliente.debitoRechazadoMes === true) return true;
  const raw = String(cliente.debitoRechazadoMes ?? cliente.Debito_Rechazado_Mes ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
  if (raw === 'TRUE' || raw === 'SI' || raw === '1' || raw.includes('RECHAZ')) {
    return true;
  }
  const estadoPagoUp = String(cliente.Estado_Pago || cliente.estadoCuota || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return estadoPagoUp.includes('DEBITO_RECHAZADO') || estadoPagoUp.includes('DEBITO RECHAZADO');
}

export function esMedioDebitoAutomatico(medioPagoMono = MEDIOS_PAGO_MONO.VEP) {
  const norm = normalizarMedioPagoMono(medioPagoMono);
  return (
    norm === MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_CBU ||
    norm === MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_TARJETA
  );
}

export function obtenerEtiquetaMedioPagoMono(medioPagoMono = MEDIOS_PAGO_MONO.VEP) {
  const norm = normalizarMedioPagoMono(medioPagoMono);
  if (norm === MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_CBU) return 'Débito automático · CBU';
  if (norm === MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_TARJETA) return 'Débito automático · Tarjeta';
  return 'VEP';
}

export function obtenerCanalCortoDebito(medioPagoMono = MEDIOS_PAGO_MONO.VEP) {
  const norm = normalizarMedioPagoMono(medioPagoMono);
  if (norm === MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_CBU) return 'CBU';
  if (norm === MEDIOS_PAGO_MONO.DEBITO_AUTOMATICO_TARJETA) return 'Tarjeta';
  return 'VEP';
}

export function resolverEstadoVisualCuota(cliente = null, calculos = null) {
  const estadoPagoNorm = String(cliente?.Estado_Pago || 'PENDIENTE').toUpperCase();
  const esExentoCuota = Boolean(
    cliente?.esExentoCuota || calculos?.esExentoCuota || estadoPagoNorm.includes('EXENTO')
  );
  const esPagado =
    !esExentoCuota &&
    !estadoPagoNorm.includes('NO PAGADO') &&
    !estadoPagoNorm.includes('PENDIENTE') &&
    !estadoPagoNorm.includes('RECHAZ') &&
    (estadoPagoNorm.includes('PAG') ||
      estadoPagoNorm.includes('CONFIRMAD') ||
      estadoPagoNorm.includes('AL DIA') ||
      estadoPagoNorm.includes('AL DÍA'));

  const medioPagoMono = normalizarMedioPagoMono(cliente);
  const esDebitoAuto = esMedioDebitoAutomatico(medioPagoMono);
  const debitoRechazado = Boolean(esDebitoAuto && !esPagado && !esExentoCuota && esDebitoRechazadoMes(cliente));
  const esDebitoActivo = Boolean(esDebitoAuto && !debitoRechazado);
  const medioLabel = obtenerEtiquetaMedioPagoMono(medioPagoMono);
  const canalCorto = obtenerCanalCortoDebito(medioPagoMono);

  if (esExentoCuota) {
    return {
      label: 'EXENTO ($0)',
      cls: 'bg-sky-100 text-petroleo border-petroleo/30',
      pagado: true,
      exento: true,
      esDebitoAuto,
      esDebitoActivo,
      debitoRechazado: false,
      medioPagoMono,
      medioLabel
    };
  }

  if (esPagado) {
    return {
      label: 'Pagado',
      cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      pagado: true,
      exento: false,
      esDebitoAuto,
      esDebitoActivo,
      debitoRechazado: false,
      medioPagoMono,
      medioLabel
    };
  }

  if (debitoRechazado) {
    return {
      label: 'Débito rechazado · Generá tu VEP',
      cls: 'bg-red-100 text-red-800 border-red-200',
      pagado: false,
      exento: false,
      esDebitoAuto: true,
      esDebitoActivo: false,
      debitoRechazado: true,
      medioPagoMono,
      medioLabel
    };
  }

  if (esDebitoActivo) {
    return {
      label: `Débito automático activo (${canalCorto})`,
      cls: 'bg-sky-100 text-petroleo border-petroleo/30',
      pagado: false,
      exento: false,
      esDebitoAuto: true,
      esDebitoActivo: true,
      debitoRechazado: false,
      medioPagoMono,
      medioLabel
    };
  }

  if (estadoPagoNorm.includes('VENC')) {
    return {
      label: 'Vencido',
      cls: 'bg-red-100 text-red-800 border-red-200',
      pagado: false,
      exento: false,
      esDebitoAuto: false,
      esDebitoActivo: false,
      debitoRechazado: false,
      medioPagoMono,
      medioLabel
    };
  }

  return {
    label: 'Pendiente / No pagado',
    cls: 'bg-amber-100 text-amber-900 border-amber-200',
    pagado: false,
    exento: false,
    esDebitoAuto: false,
    esDebitoActivo: false,
    debitoRechazado: false,
    medioPagoMono,
    medioLabel
  };
}
