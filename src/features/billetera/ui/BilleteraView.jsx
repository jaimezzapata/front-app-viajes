import React, { useState, useMemo } from 'react';
import {
  Wallet,
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
  Tag,
  Calendar,
  CheckCircle,
  Clock,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  Coins,
  RefreshCw,
  CreditCard,
  Users,
  User,
  Edit2,
  Trash2,
  Search,
  Filter,
  RotateCcw,
  ArrowUpDown
} from 'lucide-react';
import { toast } from 'sonner';
import WatermarkIcon from '../../../components/WatermarkIcon';
import {
  CURRENCY_MAP,
  formatCurrencyDisplay,
  getOtherCurrenciesConversions,
  getCurrenciesForTrip,
  syncLiveCurrencyRates,
  getLiveRatesInfo
} from '../../../utils/currencies';
import { cleanCountryText } from '../../../utils/countries';

function getGastoRegistrationTimestamp(g) {
  if (!g) return 0;
  const rawCreated = g.createdAt || g.timestampReal;
  if (rawCreated) {
    const t = new Date(rawCreated).getTime();
    if (!isNaN(t)) return t;
  }
  const idMatch = typeof g.id === 'string' ? g.id.match(/(\d{13})/) : null;
  if (idMatch) return Number(idMatch[1]);
  if (g.fechaGasto) {
    const fg = new Date(g.fechaGasto).getTime();
    if (!isNaN(fg)) return fg;
  }
  return 0;
}

export function BilleteraView({
  activeViaje,
  gastos = [],
  onAddGasto,
  onEditGasto,
  onDeleteGasto,
  onOpenNuevoViaje,
  monedaBase = 'COP'
}) {
  const [expandedGastoId, setExpandedGastoId] = useState(null);
  const [showAllConversionsGlobal, setShowAllConversionsGlobal] = useState(false);
  const [ratesInfo, setRatesInfo] = useState(getLiveRatesInfo());
  const [syncingRates, setSyncingRates] = useState(false);

  // Filtros y ordenamiento (por defecto: último registrado primero)
  const [searchText, setSearchText] = useState('');
  const [selectedCategoria, setSelectedCategoria] = useState('todas');
  const [selectedTipo, setSelectedTipo] = useState('todos'); // todos | adelantado | en_ruta | en_ppto | fuera_ppto | ingresos | grupal
  const [selectedTC, setSelectedTC] = useState('todas');
  const [sortBy, setSortBy] = useState('registro_desc'); // registro_desc | fecha_desc | monto_desc | monto_asc
  const [showFilters, setShowFilters] = useState(false);

  const availableCategorias = useMemo(() => {
    const set = new Set();
    (gastos || []).forEach((g) => {
      if (g.categoria) set.add(g.categoria.toLowerCase());
    });
    return Array.from(set).sort();
  }, [gastos]);

  const availableTCs = useMemo(() => {
    const set = new Set();
    (gastos || []).forEach((g) => {
      if (g.tarjetaCredito && g.tarjetaCredito.trim()) set.add(g.tarjetaCredito.trim());
    });
    return Array.from(set).sort();
  }, [gastos]);

  const filteredAndSortedGastos = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = (gastos || []).filter((g) => {
      const cat = (g.categoria || 'otros').toLowerCase();
      if (selectedCategoria !== 'todas' && cat !== selectedCategoria) return false;

      if (selectedTipo === 'adelantado' && !g.pagadoAdelantado) return false;
      if (selectedTipo === 'en_ruta' && g.pagadoAdelantado) return false;
      if (selectedTipo === 'en_ppto' && (g.noComputar || g.esIngreso)) return false;
      if (selectedTipo === 'fuera_ppto' && !g.noComputar) return false;
      if (selectedTipo === 'ingresos' && !g.esIngreso) return false;
      if (selectedTipo === 'grupal' && !(Number(g.cantidadPersonas) > 1)) return false;

      if (selectedTC !== 'todas') {
        if (selectedTC === '__sin_tc__') {
          if (g.tarjetaCredito && g.tarjetaCredito.trim()) return false;
        } else if ((g.tarjetaCredito || '').trim().toLowerCase() !== selectedTC.toLowerCase()) {
          return false;
        }
      }

      if (q) {
        const hay = `${g.concepto || ''} ${g.categoria || ''} ${g.tarjetaCredito || ''} ${g.monedaOriginal || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'fecha_desc') {
        return new Date(b.fechaGasto || 0).getTime() - new Date(a.fechaGasto || 0).getTime();
      }
      if (sortBy === 'monto_desc') {
        return (Number(b.montoCOP) || 0) - (Number(a.montoCOP) || 0);
      }
      if (sortBy === 'monto_asc') {
        return (Number(a.montoCOP) || 0) - (Number(b.montoCOP) || 0);
      }
      // Por defecto: lo último registrado primero
      const diffReg = getGastoRegistrationTimestamp(b) - getGastoRegistrationTimestamp(a);
      if (diffReg !== 0) return diffReg;
      return new Date(b.fechaGasto || 0).getTime() - new Date(a.fechaGasto || 0).getTime();
    });
  }, [gastos, searchText, selectedCategoria, selectedTipo, selectedTC, sortBy]);

  const activeFiltersCount = [
    searchText.trim() !== '',
    selectedCategoria !== 'todas',
    selectedTipo !== 'todos',
    selectedTC !== 'todas'
  ].filter(Boolean).length;

  const filteredTotalCOP = useMemo(
    () => filteredAndSortedGastos.reduce((acc, g) => acc + (g.esIngreso ? -(Number(g.montoCOP) || 0) : (Number(g.montoCOP) || 0)), 0),
    [filteredAndSortedGastos]
  );

  const clearFilters = () => {
    setSearchText('');
    setSelectedCategoria('todas');
    setSelectedTipo('todos');
    setSelectedTC('todas');
  };

  React.useEffect(() => {
    syncLiveCurrencyRates().then(setRatesInfo);
    const handleUpdate = (e) => {
      if (e.detail) setRatesInfo(e.detail);
    };
    window.addEventListener('currency-rates-updated', handleUpdate);
    return () => window.removeEventListener('currency-rates-updated', handleUpdate);
  }, []);

  const handleSyncRates = async () => {
    setSyncingRates(true);
    try {
      const updated = await syncLiveCurrencyRates();
      setRatesInfo(updated);
      if (updated && (updated.source === 'backend-api' || updated.source === 'open-er-api' || updated.source === 'exchangerate-api')) {
        toast.success('Tasas de cambio actualizadas en tiempo real');
      } else {
        toast.info('Operando con tasas de referencia locales');
      }
    } catch {
      toast.info('Operando con tasas de referencia');
    } finally {
      setSyncingRates(false);
    }
  };
  if (!activeViaje) {
    return (
      <div className="relative min-h-[calc(100vh-140px)] pb-24 md:pb-8">
        <WatermarkIcon icon={Wallet} className="w-80 h-80 top-4 right-2" opacity="opacity-[0.03]" color="text-[#00FF85]" />
        <div className="flex items-center gap-2 mb-6 relative z-10">
          <span className="w-2.5 h-2.5 bg-[#00FF85] rounded-sm" />
          <h2 className="text-xl font-bold tracking-tight text-[#F1F5F9] m-0 uppercase">Billetera</h2>
        </div>
        <div className="p-12 rounded-xl bg-[#0E121B] border border-dashed border-[#1C2436] text-center relative z-10">
          <Wallet className="w-12 h-12 text-[#8492A6] mx-auto mb-3 opacity-40" />
          <h3 className="text-base font-bold text-[#F1F5F9] m-0">No hay viajes registrados</h3>
          <p className="text-xs text-[#8492A6] mt-1 max-w-sm mx-auto">
            Para registrar gastos en multidivisa y costos en ruta, primero debes crear un viaje en la base de datos.
          </p>
          {onOpenNuevoViaje && (
            <button
              onClick={onOpenNuevoViaje}
              className="mt-4 px-4 py-2 bg-[#00FF85] text-[#080A0F] font-bold text-xs uppercase tracking-wider rounded-lg hover:opacity-90 transition-opacity cursor-pointer"
            >
              + Crear Primer Viaje
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-[calc(100vh-140px)] pb-24 md:pb-8 w-full max-w-full overflow-hidden">
      {/* Marca de agua sólida */}
      <WatermarkIcon icon={Wallet} className="w-80 h-80 top-4 right-2 pointer-events-none" opacity="opacity-[0.03]" color="text-[#00FF85]" />

      {/* Header - Mobile First */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-6 relative z-10">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="w-2 h-2 rounded-full bg-[#00FF85] shrink-0" />
            <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-[#F1F5F9] m-0">
              Billetera
            </h2>
            {activeViaje?.destino && (
              <span className="text-xs sm:text-sm font-semibold text-[#00FF85] bg-[#00FF85]/10 border border-[#00FF85]/20 px-2 py-0.5 rounded-md truncate max-w-[200px] sm:max-w-md">
                {cleanCountryText(activeViaje.destino)}
              </span>
            )}
          </div>
          <p className="hidden sm:block text-xs text-[#8492A6] m-0">
            Registro ágil en <strong>COP, EUR, KRW, JPY, AED</strong> con conversión automática instantánea.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {/* Botón sincronizar tasas de la API */}
          <button
            onClick={handleSyncRates}
            disabled={syncingRates}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold bg-[#151B27] border border-[#1C2436] hover:border-[#00FF85]/40 text-[#8492A6] hover:text-[#00FF85] transition-all cursor-pointer"
            title="Sincronizar tipos de cambio en tiempo real desde la API"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingRates ? 'animate-spin text-[#00FF85]' : 'text-[#00FF85]'}`} />
            <span>{syncingRates ? 'Actualizando API...' : 'Tasas API en Vivo'}</span>
          </button>

          {gastos.length > 0 && (
            <button
              onClick={() => setShowAllConversionsGlobal(!showAllConversionsGlobal)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                showAllConversionsGlobal
                  ? 'bg-[#00E5FF]/20 border-[#00E5FF] text-[#00E5FF]'
                  : 'bg-[#151B27] border-[#1C2436] text-[#8492A6] hover:text-[#F1F5F9]'
              }`}
              title="Mostrar u ocultar conversiones de todas las monedas del viaje"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>{showAllConversionsGlobal ? 'Ocultar Multidivisas' : 'Ver Todas las Divisas'}</span>
            </button>
          )}

          <button
            onClick={onAddGasto}
            className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#00FF85] text-[#080A0F] font-bold text-xs uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            <span>Registrar Gasto</span>
          </button>
        </div>
      </div>

      {/* Barra de Búsqueda, Ordenamiento y Filtros por Tipo */}
      {gastos.length > 0 && (
        <div className="p-3 sm:p-3.5 rounded-xl bg-[#0E121B] border border-[#1C2436] mb-4 relative z-10 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#8492A6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar gasto, tarjeta, moneda..."
                className="w-full bg-[#151B27] border border-[#1C2436] focus:border-[#00FF85] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#8492A6] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 bg-[#151B27] border border-[#1C2436] rounded-lg px-2 py-1">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#00E5FF] shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-[#F1F5F9] focus:outline-none cursor-pointer"
                >
                  <option value="registro_desc">Últimos registrados</option>
                  <option value="fecha_desc">Fecha de compra</option>
                  <option value="monto_desc">Mayor valor (COP)</option>
                  <option value="monto_asc">Menor valor (COP)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center gap-1.5 ${
                  showFilters || activeFiltersCount > 0
                    ? 'bg-[#00E5FF]/15 border-[#00E5FF]/40 text-[#00E5FF]'
                    : 'bg-[#151B27] border-[#1C2436] text-[#8492A6] hover:text-[#F1F5F9]'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Filtros</span>
                {activeFiltersCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#00E5FF] text-[#080A0F] text-[10px]">
                    {activeFiltersCount}
                  </span>
                )}
              </button>

              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-2 py-1.5 rounded-lg bg-[#FF2E55]/10 border border-[#FF2E55]/30 text-[#FF2E55] text-xs font-bold cursor-pointer flex items-center gap-1"
                  title="Limpiar filtros"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {showFilters && (
            <div className="pt-2.5 border-t border-[#1C2436] grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#8492A6] mb-1">
                  Categoría
                </label>
                <select
                  value={selectedCategoria}
                  onChange={(e) => setSelectedCategoria(e.target.value)}
                  className="w-full bg-[#151B27] border border-[#1C2436] rounded-lg px-2.5 py-1.5 text-xs text-[#F1F5F9] cursor-pointer"
                >
                  <option value="todas">Todas las categorías</option>
                  {availableCategorias.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat === 'impuestos' ? 'Impuestos / Permisos' : cat.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#8492A6] mb-1">
                  Tipo / Modalidad
                </label>
                <select
                  value={selectedTipo}
                  onChange={(e) => setSelectedTipo(e.target.value)}
                  className="w-full bg-[#151B27] border border-[#1C2436] rounded-lg px-2.5 py-1.5 text-xs text-[#F1F5F9] cursor-pointer"
                >
                  <option value="todos">Todos los tipos</option>
                  <option value="adelantado">Pre-Viaje (Adelantado)</option>
                  <option value="en_ruta">En Ruta (Destino)</option>
                  <option value="en_ppto">Incluidos en Presupuesto</option>
                  <option value="fuera_ppto">Fuera de Presupuesto</option>
                  <option value="grupal">Grupales (2+ personas)</option>
                  <option value="ingresos">Reembolsos / Tax-Free</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#8492A6] mb-1">
                  Tarjeta / Medio
                </label>
                <select
                  value={selectedTC}
                  onChange={(e) => setSelectedTC(e.target.value)}
                  className="w-full bg-[#151B27] border border-[#1C2436] rounded-lg px-2.5 py-1.5 text-xs text-[#F1F5F9] cursor-pointer"
                >
                  <option value="todas">Todos los medios</option>
                  <option value="__sin_tc__">Efectivo / Sin TC</option>
                  {availableTCs.map((tc) => (
                    <option key={tc} value={tc}>
                      {tc}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-[#8492A6] pt-1">
            <span>
              Mostrando <strong className="text-[#F1F5F9]">{filteredAndSortedGastos.length}</strong> de{' '}
              <strong className="text-[#F1F5F9]">{gastos.length}</strong> registros
            </span>
            <span className="font-mono">
              Total selección:{' '}
              <strong className="text-[#00FF85]">
                $ {Math.round(filteredTotalCOP).toLocaleString('es-CO')} COP
              </strong>
            </span>
          </div>
        </div>
      )}

      {/* Lista de Transacciones */}
      {gastos.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#0E121B] border border-[#1C2436] text-center relative z-10">
          <Wallet className="w-10 h-10 text-[#8492A6] mx-auto mb-3 opacity-40" />
          <p className="text-sm font-semibold text-[#F1F5F9]">No hay gastos registrados aún</p>
          <p className="text-xs text-[#8492A6] mt-1">Usa el botón para añadir consumos en cualquiera de las monedas de la ruta.</p>
        </div>
      ) : filteredAndSortedGastos.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#0E121B] border border-dashed border-[#1C2436] text-center relative z-10 space-y-2">
          <Filter className="w-8 h-8 text-[#8492A6] mx-auto opacity-40" />
          <p className="text-sm font-semibold text-[#F1F5F9] m-0">No hay gastos que coincidan con los filtros</p>
          <button
            type="button"
            onClick={clearFilters}
            className="px-3 py-1.5 rounded-lg bg-[#151B27] border border-[#1C2436] text-xs font-bold text-[#00E5FF] cursor-pointer"
          >
            Limpiar filtros
          </button>
        </div>
      ) : (
        <div className="space-y-3 relative z-10">
          {filteredAndSortedGastos.map((g) => {
            const isIngreso = g.esIngreso;
            const isAdelantado = g.pagadoAdelantado;
            const isTerceros = g.noComputar;
            const currMeta = CURRENCY_MAP[(g.monedaOriginal || 'COP').toUpperCase()] || {};
            const isExpanded = showAllConversionsGlobal || expandedGastoId === g.id;
            const routeCurrencies = activeViaje ? getCurrenciesForTrip(activeViaje) : null;
            const otherConversions = getOtherCurrenciesConversions(g.montoOriginal, g.monedaOriginal, routeCurrencies);

            return (
              <div
                key={g.id}
                className="relative p-4 rounded-xl bg-[#0E121B] border border-[#1C2436] hover:border-[#00FF85]/30 transition-all overflow-hidden flex flex-col gap-3"
              >
                <WatermarkIcon icon={Tag} className="w-24 h-24 -bottom-4 -right-4" opacity="opacity-[0.02]" color="text-[#00FF85]" />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative z-10">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                        isIngreso
                          ? 'bg-[#00FF85]/10 border-[#00FF85] text-[#00FF85]'
                          : 'bg-[#151B27] border-[#1C2436] text-[#F1F5F9]'
                      }`}
                    >
                      {isIngreso ? (
                        <ArrowDownLeft className="w-4 h-4" strokeWidth={2.5} />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" strokeWidth={2.5} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[#F1F5F9] m-0 truncate">{g.concepto}</h4>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                            (g.categoria || '').toLowerCase() === 'impuestos'
                              ? 'text-[#FFE500] bg-[#FFE500]/10 border-[#FFE500]/30'
                              : 'text-[#8492A6] bg-[#151B27] border-[#1C2436]'
                          }`}
                        >
                          {(g.categoria || '').toLowerCase() === 'impuestos'
                            ? '🪪 Impuestos / Permisos (K-ETA, ETIAS)'
                            : g.categoria}
                        </span>
                        <span className="text-[11px] text-[#8492A6] flex items-center gap-1" title="Fecha de la compra o evento">
                          <Calendar className="w-3 h-3 text-[#8492A6]" />
                          Compra: {new Date(g.fechaGasto).toLocaleDateString('es-CO')}
                        </span>
                        {(() => {
                          const regTs = getGastoRegistrationTimestamp(g);
                          if (!regTs) return null;
                          const regDate = new Date(regTs);
                          return (
                            <span
                              className="text-[11px] text-[#00E5FF] bg-[#00E5FF]/10 border border-[#00E5FF]/20 px-1.5 py-0.5 rounded flex items-center gap-1 font-mono"
                              title="Fecha y hora exacta en que se registró este gasto en la app"
                            >
                              <Clock className="w-3 h-3 shrink-0" />
                              Registrado:{' '}
                              {regDate.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}{' '}
                              {regDate.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false })}
                            </span>
                          );
                        })()}
                        {/* Indicador de divisa original */}
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00E5FF] bg-[#00E5FF]/10 px-2 py-0.5 rounded border border-[#00E5FF]/20">
                          <span>{currMeta.flag || '💱'}</span>
                          <span>{g.monedaOriginal}</span>
                        </span>
                      </div>

                      {/* Chips de reglas de negocio especiales (RF 3.2) */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {Number(g.cantidadPersonas) > 1 && (
                          <span className="text-[10px] font-bold text-[#00E5FF] bg-[#00E5FF]/15 border border-[#00E5FF]/40 px-1.5 py-0.2 rounded inline-flex items-center gap-1">
                            <Users className="w-2.5 h-2.5 text-[#00E5FF]" />
                            <span>Para {g.cantidadPersonas} Personas</span>
                          </span>
                        )}
                        {g.tarjetaCredito && (
                          <span className="text-[10px] font-bold text-[#00E5FF] bg-[#00E5FF]/10 border border-[#00E5FF]/30 px-1.5 py-0.2 rounded inline-flex items-center gap-1">
                            <CreditCard className="w-2.5 h-2.5 text-[#00E5FF]" />
                            <span>{g.tarjetaCredito}</span>
                          </span>
                        )}
                        {isAdelantado && (
                          <span className="text-[10px] font-bold text-[#FFE500] bg-[#FFE500]/10 border border-[#FFE500]/30 px-1.5 py-0.2 rounded">
                            Costo Hundido (Adelantado)
                          </span>
                        )}
                        {isTerceros && (
                          <span className="text-[10px] font-bold text-[#B55FE6] bg-[#B55FE6]/10 border border-[#B55FE6]/30 px-1.5 py-0.2 rounded">
                            {g.eventoId || g.categoria === 'transporte' || g.categoria === 'alojamiento' ? 'Fuera de Presupuesto' : 'Encargo (No Computa)'}
                          </span>
                        )}
                        {isIngreso && (
                          <span className="text-[10px] font-bold text-[#00FF85] bg-[#00FF85]/10 border border-[#00FF85]/30 px-1.5 py-0.2 rounded">
                            Reembolso / Tax-Free
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Resumen Monetario y Botón de Conversión */}
                  <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 border-[#1C2436]">
                    <div>
                      {/* Moneda Original Registrada */}
                      <p className="text-base font-extrabold text-[#F1F5F9] m-0 text-left sm:text-right">
                        {isIngreso ? '+' : ''}{formatCurrencyDisplay(g.costoTotal || g.montoOriginal, g.monedaOriginal, true)}
                        {Number(g.cantidadPersonas) > 1 && (
                          <span className="ml-1.5 text-[10px] font-bold text-[#FFE500] bg-[#FFE500]/10 border border-[#FFE500]/30 px-1.5 py-0.5 rounded align-middle">
                            Total {g.cantidadPersonas}p
                          </span>
                        )}
                      </p>
                      {/* Equivalencia en Pesos Colombianos */}
                      <p className="text-xs font-semibold text-[#00FF85] m-0 mt-0.5 text-left sm:text-right">
                        ≈ $ {Math.round(g.montoTotalCOP || g.montoCOP || 0).toLocaleString()} COP
                      </p>
                      {Number(g.cantidadPersonas) > 1 && (
                        <p className="text-[11px] font-bold text-[#00E5FF] m-0 mt-0.5 text-left sm:text-right flex items-center sm:justify-end gap-1">
                          <User className="w-3 h-3 text-[#00E5FF]" />
                          <span>
                            {(g.categoria || '').toLowerCase() === 'alojamiento'
                              ? `Habitación (1 o ${g.cantidadPersonas}p): $ ${Math.round(g.montoTotalCOP || g.montoCOP || 0).toLocaleString('es-CO')} COP (mismo valor)`
                              : `Por persona (50%): $ ${Math.round(g.montoPorPersonaCOP || ((g.montoCOP || 0) / Number(g.cantidadPersonas))).toLocaleString('es-CO')} COP c/u`}
                          </span>
                        </p>
                      )}
                      {/* Tasa exacta congelada en el momento de la compra */}
                      {g.tasaCambioFecha && (g.monedaOriginal || '').toUpperCase() !== 'COP' && (
                        <p className="text-[10px] text-[#8492A6] m-0 text-left sm:text-right" title="Tasa de cambio capturada en el momento de la compra">
                          Tasa: 1 {g.monedaOriginal} = ${Number(g.tasaCambioFecha).toLocaleString('es-CO', { minimumFractionDigits: (g.monedaOriginal || '').toUpperCase() === 'JPY' || (g.monedaOriginal || '').toUpperCase() === 'KRW' ? 4 : 2, maximumFractionDigits: 4 })} COP
                        </p>
                      )}
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap sm:justify-end">
                      {onEditGasto && (
                        <button
                          type="button"
                          onClick={() => onEditGasto(g)}
                          title="Editar este gasto"
                          className="flex items-center gap-1 text-[11px] font-bold text-[#00FF85] hover:bg-[#00FF85]/15 cursor-pointer bg-[#151B27] px-2.5 py-1 rounded border border-[#00FF85]/30 transition-colors"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Editar</span>
                        </button>
                      )}
                      {onDeleteGasto && (
                        <button
                          type="button"
                          onClick={() => onDeleteGasto(g.id)}
                          title="Eliminar este gasto"
                          className="p-1 rounded bg-[#151B27] border border-[#1C2436] hover:border-[#FF2E55] text-[#8492A6] hover:text-[#FF2E55] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedGastoId(expandedGastoId === g.id ? null : g.id)}
                        className="flex items-center gap-1 text-[11px] font-semibold text-[#00E5FF] hover:underline cursor-pointer bg-[#151B27] px-2 py-1 rounded border border-[#1C2436]"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>{isExpanded ? 'Ocultar divisas' : 'Ver otras monedas'}</span>
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Panel expandible con las otras monedas del viaje */}
                {isExpanded && (
                  <div className="p-2.5 rounded-lg bg-[#151B27]/90 border border-[#1C2436] space-y-1.5 relative z-10 animate-in fade-in duration-200">
                    <span className="text-[10px] font-semibold text-[#8492A6] uppercase tracking-wider block">
                      Equivalencia en las monedas de la ruta:
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {otherConversions.map((conv) => (
                        <div
                          key={conv.code}
                          className="p-1.5 rounded bg-[#0E121B] border border-[#1C2436] flex flex-col"
                        >
                          <span className="text-[10px] text-[#8492A6] flex items-center gap-1">
                            <span>{conv.flag}</span>
                            <span className="font-bold text-[#F1F5F9]">{conv.code}</span>
                          </span>
                          <span className="text-xs font-bold text-[#00FF85] mt-0.5 truncate">
                            {conv.shortDisplay}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Botón flotante sutil en móvil (parte inferior derecha) */}
      <button
        type="button"
        onClick={onAddGasto}
        className="sm:hidden fixed bottom-20 right-4 z-40 w-12 h-12 rounded-full bg-[#00FF85]/90 hover:bg-[#00FF85] backdrop-blur-md text-[#080A0F] flex items-center justify-center shadow-lg ring-1 ring-black/10 active:scale-95 transition-all cursor-pointer"
        title="Registrar Gasto"
        aria-label="Registrar Gasto"
      >
        <Plus className="w-5 h-5" strokeWidth={2.5} />
      </button>
    </div>
  );
}

export default BilleteraView;
