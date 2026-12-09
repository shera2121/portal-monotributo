import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message ? String(error.message) : 'Error inesperado al renderizar la vista.'
    };
  }

  componentDidCatch(error, info) {
    try {
      console.error('[ErrorBoundary] Error capturado en pestaña:', error, info?.componentStack);
    } catch {
      // noop
    }
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleReintentar = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onReset === 'function') {
      try {
        this.props.onReset();
      } catch {
        // noop
      }
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <section className="bg-white rounded-3xl shadow-sm border-2 border-amber-300 p-6 text-center space-y-4 my-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-100 border border-amber-200 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-amber-700" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-black text-petroleo">
              No pudimos mostrar esta sección
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed max-w-sm mx-auto">
              Ocurrió un inconveniente temporal en la pantalla. Tus datos están seguros; tocá Reintentar para continuar.
            </p>
            {this.state.errorMessage && (
              <p className="text-[11px] font-mono text-slate-400 break-words max-w-sm mx-auto pt-1">
                {this.state.errorMessage.slice(0, 140)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={this.handleReintentar}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-petroleo hover:bg-petroleo-dark text-white font-extrabold text-xs shadow-sm transition active:scale-[0.98]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Reintentar</span>
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}
