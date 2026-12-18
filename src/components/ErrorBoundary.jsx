import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { esErrorDeChunk, recargarLimpioServiceWorker } from '../utils/chunkErrorHandler.js';

export { esErrorDeChunk, recargarLimpioServiceWorker };

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      esChunk: false
    };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message ? String(error.message) : 'Error inesperado al renderizar la vista.',
      esChunk: esErrorDeChunk(error)
    };
  }

  componentDidCatch(error, info) {
    try {
      console.error(
        '[GR ErrorBoundary]',
        this.props.nombreModulo || 'App',
        error,
        info?.componentStack || ''
      );
    } catch {
      // noop
    }
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', esChunk: false });
    }
  }

  handleReintentar = () => {
    this.setState({ hasError: false, errorMessage: '', esChunk: false });
    if (typeof this.props.onReset === 'function') {
      try {
        this.props.onReset();
      } catch {
        // noop
      }
    }
  };

  handleVolverInicio = () => {
    this.setState({ hasError: false, errorMessage: '', esChunk: false });
    if (typeof this.props.onVolverInicio === 'function') {
      try {
        this.props.onVolverInicio();
      } catch {
        // noop
      }
      return;
    }
    if (typeof this.props.onReset === 'function') {
      try {
        this.props.onReset();
      } catch {
        // noop
      }
    }
  };

  handleRecargarApp = () => {
    void recargarLimpioServiceWorker();
  };

  render() {
    if (this.state.hasError) {
      const { esChunk, errorMessage } = this.state;
      const { nombreModulo = '', compacto = false } = this.props;

      return (
        <section
          role="alert"
          className={`bg-white rounded-3xl shadow-sm border-2 border-hueso-border text-center space-y-4 ${
            compacto ? 'p-5 my-2' : 'p-6 sm:p-7 my-4 max-w-md mx-auto'
          }`}
        >
          <div className="w-12 h-12 mx-auto rounded-2xl bg-hueso border border-hueso-border flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-ladrillo" />
          </div>

          <div className="space-y-1.5">
            {nombreModulo && (
              <span className="inline-block text-[10px] font-black uppercase tracking-wider text-petroleo bg-petroleo-50 px-2.5 py-0.5 rounded-full border border-petroleo/15">
                {nombreModulo}
              </span>
            )}
            <h3 className="text-base font-black text-petroleo">
              {esChunk
                ? 'Hay una versión más nueva de la app'
                : 'No pudimos mostrar esta sección'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed max-w-sm mx-auto">
              {esChunk
                ? 'Actualizá la página para cargar la última versión publicada de GR Estudio Digital.'
                : 'Ocurrió un inconveniente temporal en esta pantalla. Tus datos y comprobantes están resguardados.'}
            </p>
            {errorMessage && (
              <p className="text-[11px] font-mono text-slate-400 break-words max-w-sm mx-auto pt-1">
                {errorMessage.slice(0, 160)}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {esChunk ? (
              <button
                type="button"
                onClick={this.handleRecargarApp}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-ladrillo hover:bg-ladrillo-dark text-white font-extrabold text-xs shadow-sm transition active:scale-[0.98]"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Actualizar ahora</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={this.handleReintentar}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm transition active:scale-[0.98]"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reintentar</span>
              </button>
            )}

            <button
              type="button"
              onClick={this.handleVolverInicio}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-hueso hover:bg-hueso-border/60 text-petroleo border border-hueso-border font-extrabold text-xs transition active:scale-[0.98]"
            >
              <Home className="w-4 h-4 text-ladrillo" />
              <span>Volver a Inicio</span>
            </button>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
