import React from 'react';
import { Home, Receipt, ShieldCheck, ShoppingBag } from 'lucide-react';

export default function BottomNav({
  tabActiva,
  onChangeTab,
  badgeAlertas = 0,
  badgeVentas = 0
}) {
  const NavBtn = ({ id, label, IconComp, badge = 0 }) => {
    const activa = tabActiva === id;
    return (
      <button
        type="button"
        onClick={() => onChangeTab(id)}
        className={`relative flex flex-col items-center justify-center py-2.5 px-1 flex-1 min-w-0 transition ${
          activa ? 'text-petroleo' : 'text-slate-400 hover:text-slate-600'
        }`}
      >
        <div className="relative">
          <IconComp className={`w-5 h-5 ${activa ? 'stroke-[2.5]' : 'stroke-[2]'}`} />
          {badge > 0 && (
            <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-ladrillo text-white text-[10px] font-black flex items-center justify-center">
              {badge > 99 ? '99+' : badge}
            </span>
          )}
        </div>
        <span
          className={`text-[11px] mt-1 leading-none truncate max-w-full ${
            activa ? 'font-extrabold text-petroleo' : 'font-semibold'
          }`}
        >
          {label}
        </span>
        {activa && <span className="w-6 h-0.5 rounded-full bg-ladrillo mt-1" />}
      </button>
    );
  };

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed bottom-0 inset-x-0 z-40 flex justify-center pointer-events-none lg:hidden"
    >
      <div className="w-full max-w-xl bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-6px_24px_rgba(15,76,92,0.10)] pointer-events-auto pb-safe">
        <div className="grid grid-cols-4 items-center px-1 pt-0.5">
          <NavBtn id="inicio" label="Inicio" IconComp={Home} badge={badgeAlertas} />
          <NavBtn id="ventas" label="Ventas" IconComp={Receipt} badge={badgeVentas} />
          <NavBtn id="gastos" label="Gastos" IconComp={ShoppingBag} />
          <NavBtn id="monotributo" label="Mi Monotributo" IconComp={ShieldCheck} />
        </div>
      </div>
    </nav>
  );
}
