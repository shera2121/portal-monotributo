import React, { useEffect, useMemo, useState } from 'react';
import {
  Contact,
  FilePlus2,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import {
  leerAgendaCacheLocal,
  obtenerAgendaYUltimasFacturas
} from '../services/api.js';
import {
  OPCIONES_IVA_AGENDA,
  combinarAgendaClientes,
  eliminarContactoManual,
  leerContactosManuales,
  limpiarTelefonoWhatsApp,
  normalizarTelefonoWhatsAppAR,
  upsertContactoManual
} from '../utils/agendaClientes.js';
import {
  cleanCUIT,
  formatARS,
  formatCUIT,
  normalizarTextoSinAcentos
} from '../utils/fiscalCalculations.js';

const FORM_INICIAL = {
  id: '',
  claveOrigen: '',
  razonSocial: '',
  documento: '',
  condicionIvaReceptorId: 5,
  condicionIva: 'Consumidor Final',
  whatsapp: '',
  email: '',
  domicilio: ''
};

export default function ClientesTab({
  cliente = null,
  planInfo = null,
  sesionPin = '',
  onFacturarCliente,
  onAbrirUpgradePlan,
  onToast
}) {
  const cuitContribuyente = cleanCUIT(cliente?.CUIT || '');
  const planActivo = planInfo || cliente?.planInfo || null;
  const maxClientesAgenda = planActivo?.limites?.maxClientesAgenda ?? null;
  const [agendaRemota, setAgendaRemota] = useState(() =>
    leerAgendaCacheLocal(cuitContribuyente)
  );
  const [contactosManuales, setContactosManuales] = useState(() =>
    leerContactosManuales(cuitContribuyente)
  );
  const [busqueda, setBusqueda] = useState('');
  const [sincronizando, setSincronizando] = useState(false);

  // Modal agregar / editar contacto
  const [modalAbierto, setModalAbierto] = useState(false);
  const [editandoExistente, setEditandoExistente] = useState(false);
  const [esSoloManual, setEsSoloManual] = useState(false);
  const [focoAgregarWhatsapp, setFocoAgregarWhatsapp] = useState(false);
  const [importandoContacto, setImportandoContacto] = useState(false);
  const [form, setForm] = useState(FORM_INICIAL);
  const [errorForm, setErrorForm] = useState('');

  // Detección nativa de Contact Picker API (Android Chrome / PWA)
  const soportaContactPicker = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      typeof window !== 'undefined' &&
      'contacts' in navigator &&
      'ContactsManager' in window,
    []
  );

  const refrescarAgenda = async ({ silencioso = false } = {}) => {
    if (!cuitContribuyente) return;
    if (!silencioso) setSincronizando(true);
    try {
      const res = await obtenerAgendaYUltimasFacturas({
        cuit: cuitContribuyente,
        pin: sesionPin
      });
      if (res) setAgendaRemota(res);
    } catch {
      // Conservar silenciosamente el cache local
    } finally {
      setSincronizando(false);
    }
  };

  useEffect(() => {
    setAgendaRemota(leerAgendaCacheLocal(cuitContribuyente));
    setContactosManuales(leerContactosManuales(cuitContribuyente));
    refrescarAgenda({ silencioso: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuitContribuyente, sesionPin]);

  const clientesCombinados = useMemo(
    () => combinarAgendaClientes(agendaRemota.clientesFrecuentes, contactosManuales),
    [agendaRemota.clientesFrecuentes, contactosManuales]
  );

  const limiteAgendaAlcanzado =
    maxClientesAgenda !== null && clientesCombinados.length >= Number(maxClientesAgenda);

  const clientesFiltrados = useMemo(() => {
    const q = normalizarTextoSinAcentos(busqueda);
    const qDigitos = String(busqueda || '').replace(/\D/g, '');
    if (!q && !qDigitos) return clientesCombinados;

    return clientesCombinados.filter((c) => {
      const nombreNorm = normalizarTextoSinAcentos(c.razonSocial);
      const docNorm = String(c.documento || '').replace(/\D/g, '');
      const matchNombre = q ? nombreNorm.includes(q) : false;
      const matchDoc = qDigitos ? docNorm.includes(qDigitos) : false;
      return matchNombre || matchDoc;
    });
  }, [clientesCombinados, busqueda]);

  const abrirNuevoContacto = () => {
    if (limiteAgendaAlcanzado) {
      onAbrirUpgradePlan?.({
        motivo: `Alcanzaste el tope de ${maxClientesAgenda} clientes en agenda incluidos en tu ${planActivo?.nombre || 'Plan Básico'}.`,
        recursoBloqueado: 'Límite de clientes en agenda'
      });
      return;
    }
    setForm(FORM_INICIAL);
    setEditandoExistente(false);
    setEsSoloManual(true);
    setFocoAgregarWhatsapp(false);
    setErrorForm('');
    setModalAbierto(true);
  };

  const abrirEditarContacto = (c, { desdeWhatsapp = false } = {}) => {
    setForm({
      id: c.id || '',
      claveOrigen: c.claveOrigen || '',
      razonSocial: c.razonSocial || '',
      documento: c.documento || '',
      condicionIvaReceptorId: c.condicionIvaReceptorId || 5,
      condicionIva: c.condicionIva || 'Consumidor Final',
      whatsapp: c.whatsapp || '',
      email: c.email || '',
      domicilio: c.domicilio || ''
    });
    setEditandoExistente(true);
    setEsSoloManual(c.origen === 'manual');
    setFocoAgregarWhatsapp(Boolean(desdeWhatsapp));
    setErrorForm('');
    setModalAbierto(true);
  };

  const handleImportarDesdeContactos = async () => {
    if (!soportaContactPicker || !navigator.contacts?.select) return;
    setErrorForm('');
    setImportandoContacto(true);
    try {
      const seleccionados = await navigator.contacts.select(['name', 'tel', 'email'], {
        multiple: false
      });
      if (!Array.isArray(seleccionados) || seleccionados.length === 0) {
        return;
      }
      const elegido = seleccionados[0] || {};
      const nombreSel = Array.isArray(elegido.name)
        ? String(elegido.name.find((v) => String(v || '').trim()) || '').trim()
        : '';
      const telRaw = Array.isArray(elegido.tel)
        ? String(elegido.tel.find((v) => String(v || '').trim()) || '').trim()
        : '';
      const emailSel = Array.isArray(elegido.email)
        ? String(elegido.email.find((v) => String(v || '').trim()) || '').trim()
        : '';

      const telNormalizado = normalizarTelefonoWhatsAppAR(telRaw);

      setForm((prev) => ({
        ...prev,
        razonSocial:
          !editandoExistente || !prev.razonSocial.trim()
            ? nombreSel || prev.razonSocial
            : prev.razonSocial,
        whatsapp: telNormalizado || prev.whatsapp,
        email: emailSel || prev.email
      }));

      const partes = [];
      if (!editandoExistente && nombreSel) partes.push(nombreSel);
      if (telNormalizado) partes.push(`WhatsApp ${telNormalizado}`);
      if (emailSel) partes.push(emailSel);
      onToast?.(
        partes.length > 0
          ? `Contacto importado (${partes.join(' · ')}). Revisá y guardá.`
          : 'El contacto seleccionado no tenía nombre, teléfono ni email cargados.'
      );
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setErrorForm(
          'No se pudo leer el contacto del celular. Podés completar los datos manualmente.'
        );
      }
    } finally {
      setImportandoContacto(false);
    }
  };

  const handleGuardarContacto = (e) => {
    e.preventDefault();
    setErrorForm('');

    const nombreLimpio = String(form.razonSocial || '').trim();
    const docLimpio = String(form.documento || '').replace(/\D/g, '');

    if (!nombreLimpio) {
      setErrorForm('Ingresá el nombre o razón social del cliente.');
      return;
    }
    if (docLimpio && docLimpio.length !== 11 && (docLimpio.length < 7 || docLimpio.length > 8)) {
      setErrorForm('El CUIT debe tener 11 dígitos o el DNI entre 7 y 8 dígitos (o dejalo vacío).');
      return;
    }

    const optIva =
      OPCIONES_IVA_AGENDA.find((o) => o.id === Number(form.condicionIvaReceptorId)) ||
      OPCIONES_IVA_AGENDA[0];

    const actualizados = upsertContactoManual(cuitContribuyente, {
      ...form,
      razonSocial: nombreLimpio,
      documento: docLimpio,
      whatsapp: normalizarTelefonoWhatsAppAR(form.whatsapp) || String(form.whatsapp || '').trim(),
      condicionIvaReceptorId: optIva.id,
      condicionIva: optIva.descripcion
    });
    setContactosManuales(actualizados);
    setModalAbierto(false);
    onToast?.(
      editandoExistente
        ? `Contacto "${nombreLimpio}" actualizado.`
        : `Contacto "${nombreLimpio}" guardado en tu agenda.`
    );
  };

  const handleEliminarContacto = () => {
    if (!form.id) return;
    const actualizados = eliminarContactoManual(cuitContribuyente, form.id);
    setContactosManuales(actualizados);
    setModalAbierto(false);
    onToast?.(`Contacto "${form.razonSocial}" eliminado de tu agenda.`);
  };

  return (
    <div className="space-y-4">
      {/* Cabecera de Agenda de Clientes */}
      <section className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-petroleo" />
              <h2 className="text-lg font-black text-petroleo leading-tight">
                Agenda de Clientes
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Guardá tus clientes habituales para facturar en 1 toque y reclamar por WhatsApp.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => refrescarAgenda()}
              disabled={sincronizando}
              title="Sincronizar clientes frecuentes"
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-petroleo transition"
            >
              <RefreshCw className={`w-4 h-4 ${sincronizando ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={abrirNuevoContacto}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-sm transition active:scale-95"
            >
              {limiteAgendaAlcanzado ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>Nuevo</span>
            </button>
          </div>
        </div>

        {/* Buscador */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre, razón social o CUIT/DNI..."
            className="w-full pl-10 pr-9 py-2.5 rounded-2xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-xs sm:text-sm font-semibold focus:outline-none focus:border-petroleo"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 px-0.5">
          <span>
            {clientesFiltrados.length}{' '}
            {clientesFiltrados.length === 1 ? 'cliente en agenda' : 'clientes en agenda'}
            {maxClientesAgenda !== null && (
              <span className={limiteAgendaAlcanzado ? ' text-red-700 font-extrabold' : ' text-petroleo'}>
                {' '}· Cupo: {clientesCombinados.length}/{maxClientesAgenda}
              </span>
            )}
          </span>
          {sincronizando && (
            <span className="inline-flex items-center gap-1 text-petroleo">
              <Loader2 className="w-3 h-3 animate-spin" />
              Actualizando...
            </span>
          )}
        </div>
      </section>

      {/* Listado de tarjetas de clientes */}
      {clientesFiltrados.length === 0 ? (
        <section className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-3">
          <UserPlus className="w-10 h-10 text-petroleo/50 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-sm font-black text-petroleo">
              {busqueda ? 'No encontramos clientes con ese filtro' : 'Tu agenda todavía está vacía'}
            </h3>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              {busqueda
                ? 'Probá con otro nombre o número de CUIT/DNI.'
                : 'Agregá tus clientes frecuentes o emití tu primera factura para que aparezcan aquí automáticamente.'}
            </p>
          </div>
          {!busqueda && (
            <button
              type="button"
              onClick={abrirNuevoContacto}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar mi primer cliente</span>
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-3">
          {clientesFiltrados.map((c) => {
            const docTxt =
              c.documento?.length === 11
                ? `CUIT ${formatCUIT(c.documento)}`
                : c.documento?.length >= 7
                  ? `DNI ${c.documento}`
                  : 'Consumidor Final';
            const telDigits = limpiarTelefonoWhatsApp(c.whatsapp);

            return (
              <article
                key={c.id}
                className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-sm font-black text-slate-900 leading-snug break-words">
                      {c.razonSocial}
                    </h3>
                    <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-bold text-slate-600">
                      <span className="font-mono text-petroleo">{docTxt}</span>
                      <span>•</span>
                      <span className="bg-petroleo-50 text-petroleo border border-petroleo/15 px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                        {c.condicionIvaLabel || c.condicionIva || 'Consumidor Final'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => abrirEditarContacto(c)}
                    title="Editar datos de contacto"
                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-petroleo transition shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Resumen de facturación + contacto */}
                <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/70 p-2.5 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-500">
                      {c.cantidadFacturas > 0
                        ? `${c.cantidadFacturas} ${c.cantidadFacturas === 1 ? 'factura emitida' : 'facturas emitidas'}`
                        : 'Contacto guardado en agenda'}
                    </span>
                    {c.totalFacturado > 0 && (
                      <span className="font-black text-petroleo">
                        Total: {formatARS(c.totalFacturado)}
                      </span>
                    )}
                  </div>

                  {(c.whatsapp || c.email) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-200/70 text-slate-600 font-semibold">
                      {c.whatsapp && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-emerald-600" />
                          <span>{c.whatsapp}</span>
                        </span>
                      )}
                      {c.email && (
                        <span className="inline-flex items-center gap-1 truncate max-w-full">
                          <Mail className="w-3 h-3 text-petroleo" />
                          <span className="truncate">{c.email}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Acciones en 1 toque */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onFacturarCliente?.(c)}
                    className="py-2.5 px-3 rounded-xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                  >
                    <FilePlus2 className="w-4 h-4 shrink-0" />
                    <span>Facturar</span>
                  </button>

                  {telDigits ? (
                    <a
                      href={`https://wa.me/${telDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>WhatsApp</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => abrirEditarContacto(c, { desdeWhatsapp: true })}
                      className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>Agregar WhatsApp</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Agregar / Editar Contacto */}
      {modalAbierto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setModalAbierto(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-petroleo text-white px-5 py-4 flex items-center justify-between border-b-4 border-ladrillo">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-hueso" />
                <h4 className="font-extrabold text-base">
                  {focoAgregarWhatsapp
                    ? 'Agregar WhatsApp al cliente'
                    : editandoExistente
                      ? 'Editar cliente'
                      : 'Nuevo cliente'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setModalAbierto(false)}
                className="p-1 rounded-lg hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuardarContacto} className="p-5 space-y-3.5">
              {/* Botón Contact Picker API (visible únicamente en navegadores compatibles, ej. Android Chrome) */}
              {soportaContactPicker && (
                <button
                  type="button"
                  disabled={importandoContacto}
                  onClick={handleImportarDesdeContactos}
                  className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
                >
                  {importandoContacto ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Contact className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {importandoContacto
                      ? 'Abriendo agenda del celular...'
                      : 'Importar desde Contactos'}
                  </span>
                </button>
              )}

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  Nombre / Razón Social *
                </label>
                <input
                  type="text"
                  required
                  value={form.razonSocial}
                  onChange={(e) => setForm((f) => ({ ...f, razonSocial: e.target.value }))}
                  placeholder="Ej: Bodega Valle Calchaquí S.R.L."
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-sm font-semibold focus:outline-none focus:border-petroleo"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    CUIT / DNI
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.documento}
                    onChange={(e) => setForm((f) => ({ ...f, documento: e.target.value }))}
                    placeholder="11 dígitos (CUIT) o DNI"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold focus:outline-none focus:border-petroleo"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    Condición frente al IVA
                  </label>
                  <select
                    value={String(form.condicionIvaReceptorId)}
                    onChange={(e) => {
                      const opt =
                        OPCIONES_IVA_AGENDA.find((o) => o.id === Number(e.target.value)) ||
                        OPCIONES_IVA_AGENDA[0];
                      setForm((f) => ({
                        ...f,
                        condicionIvaReceptorId: opt.id,
                        condicionIva: opt.descripcion
                      }));
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold focus:outline-none focus:border-petroleo"
                  >
                    {OPCIONES_IVA_AGENDA.map((opt) => (
                      <option key={opt.id} value={String(opt.id)}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={form.whatsapp}
                    onChange={(e) => setForm((f) => ({ ...f, whatsapp: e.target.value }))}
                    placeholder="Ej: 5493875123456"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-sm font-semibold focus:outline-none focus:border-petroleo"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="cliente@correo.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white text-sm font-semibold focus:outline-none focus:border-petroleo"
                  />
                </div>
              </div>

              {errorForm && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                  {errorForm}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                {editandoExistente && esSoloManual ? (
                  <button
                    type="button"
                    onClick={handleEliminarContacto}
                    className="p-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs inline-flex items-center gap-1"
                    title="Eliminar contacto"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Eliminar</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalAbierto(false)}
                    className="px-4 py-3 rounded-xl border-2 border-slate-200 text-slate-700 font-extrabold text-xs"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-3 rounded-xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-md"
                  >
                    Guardar cliente
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
