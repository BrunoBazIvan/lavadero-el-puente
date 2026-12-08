/* Piezas del panel de filtros. Las usan Tapizados y el historial de Órdenes. */

/** Un botón de filtro: azul lleno si está elegido, con la cantidad al lado. */
export function BotonFiltro({
  activo,
  onClick,
  cantidad,
  titulo,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  cantidad?: number;
  titulo?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      title={titulo}
      className={`flex min-h-[2.75rem] items-center gap-2 rounded-sharp border px-3.5 py-2 font-display text-[0.9375rem] font-semibold transition-colors ${
        activo
          ? 'border-brand-800 bg-brand-800 text-white'
          : 'border-brand-300 bg-white text-brand-800 hover:bg-brand-50'
      }`}
    >
      {children}
      {cantidad !== undefined && cantidad > 0 && (
        <span
          className={`tabular rounded-sharp px-1.5 py-0.5 text-xs font-bold ${
            activo ? 'bg-white/20 text-white' : 'bg-brand-50 text-brand-700'
          }`}
        >
          {cantidad}
        </span>
      )}
    </button>
  );
}

/** Una celda del panel de filtros: matriz de filetes, como el resto del sistema. */
export function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="bg-white px-4 py-3">
      <legend className="float-left mb-2 w-full font-display text-[0.6875rem] font-bold uppercase tracking-technical text-brand-600">
        {titulo}
      </legend>
      <div className="clear-left">{children}</div>
    </fieldset>
  );
}
