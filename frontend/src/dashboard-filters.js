export function emptyFilters() {
  return {
    cliente: "",
    fecha: "",
    mes: "",
    vista: "all",
    dateFrom: "",
    dateTo: "",
  };
}

function normCliente(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

function inRange(fecha, from, to) {
  if (!fecha) return true;
  const f = String(fecha).slice(0, 10);
  if (from && f < from) return false;
  if (to && f > to) return false;
  return true;
}

export function filterProximos(list, filters) {
  const q = normCliente(filters.cliente);
  return (list || []).filter((row) => {
    const fecha = String(row.fecha_vencimiento || "").slice(0, 10);
    if (filters.fecha && fecha !== filters.fecha) return false;
    if (filters.mes && !fecha.startsWith(filters.mes)) return false;
    if (!inRange(fecha, filters.dateFrom, filters.dateTo)) return false;
    if (q && !normCliente(row.cliente_nombre).includes(q)) return false;
    return true;
  });
}

export function filterMora(list, filters) {
  const q = normCliente(filters.cliente);
  return (list || []).filter((row) => {
    if (filters.cliente && normCliente(row.cliente_nombre) !== normCliente(filters.cliente)) {
      if (q && !normCliente(row.cliente_nombre).includes(q)) return false;
    } else if (q && !normCliente(row.cliente_nombre).includes(q)) return false;
    if (filters.fecha || filters.mes || filters.dateFrom || filters.dateTo) {
      return false;
    }
    return true;
  });
}

export function filterAgenda(list, filters) {
  return (list || []).filter((row) => {
    const fecha = String(row.fecha || "").slice(0, 10);
    if (filters.fecha && fecha !== filters.fecha) return false;
    if (filters.mes && !fecha.startsWith(filters.mes)) return false;
    if (!inRange(fecha, filters.dateFrom, filters.dateTo)) return false;
    return true;
  });
}

export function filterTrend(list, filters) {
  if (!filters.mes) return list || [];
  return (list || []).filter((row) => row.mes === filters.mes);
}

export function computeKpis(data, filters) {
  const moraAll = data.clientes_en_mora ?? [];
  const proxAll = data.proximos_cobros ?? data.proximas_cuotas ?? [];
  let mora = filterMora(moraAll, filters);
  let prox = filterProximos(proxAll, filters);

  if (filters.vista === "mora") {
    prox = [];
  } else if (filters.vista === "proximos") {
    mora = [];
  }

  const recaudado = data.total_recuperado ?? 0;
  const pendiente = data.total_pendiente ?? 0;
  const totalVendido = data.total_vendido ?? recaudado + pendiente;
  const montoMora = mora.reduce((s, x) => s + (x.monto_mora || 0), 0);
  const montoProx = prox.reduce((s, x) => s + (x.monto || 0), 0);
  const total = recaudado + pendiente;
  const pctRec = total > 0 ? Math.round((recaudado / total) * 100) : 0;

  return {
    totalVendido,
    recaudado,
    pendiente,
    numVentas: data.num_ventas ?? 0,
    moraCount: mora.length,
    montoMora,
    proxCount: prox.length,
    montoProx,
    pctRec,
    mora,
    prox,
    agenda: filterAgenda(data.cobros_agenda ?? [], filters),
    trend: filters.mes ? filterTrend(data.tendencia_mensual ?? [], filters) : data.tendencia_mensual ?? [],
  };
}

export function filterChips(filters) {
  const chips = [];
  if (filters.cliente) chips.push({ key: "cliente", label: `Cliente: ${filters.cliente}` });
  if (filters.fecha) chips.push({ key: "fecha", label: `Fecha: ${filters.fecha}` });
  if (filters.mes) chips.push({ key: "mes", label: `Mes: ${filters.mes}` });
  if (filters.dateFrom || filters.dateTo) {
    chips.push({
      key: "range",
      label: `Rango: ${filters.dateFrom || "…"} → ${filters.dateTo || "…"}`,
    });
  }
  if (filters.vista === "mora") chips.push({ key: "vista", label: "Vista: mora" });
  if (filters.vista === "proximos") chips.push({ key: "vista", label: "Vista: próximos cobros" });
  return chips;
}

export function clearFilterKey(filters, key) {
  const next = { ...filters };
  if (key === "cliente") next.cliente = "";
  if (key === "fecha") next.fecha = "";
  if (key === "mes") next.mes = "";
  if (key === "range") {
    next.dateFrom = "";
    next.dateTo = "";
  }
  if (key === "vista") next.vista = "all";
  return next;
}