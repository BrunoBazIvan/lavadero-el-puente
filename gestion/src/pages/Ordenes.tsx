import { useEffect, useMemo, useState } from 'react';
import { endOfMonth, startOfMonth, subMonths } from 'date-fns';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { EncabezadoPagina } from '@/components/Layout';
import { ChipEstado } from '@/components/ChipsOrden';
import { BloqueCargando, EstadoError, EstadoVacio } from '@/components/Estados';
import { BotonFiltro, Grupo } from '@/components/Filtros';
import { IconoAlerta, IconoBuscar, IconoMas, IconoMenos, IconoRecibir, IconoX } from '@/components/Iconos';
import { useAuth } from '@/auth/AuthProvider';
import {
  DIAS_SIN_RETIRAR,
  POR_PAGINA,
  useHistorialOrdenes,
  useListaOrdenes,
  useResumenPendientes,
  type FiltrosHistorial,
} from '@/hooks/useOrdenes';
import { aValorInput } from '@/lib/fechas';
import { useDebounce } from '@/hooks/useDebounce';
import { diasDesde, fecha, moneda, telefono as formatearTelefono } from '@/lib/format';
import { mensajeDeError } from '@/lib/supabase';
import { NOMBRE_SERVICIO } from '@/types/database';
import type { EstadoOrden, OrdenVista, ServicioOrden, TipoCliente } from '@/types/database';

const FILTROS: (EstadoOrden | 'todos')[] = ['todos', 'recibido', 'listo', 'entregado'];

/**
 * Nombres cortos para los botones de filtro: la columna ya dice el estado
 * largo. "Entregadas", a diferencia de los demás filtros, sí deja gente
 * afuera a propósito (ver `ordenes_tablero()`): una entregada de hace un mes
 * no aparece acá, se busca. El recorte ya está explicado en el detalle de la
 * pantalla, así que acá el botón queda corto.
 */
const ETIQUETA_FILTRO: Record<EstadoOrden | 'todos', string> = {
  todos: 'Todas',
  recibido: 'Sin empezar',
  en_proceso: 'En proceso',
  listo: 'Listas',
  entregado: 'Entregadas',
  anulado: 'Anuladas',
};

/**
 * El mostrador ve lo que sigue en el lavadero; el admin, el archivo entero
 * con filtros y páginas. "Sin retirar" (el atajo del encabezado) es igual
 * para los dos: es una lista de trabajo, no de consulta.
 */
export default function Ordenes() {
  const { esAdmin } = useAuth();
  const [parametros] = useSearchParams();
  const soloOlvidadas = parametros.get('ver') === 'olvidadas';
  return esAdmin && !soloOlvidadas ? <HistorialAdmin /> : <VistaMostrador />;
}

function VistaMostrador() {
  const [busqueda, setBusqueda] = useState('');

  /**
   * El filtro vive en la URL, no en un `useState`.
   *
   * Así los contadores del encabezado son links de verdad: tocar "5 listas
   * para retirar" abre este listado ya filtrado, y la pantalla se puede
   * marcar como favorita o volver con el botón de atrás.
   */
  const [parametros, setParametros] = useSearchParams();
  const soloOlvidadas = parametros.get('ver') === 'olvidadas';
  const pedido = parametros.get('estado') as EstadoOrden | null;
  const estado: EstadoOrden | 'todos' = soloOlvidadas
    ? 'listo'
    : pedido && FILTROS.includes(pedido)
      ? pedido
      : 'todos';

  const filtrar = (f: EstadoOrden | 'todos') =>
    setParametros(f === 'todos' ? {} : { estado: f }, { replace: true });

  const busquedaDemorada = useDebounce(busqueda, 300);
  const { data: todas, isPending, error, refetch } = useListaOrdenes(busquedaDemorada, estado);
  const { data: resumen } = useResumenPendientes();

  const esOlvidada = (fechaRetiro: string) =>
    (diasDesde(fechaRetiro) ?? 0) > DIAS_SIN_RETIRAR;

  /**
   * En "Todas" sin búsqueda no van las entregadas: la vista de entrada es lo
   * que sigue en el lavadero. Las entregadas tienen su filtro, y buscando
   * aparecen todas, de cualquier fecha (para reimprimir o cobrar un saldo).
   */
  const ocultarEntregadas = estado === 'todos' && busquedaDemorada.trim().length < 2;

  const ordenes = useMemo(
    () =>
      soloOlvidadas
        ? (todas ?? []).filter((o) => o.estado === 'listo' && esOlvidada(o.fecha_retiro_estimada))
        : ocultarEntregadas
          ? todas?.filter((o) => o.estado !== 'entregado')
          : todas,
    [todas, soloOlvidadas, ocultarEntregadas],
  );

  /** Cuántas hay en cada filtro. Solo de los estados abiertos: son los que se miran. */
  const cuenta: Partial<Record<EstadoOrden | 'todos', number>> = {
    recibido: resumen?.recibido,
    listo: resumen?.listo,
  };

  return (
    <>
      <EncabezadoPagina
        titulo={soloOlvidadas ? 'Órdenes sin retirar' : 'Órdenes'}
        detalle={
          soloOlvidadas
            ? `Están prontas hace más de ${DIAS_SIN_RETIRAR} días y nadie las vino a buscar.`
            : 'Lo que todavía no se entregó. Las entregadas de esta semana están en su botón; para algo más viejo, buscá por comprobante, nombre o teléfono.'
        }
        acciones={
          <Link to="/" className="btn-primary btn-lg">
            <IconoRecibir size={19} />
            Recibir ropa
          </Link>
        }
        volver={soloOlvidadas ? { a: '/ordenes', texto: 'Ver todas las órdenes' } : undefined}
      />

      <div className="panel">
        <div className="space-y-3 border-b border-brand-100 px-4 py-4">
          <div className="relative">
            <label className="sr-only" htmlFor="buscar-orden">
              Buscar orden
            </label>
            <IconoBuscar
              size={22}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="buscar-orden"
              type="search"
              autoFocus
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="EP-00001, nombre del cliente o teléfono…"
              className="field h-14 pl-12 text-lg"
            />
          </div>

          {!soloOlvidadas && (
            <div className="flex flex-wrap gap-2">
              {FILTROS.map((f) => {
                const activo = estado === f;
                const n = cuenta[f];

                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => filtrar(f)}
                    className={`flex items-center gap-2 rounded-sharp border px-3.5 py-2 font-display text-[0.9375rem] font-semibold transition-colors ${
                      activo
                        ? 'border-brand-800 bg-brand-800 text-white'
                        : 'border-brand-300 bg-white text-brand-800 hover:bg-brand-50'
                    }`}
                  >
                    {ETIQUETA_FILTRO[f]}
                    {n !== undefined && n > 0 && (
                      <span
                        className={`tabular rounded-sharp px-1.5 py-0.5 text-xs font-bold ${
                          activo ? 'bg-white/20 text-white' : 'bg-brand-50 text-brand-700'
                        }`}
                      >
                        {n}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {isPending && <BloqueCargando texto="Buscando órdenes…" />}

        {error ? (
          <EstadoError mensaje={mensajeDeError(error)} onReintentar={() => void refetch()} />
        ) : null}

        {ordenes && ordenes.length === 0 && (
          <EstadoVacio
            titulo={
              soloOlvidadas
                ? 'No hay ropa sin retirar'
                : busquedaDemorada
                  ? 'Ninguna orden coincide'
                  : ocultarEntregadas && (todas?.length ?? 0) > 0
                    ? 'No hay ropa pendiente en el lavadero'
                    : 'Todavía no hay órdenes'
            }
            detalle={
              soloOlvidadas
                ? 'Todas las órdenes prontas se retiraron dentro del plazo.'
                : busquedaDemorada
                  ? 'Probá con la referencia del comprobante, el nombre o los últimos números del teléfono.'
                  : ocultarEntregadas && (todas?.length ?? 0) > 0
                    ? 'Todo lo de esta semana ya se entregó. Lo ves en el botón Entregadas.'
                    : 'Cuando recibas la primera bolsa de ropa, la vas a ver acá.'
            }
            accion={
              !soloOlvidadas && (
                <Link to="/" className="btn-primary">
                  <IconoRecibir size={19} />
                  Recibir ropa
                </Link>
              )
            }
          />
        )}

        {ordenes && ordenes.length > 0 && <TablaOrdenes ordenes={ordenes} />}
      </div>
    </>
  );
}

/* ── Historial de admin ───────────────────────────────────────────────────── */

const ESTADOS_ADMIN: { valor: EstadoOrden | 'todos'; texto: string }[] = [
  { valor: 'todos', texto: 'Todas' },
  { valor: 'recibido', texto: 'Sin empezar' },
  { valor: 'listo', texto: 'Listas' },
  { valor: 'entregado', texto: 'Entregadas' },
  { valor: 'anulado', texto: 'Anuladas' },
];
const SERVICIOS = Object.keys(NOMBRE_SERVICIO) as ServicioOrden[];
const TIPOS: { valor: TipoCliente; texto: string }[] = [
  { valor: 'particular', texto: 'Particulares' },
  { valor: 'empresa', texto: 'Empresas' },
];
const PAGOS: { valor: 'debe' | 'pagado'; texto: string }[] = [
  { valor: 'debe', texto: 'Deben plata' },
  { valor: 'pagado', texto: 'Pagadas' },
];

type Periodo = 'hoy' | 'este-mes' | 'mes-pasado';

/** Desde y hasta de un atajo de período, como `aaaa-mm-dd`. */
function rangoDe(periodo: Periodo): { desde: string; hasta: string } {
  if (periodo === 'hoy') {
    const hoy = aValorInput(new Date());
    return { desde: hoy, hasta: hoy };
  }
  const base = periodo === 'este-mes' ? new Date() : subMonths(new Date(), 1);
  return { desde: aValorInput(startOfMonth(base)), hasta: aValorInput(endOfMonth(base)) };
}

const esFecha = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Lee un parámetro de la URL solo si es uno de los valores válidos. */
function elegido<T extends string>(valor: string | null, validos: readonly T[]): T | null {
  return valor && (validos as readonly string[]).includes(valor) ? (valor as T) : null;
}

/**
 * Todas las órdenes, de cualquier fecha. Los filtros viven en la URL, como
 * en el resto de Órdenes: F5, "atrás" o un link guardado los conservan. La
 * página también, así volver desde el detalle de una orden deja al admin
 * donde estaba.
 */
function HistorialAdmin() {
  const [parametros, setParametros] = useSearchParams();

  const filtros: FiltrosHistorial = {
    busqueda: parametros.get('q') ?? '',
    estado: elegido(parametros.get('estado'), ESTADOS_ADMIN.map((e) => e.valor)) ?? 'todos',
    desde: esFecha(parametros.get('desde')) ? parametros.get('desde')! : '',
    hasta: esFecha(parametros.get('hasta')) ? parametros.get('hasta')! : '',
    servicio: elegido(parametros.get('servicio'), SERVICIOS),
    tipoCliente: elegido(parametros.get('cliente'), TIPOS.map((t) => t.valor)),
    pago: elegido(parametros.get('pago'), PAGOS.map((p) => p.valor)),
    orden: parametros.get('orden') === 'viejas' ? 'viejas' : 'nuevas',
    pagina: Math.max(1, Number.parseInt(parametros.get('pagina') ?? '1', 10) || 1),
  };

  /** Cambia parámetros y deja los demás. Cualquier filtro nuevo vuelve a la página 1. */
  const fijar = (cambios: Record<string, string | null>) => {
    const nuevos = new URLSearchParams(parametros);
    if (!('pagina' in cambios)) nuevos.delete('pagina');
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor) nuevos.set(clave, valor);
      else nuevos.delete(clave);
    }
    if (nuevos.get('estado') === 'todos') nuevos.delete('estado');
    if (nuevos.get('orden') === 'nuevas') nuevos.delete('orden');
    if (nuevos.get('pagina') === '1') nuevos.delete('pagina');
    setParametros(nuevos, { replace: true });
  };

  // La búsqueda se escribe en un estado y pasa a la URL ya demorada.
  const [busqueda, setBusqueda] = useState(filtros.busqueda);
  const busquedaDemorada = useDebounce(busqueda, 300);
  useEffect(() => {
    if (busquedaDemorada.trim() !== filtros.busqueda) fijar({ q: busquedaDemorada.trim() || null });
  }, [busquedaDemorada]);

  const { data, isPending, isFetching, error, refetch } = useHistorialOrdenes(filtros);
  const { data: resumen } = useResumenPendientes();

  const periodo = (['hoy', 'este-mes', 'mes-pasado'] as Periodo[]).find((p) => {
    const r = rangoDe(p);
    return r.desde === filtros.desde && r.hasta === filtros.hasta;
  });

  // Cuántos filtros de "Más filtros" están puestos, para el botón.
  const extrasActivos =
    (filtros.desde || filtros.hasta ? 1 : 0) +
    (filtros.servicio ? 1 : 0) +
    (filtros.tipoCliente ? 1 : 0) +
    (filtros.pago ? 1 : 0) +
    (filtros.orden !== 'nuevas' ? 1 : 0);
  const [masFiltros, setMasFiltros] = useState(extrasActivos > 0);
  const hayFiltros = extrasActivos > 0 || filtros.estado !== 'todos' || filtros.busqueda !== '';

  const limpiar = () => {
    setBusqueda('');
    setParametros({}, { replace: true });
  };

  const total = data?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const desdeFila = total === 0 ? 0 : (filtros.pagina - 1) * POR_PAGINA + 1;
  const hastaFila = Math.min(filtros.pagina * POR_PAGINA, total);
  const irA = (pagina: number) => {
    fijar({ pagina: String(pagina) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cuenta: Partial<Record<EstadoOrden | 'todos', number>> = {
    recibido: resumen?.recibido,
    listo: resumen?.listo,
  };

  return (
    <>
      <EncabezadoPagina
        titulo="Órdenes"
        detalle="Todas las órdenes, de cualquier fecha. Buscá un cliente o filtrá por estado, fecha, servicio o plata."
        acciones={
          <Link to="/" className="btn-primary btn-lg">
            <IconoRecibir size={19} />
            Recibir ropa
          </Link>
        }
      />

      <div className="panel">
        <div className="space-y-3 border-b border-brand-100 px-4 py-4">
          <div className="relative">
            <label className="sr-only" htmlFor="buscar-orden">
              Buscar orden
            </label>
            <IconoBuscar
              size={22}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="buscar-orden"
              type="search"
              autoFocus
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="EP-00001, nombre del cliente o teléfono…"
              className="field h-14 pl-12 text-lg"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ESTADOS_ADMIN.map(({ valor, texto }) => (
              <BotonFiltro
                key={valor}
                activo={filtros.estado === valor}
                onClick={() => fijar({ estado: valor })}
                cantidad={cuenta[valor]}
              >
                {texto}
              </BotonFiltro>
            ))}

            <button
              type="button"
              aria-expanded={masFiltros}
              aria-controls="mas-filtros"
              onClick={() => setMasFiltros((v) => !v)}
              className="btn-ghost min-h-[2.75rem] px-3 font-display text-[0.9375rem] sm:ml-auto"
            >
              {masFiltros ? <IconoMenos size={18} /> : <IconoMas size={18} />}
              Más filtros
              {extrasActivos > 0 && (
                <span className="tabular rounded-sharp bg-brand-800 px-1.5 py-0.5 text-xs font-bold text-white">
                  {extrasActivos}
                </span>
              )}
            </button>
          </div>

          {masFiltros && (
            <div
              id="mas-filtros"
              className="grid gap-px border border-brand-200 bg-brand-200 md:grid-cols-2"
            >
              <Grupo titulo="¿Cuándo entró?">
                <div className="flex flex-wrap gap-2">
                  <BotonFiltro
                    activo={!filtros.desde && !filtros.hasta}
                    onClick={() => fijar({ desde: null, hasta: null })}
                  >
                    Cualquier fecha
                  </BotonFiltro>
                  <BotonFiltro activo={periodo === 'hoy'} onClick={() => fijar(rangoDe('hoy'))}>
                    Hoy
                  </BotonFiltro>
                  <BotonFiltro activo={periodo === 'este-mes'} onClick={() => fijar(rangoDe('este-mes'))}>
                    Este mes
                  </BotonFiltro>
                  <BotonFiltro activo={periodo === 'mes-pasado'} onClick={() => fijar(rangoDe('mes-pasado'))}>
                    El mes pasado
                  </BotonFiltro>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label className="label" htmlFor="filtro-desde">
                      Desde
                    </label>
                    <input
                      id="filtro-desde"
                      type="date"
                      className="field tabular"
                      value={filtros.desde}
                      max={filtros.hasta || undefined}
                      onChange={(e) => fijar({ desde: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="filtro-hasta">
                      Hasta
                    </label>
                    <input
                      id="filtro-hasta"
                      type="date"
                      className="field tabular"
                      value={filtros.hasta}
                      min={filtros.desde || undefined}
                      onChange={(e) => fijar({ hasta: e.target.value })}
                    />
                  </div>
                </div>
              </Grupo>

              <Grupo titulo="¿Qué se le hizo?">
                <div className="flex flex-wrap gap-2">
                  <BotonFiltro activo={!filtros.servicio} onClick={() => fijar({ servicio: null })}>
                    Cualquier servicio
                  </BotonFiltro>
                  {SERVICIOS.map((s) => (
                    <BotonFiltro
                      key={s}
                      activo={filtros.servicio === s}
                      onClick={() => fijar({ servicio: filtros.servicio === s ? null : s })}
                    >
                      {NOMBRE_SERVICIO[s]}
                    </BotonFiltro>
                  ))}
                </div>
              </Grupo>

              <Grupo titulo="¿De quién es?">
                <div className="flex flex-wrap gap-2">
                  <BotonFiltro activo={!filtros.tipoCliente} onClick={() => fijar({ cliente: null })}>
                    Cualquier cliente
                  </BotonFiltro>
                  {TIPOS.map((t) => (
                    <BotonFiltro
                      key={t.valor}
                      activo={filtros.tipoCliente === t.valor}
                      onClick={() =>
                        fijar({ cliente: filtros.tipoCliente === t.valor ? null : t.valor })
                      }
                    >
                      {t.texto}
                    </BotonFiltro>
                  ))}
                </div>
              </Grupo>

              <Grupo titulo="¿Cómo está la plata?">
                <div className="flex flex-wrap gap-2">
                  <BotonFiltro activo={!filtros.pago} onClick={() => fijar({ pago: null })}>
                    Da igual
                  </BotonFiltro>
                  {PAGOS.map((p) => (
                    <BotonFiltro
                      key={p.valor}
                      activo={filtros.pago === p.valor}
                      onClick={() => fijar({ pago: filtros.pago === p.valor ? null : p.valor })}
                    >
                      {p.texto}
                    </BotonFiltro>
                  ))}
                </div>
              </Grupo>

              <div className="md:col-span-2">
                <Grupo titulo="Ordenar">
                  <div className="flex flex-wrap gap-2">
                    <BotonFiltro activo={filtros.orden === 'nuevas'} onClick={() => fijar({ orden: 'nuevas' })}>
                      Más nuevas primero
                    </BotonFiltro>
                    <BotonFiltro activo={filtros.orden === 'viejas'} onClick={() => fijar({ orden: 'viejas' })}>
                      Más viejas primero
                    </BotonFiltro>
                  </div>
                </Grupo>
              </div>
            </div>
          )}

          {hayFiltros && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.9375rem] text-slate-600">
              {data && (
                <span className="tabular">{total === 1 ? '1 orden' : `${total} órdenes`}</span>
              )}
              <button type="button" className="btn-ghost px-3 text-sm sm:ml-auto" onClick={limpiar}>
                <IconoX size={16} />
                Sacar los filtros
              </button>
            </div>
          )}
        </div>

        {isPending && <BloqueCargando texto="Buscando órdenes…" />}

        {error ? (
          <EstadoError mensaje={mensajeDeError(error)} onReintentar={() => void refetch()} />
        ) : null}

        {data && data.filas.length === 0 && (
          <EstadoVacio
            titulo={hayFiltros ? 'No hay órdenes con esos filtros' : 'Todavía no hay órdenes'}
            detalle={
              hayFiltros
                ? 'Probá con otra búsqueda o sacá algún filtro.'
                : 'Cuando recibas la primera bolsa de ropa, la vas a ver acá.'
            }
          />
        )}

        {data && data.filas.length > 0 && (
          <div className={isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <TablaOrdenes ordenes={data.filas} conIngreso />

            <nav
              aria-label="Páginas"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-100 px-4 py-3"
            >
              <span className="tabular text-[0.9375rem] text-slate-600">
                {desdeFila}–{hastaFila} de {total}
              </span>
              {paginas > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={filtros.pagina <= 1}
                    onClick={() => irA(filtros.pagina - 1)}
                  >
                    Anterior
                  </button>
                  <span className="tabular px-2 font-display text-[0.9375rem] font-semibold text-brand-800">
                    Página {filtros.pagina} de {paginas}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={filtros.pagina >= paginas}
                    onClick={() => irA(filtros.pagina + 1)}
                  >
                    Siguiente
                  </button>
                </div>
              )}
            </nav>
          </div>
        )}
      </div>
    </>
  );
}

/* ── Tabla ────────────────────────────────────────────────────────────────── */

/** Filas clicables enteras. `conIngreso` suma la fecha en que entró: en el archivo es lo que ubica. */
function TablaOrdenes({ ordenes, conIngreso = false }: { ordenes: OrdenVista[]; conIngreso?: boolean }) {
  const navigate = useNavigate();
  const esOlvidada = (fechaRetiro: string) => (diasDesde(fechaRetiro) ?? 0) > DIAS_SIN_RETIRAR;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="encabezado-tabla">
            <th>Comprobante</th>
            <th>Cliente</th>
            <th>Recibido</th>
            <th>Servicio</th>
            <th>Retiro</th>
            <th className="text-right">Monto</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-100">
          {ordenes.map((o) => {
            const atrasada = o.estado === 'listo' && esOlvidada(o.fecha_retiro_estimada);

            return (
              <tr key={o.id} onClick={() => navigate(`/ordenes/${o.ref}`)} className="fila">
                <td className="celda">
                  <span className="font-mono text-[1.0625rem] font-bold text-brand-800">
                    {o.ref}
                  </span>
                  {conIngreso && (
                    <span className="tabular block text-sm text-slate-500">
                      entró {fecha(o.fecha_ingreso)}
                    </span>
                  )}
                </td>

                <td className="celda">
                  <span className="block font-display text-[1.0625rem] font-semibold leading-tight text-ink">
                    {o.cliente_nombre}
                  </span>
                  <span className="tabular text-sm text-slate-500">
                    {o.cliente_telefono ? formatearTelefono(o.cliente_telefono) : 'Sin teléfono'}
                  </span>
                </td>

                <td className="celda tabular text-slate-700">{o.cantidad_prendas}</td>

                <td className="celda text-slate-700">
                  {NOMBRE_SERVICIO[o.servicio]}
                  {o.envio && (
                    <span className="block text-sm text-brand-600">+ envío</span>
                  )}
                </td>

                <td className="celda">
                  <span className="tabular text-slate-700">
                    {fecha(o.fecha_retiro_estimada)}
                  </span>
                  {atrasada && (
                    <span className="mt-0.5 flex items-center gap-1 text-sm font-semibold text-aviso">
                      <IconoAlerta size={14} className="shrink-0" />
                      sin retirar
                    </span>
                  )}
                </td>

                <td className="celda text-right">
                  {o.monto === null ? (
                    <span className="text-slate-400">—</span>
                  ) : (
                    <>
                      <span className="tabular font-display text-[1.0625rem] font-semibold text-ink">
                        {moneda(o.total)}
                      </span>
                      {o.saldo > 0 && o.estado !== 'anulado' && (
                        <span className="tabular block text-sm font-semibold text-aviso">
                          debe {moneda(o.saldo)}
                        </span>
                      )}
                    </>
                  )}
                </td>

                <td className="celda">
                  <ChipEstado estado={o.estado} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
