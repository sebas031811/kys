import { api } from "../api.js";
import { money, escHtml, tableScroll } from "../format.js";
import { wireDataTable } from "../table-tools.js";
import { state } from "../app-context.js";
import { el, accountBalanceClass } from "../dom.js";
import { disposeChartsIn, mountDashboardCharts, resizeChartsIn } from "../dashboard-charts.js";
import { emptyFilters, computeKpis, filterChips, clearFilterKey } from "../dashboard-filters.js";

function kpiCard(id, label, value, tone = "", hint = "") {
  return `<button type="button" class="dash-kpi dash-kpi--btn" data-kpi="${escAttr(id)}">
    <span class="dash-kpi__label muted">${escHtml(label)}</span>
    <span class="stat dash-kpi__value ${tone}" data-kpi-val="${escAttr(id)}">${value}</span>
    ${hint ? `<span class="dash-kpi__hint muted" data-kpi-hint="${escAttr(id)}">${hint}</span>` : ""}
  </button>`;
}

function escAttr(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function cobroRow(u) {
  const cuota = u.numero_cuota === 0 ? "Inicial" : `#${u.numero_cuota}`;
  const fecha = String(u.fecha_vencimiento || "").slice(0, 10);
  return `<tr data-cliente="${escAttr(u.cliente_nombre)}" data-fecha="${escAttr(fecha)}" data-mes="${escAttr(fecha.slice(0, 7))}" data-monto="${Number(u.monto) || 0}"><td>${escHtml(u.fecha_vencimiento || "—")}</td><td>${escHtml(u.cliente_nombre)}</td><td>${escHtml(u.producto)}</td><td>${cuota}</td><td class="num">${money(u.monto)}</td><td><a href="#/sales/${u.venta_id}">Ver</a></td></tr>`;
}

function moraRow(c) {
  return `<tr class="row-pay-late dash-row--click" data-cliente="${escAttr(c.cliente_nombre)}" data-monto="${Number(c.monto_mora) || 0}"><td>${escHtml(c.cliente_nombre)}</td><td class="num">${money(c.monto_mora)}</td><td>${c.cuotas_vencidas}</td><td>${c.dias_mora_max} d</td><td><a href="#/clients">Clientes</a></td></tr>`;
}

function panelHead(title, hint, panelId) {
  return `<div class="dash-panel__head">
    <div><h2>${escHtml(title)}</h2>${hint ? `<p class="muted dash-panel__hint">${escHtml(hint)}</p>` : ""}</div>
    <button type="button" class="dash-panel__fs secondary" data-fs="${escAttr(panelId)}" title="Pantalla completa">⤢</button>
  </div>`;
}

function dashboardPath(vendedorId) {
  const q = vendedorId ? `?vendedor_id=${encodeURIComponent(vendedorId)}` : "";
  return `/api/sales/dashboard/seller${q}`;
}

function buildHtml(d, { isSeller, showOrgDashboard, accounts, vendedores, vendedorFilter }) {
  const proximos = d.proximos_cobros ?? d.proximas_cuotas ?? [];
  const mora = d.clientes_en_mora ?? [];
  const k = computeKpis(d, emptyFilters());

  const proximoRows = proximos.map((u) => cobroRow(u)).join("");
  const moraRows = mora.map((c) => moraRow(c)).join("");

  const accountCards = accounts
    .map((a) => {
      const bal = a.balance ?? 0;
      const rec = a.total_recibido ?? a.total_received ?? 0;
      const comp = a.total_comprado ?? a.total_purchased ?? 0;
      return `<a class="account-card ${accountBalanceClass(bal)}" href="#/accounts/${a.id}">
        <span class="account-card__name">${escHtml(a.nombre || a.name)}</span>
        <span class="account-card__balance">${money(bal)}</span>
        <span class="account-card__meta muted">Cobrado ${money(rec)} · Comprado ${money(comp)}</span>
      </a>`;
    })
    .join("");

  const accountsSection = isSeller
    ? ""
    : accounts.length > 0
      ? `<div class="dash-panel dash-panel--wide card" data-panel="accounts">
        ${panelHead("Cuentas", "Clic en cuenta para detalle", "accounts")}
        <div class="account-grid">${accountCards}</div></div>`
      : "";

  const c = d.comision || {};
  const comisionSection =
    !d.vista_global || isSeller
      ? `<div class="dash-panel card" data-panel="comision">
        ${panelHead("Comisión", "", "comision")}
        <div class="grid2">
          <div><p class="muted">Ganancia</p><p class="stat">${money(c.ganancia_total_ventas)}</p></div>
          <div><p class="muted">Por recaudos</p><p class="stat text-ok">${money(c.comision_total_recaudo)}</p></div>
        </div></div>`
      : "";

  const titulo = d.vista_global ? "Panel general" : `Panel — ${d.nombre_vendedor}`;
  const slicerOpts = (vendedores || [])
    .map(
      (u) =>
        `<option value="${u.id}"${String(vendedorFilter) === String(u.id) ? " selected" : ""}>${escHtml(u.nombre_visible)}</option>`,
    )
    .join("");

  const asesorPanel =
    showOrgDashboard && d.vista_global
      ? `<div class="dash-panel card dash-panel--wide" data-panel="asesores">
          ${panelHead("Ventas por asesor", "Clic en barra = filtrar asesor", "asesores")}
          <div class="dash-echart dash-echart--tall" data-chart="asesores"></div>
        </div>`
      : "";

  return `<div class="dash-board">
    <div class="dash-top card">
      <div class="dash-top__head">
        <div>
          <h1>${escHtml(titulo)}</h1>
          <p class="muted dash-scope" id="dashScope">${isSeller ? "Solo tus ventas" : d.vista_global ? "Todos los asesores" : `Asesor: ${d.nombre_vendedor}`} · <span id="dashPct">${k.pctRec}%</span> recaudado</p>
        </div>
        <div class="dash-actions">
          <a class="dash-action dash-action--primary" href="#/sales/new">Nueva venta</a>
          <a class="dash-action" href="#/sales/new?cotizacion=1">Cotización</a>
        </div>
      </div>

      <div class="dash-filters card">
        <div class="dash-filters__row">
          ${showOrgDashboard ? `<label class="dash-filters__field"><span class="muted">Asesor</span>
            <select id="dashAsesor" class="dash-slicer__select">
              <option value=""${vendedorFilter === "" ? " selected" : ""}>Todos</option>${slicerOpts}
            </select></label>` : ""}
          <label class="dash-filters__field dash-filters__field--grow"><span class="muted">Buscar cliente</span>
            <input type="search" id="dashClienteQ" class="dash-slicer__select" placeholder="Nombre cliente…" autocomplete="off"/></label>
          <label class="dash-filters__field"><span class="muted">Desde</span>
            <input type="date" id="dashDesde" class="dash-slicer__select"/></label>
          <label class="dash-filters__field"><span class="muted">Hasta</span>
            <input type="date" id="dashHasta" class="dash-slicer__select"/></label>
        </div>
        <div class="dash-filters__row dash-filters__chips">
          <div class="dash-vista-chips" role="group" aria-label="Vista">
            <button type="button" class="dash-chip dash-chip--on" data-vista="all">Todo</button>
            <button type="button" class="dash-chip" data-vista="mora">Mora</button>
            <button type="button" class="dash-chip" data-vista="proximos">Próximos cobros</button>
          </div>
          <button type="button" class="dash-chip" data-preset="7">7 días</button>
          <button type="button" class="dash-chip" data-preset="30">30 días</button>
          <button type="button" class="dash-chip" data-preset="90">90 días</button>
          <button type="button" class="secondary dash-slicer__btn" id="dashClear">Limpiar filtros</button>
          <button type="button" class="secondary dash-slicer__btn" id="dashReload">Recargar datos</button>
        </div>
        <div id="dashActiveFilters" class="dash-active-filters" hidden></div>
      </div>

      <div class="dash-kpi-grid">
        ${kpiCard("vendido", "Total vendido", money(k.totalVendido))}
        ${kpiCard("recaudado", "Recaudado", money(k.recaudado), "text-ok")}
        ${kpiCard("pendiente", "Pendiente", money(k.pendiente), "text-warn")}
        ${kpiCard("ventas", "Ventas", String(k.numVentas))}
        ${kpiCard("mora", "En mora", String(k.moraCount), k.moraCount ? "text-late" : "", money(k.montoMora))}
        ${kpiCard("proximos", "Próx. cobros", String(k.proxCount), "", money(k.montoProx))}
      </div>
    </div>

    <div class="dash-canvas">
      <div class="dash-panel card dash-panel--wide" data-panel="trend">
        ${panelHead("Tendencia (12 meses)", "Clic mes · pincel para rango · zoom en slider", "trend")}
        <div class="dash-echart dash-echart--tall" data-chart="trend"></div>
      </div>
      <div class="dash-panel card" data-panel="gauge">
        ${panelHead("% Recaudo", "", "gauge")}
        <div class="dash-echart dash-echart--gauge" data-chart="gauge"></div>
      </div>
      <div class="dash-panel card" data-panel="donut">
        ${panelHead("Cartera", "Clic segmento", "donut")}
        <div class="dash-echart" data-chart="donut"></div>
      </div>
      ${asesorPanel}
      <div class="dash-panel card" data-panel="mora-chart">
        ${panelHead("Mora (top)", "Clic cliente = filtrar", "mora-chart")}
        <div class="dash-echart dash-echart--tall" data-chart="mora"></div>
      </div>
      <div class="dash-panel card dash-panel--wide" data-panel="cobros">
        ${panelHead("Calendario cobros", "Clic fecha · pincel = rango", "cobros")}
        <div class="dash-echart dash-echart--tall" data-chart="cobros"></div>
      </div>
      ${comisionSection}
      ${accountsSection}
      <div class="dash-panel card dash-panel--wide" data-panel="mora-table" id="panelMora">
        ${panelHead("Detalle mora", "Clic fila = filtrar cliente", "mora-table")}
        ${tableScroll(`<table class="data-table" id="dashMoraTable"><thead><tr><th>Cliente</th><th>Saldo</th><th>Cuotas</th><th>Días</th><th></th></tr></thead>
        <tbody>${moraRows || "<tr data-empty=1><td colspan=5 class=muted>Sin mora</td></tr>"}</tbody></table>`)}
      </div>
      <div class="dash-panel card dash-panel--wide" data-panel="prox-table" id="panelProx">
        ${panelHead("Próximos cobros", "Filtrado en vivo", "prox-table")}
        ${tableScroll(`<table class="data-table" id="dashProxTable"><thead><tr><th>Fecha</th><th>Cliente</th><th>Producto</th><th>Cuota</th><th>Valor</th><th></th></tr></thead>
        <tbody>${proximoRows || "<tr data-empty=1><td colspan=6 class=muted>Sin cobros</td></tr>"}</tbody></table>`)}
      </div>
    </div>
  </div>`;
}

async function loadDashboardData(vendedorFilter, isSeller) {
  const path = isSeller ? dashboardPath("") : dashboardPath(vendedorFilter || "");
  const requests = [api(path)];
  if (!isSeller) requests.push(api("/api/accounts/summary"));
  const [d, summary] = await Promise.all(requests);
  return { d, accounts: !isSeller ? summary?.cuentas || summary?.accounts || [] : [] };
}

function rowMatchesFilters(row, filters) {
  const cliente = row.dataset.cliente || "";
  const fecha = row.dataset.fecha || "";
  const mes = row.dataset.mes || "";
  const q = filters.cliente.trim().toLowerCase();
  if (q && !cliente.toLowerCase().includes(q)) return false;
  if (filters.fecha && fecha !== filters.fecha) return false;
  if (filters.mes && mes !== filters.mes) return false;
  if (filters.dateFrom && fecha && fecha < filters.dateFrom) return false;
  if (filters.dateTo && fecha && fecha > filters.dateTo) return false;
  return true;
}

function syncTables(board, filters) {
  const vista = filters.vista;
  const moraTb = board.querySelector("#dashMoraTable tbody");
  const proxTb = board.querySelector("#dashProxTable tbody");
  let moraVisible = 0;
  let proxVisible = 0;
  moraTb?.querySelectorAll("tr:not([data-empty])").forEach((tr) => {
    let show = rowMatchesFilters(tr, filters);
    if (vista === "proximos") show = false;
    tr.hidden = !show;
    if (show) moraVisible += 1;
    tr.classList.toggle("dash-row--focus", !!(filters.cliente && tr.dataset.cliente === filters.cliente));
  });
  proxTb?.querySelectorAll("tr:not([data-empty])").forEach((tr) => {
    let show = rowMatchesFilters(tr, filters);
    if (vista === "mora") show = false;
    tr.hidden = !show;
    if (show) proxVisible += 1;
    tr.classList.toggle("dash-row--focus", !!(filters.cliente && tr.dataset.cliente === filters.cliente));
  });
  return { moraVisible, proxVisible };
}

function renderChips(board, filters, onClear) {
  const box = board.querySelector("#dashActiveFilters");
  if (!box) return;
  const chips = filterChips(filters);
  if (!chips.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = chips
    .map(
      (c) =>
        `<button type="button" class="dash-active-chip" data-clear="${escAttr(c.key)}">${escHtml(c.label)} ×</button>`,
    )
    .join("");
  box.querySelectorAll("[data-clear]").forEach((btn) => {
    btn.onclick = () => onClear(btn.dataset.clear);
  });
}

function updateKpis(board, view) {
  const map = {
    vendido: money(view.totalVendido),
    recaudado: money(view.recaudado),
    pendiente: money(view.pendiente),
    ventas: String(view.numVentas),
    mora: String(view.moraCount),
    proximos: String(view.proxCount),
  };
  Object.entries(map).forEach(([k, v]) => {
    const elVal = board.querySelector(`[data-kpi-val="${k}"]`);
    if (elVal) elVal.textContent = v;
  });
  const hintMora = board.querySelector('[data-kpi-hint="mora"]');
  const hintProx = board.querySelector('[data-kpi-hint="proximos"]');
  if (hintMora) hintMora.textContent = money(view.montoMora);
  if (hintProx) hintProx.textContent = money(view.montoProx);
  const pct = board.querySelector("#dashPct");
  if (pct) pct.textContent = `${view.pctRec}%`;
}

function wireFullscreen(board) {
  board.querySelectorAll("[data-fs]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.fs;
      const panel = board.querySelector(`[data-panel="${id}"]`);
      if (!panel) return;
      if (!document.fullscreenElement) panel.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen?.();
    };
  });
}

function scrollToPanel(board, id) {
  board.querySelector(`[data-panel="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

let activeDashboardCleanup = null;

export function teardownDashboard() {
  activeDashboardCleanup?.();
  activeDashboardCleanup = null;
}

export async function viewDashboard(root) {
  teardownDashboard();
  const isSeller = state.user?.rol === "seller";
  const showOrgDashboard = state.user?.rol === "admin";
  let vendedores = [];
  if (showOrgDashboard) {
    try {
      const users = await api("/api/auth/users");
      vendedores = (users || []).filter((u) => u.rol === "seller" || u.rol === "admin");
    } catch {
      vendedores = [];
    }
  }

  let vendedorFilter = "";
  let filters = emptyFilters();
  const listeners = [];

  const addL = (elNode, ev, fn) => {
    elNode?.addEventListener(ev, fn);
    listeners.push(() => elNode?.removeEventListener(ev, fn));
  };

  const sync = (board) => {
    const data = root.__dashData;
    if (!data) return;
    const view = computeKpis(data, filters);
    const { moraVisible, proxVisible } = syncTables(board, filters);
    let mMora = 0;
    let mProx = 0;
    board.querySelectorAll("#dashMoraTable tbody tr:not([data-empty]):not([hidden])").forEach((tr) => {
      mMora += Number(tr.dataset.monto) || 0;
    });
    board.querySelectorAll("#dashProxTable tbody tr:not([data-empty]):not([hidden])").forEach((tr) => {
      mProx += Number(tr.dataset.monto) || 0;
    });
    view.moraCount = moraVisible;
    view.proxCount = proxVisible;
    view.montoMora = mMora;
    view.montoProx = mProx;
    updateKpis(board, view);
    renderChips(board, filters, (key) => {
      filters = clearFilterKey(filters, key);
      if (key === "range") {
        board.querySelector("#dashDesde").value = "";
        board.querySelector("#dashHasta").value = "";
      }
      if (key === "cliente") board.querySelector("#dashClienteQ").value = "";
      syncUI(board);
    });
    mountDashboardCharts(root, data, view, {
      filters,
      onClienteSelect: (nombre) => {
        filters = { ...filters, cliente: nombre };
        board.querySelector("#dashClienteQ").value = nombre;
        syncUI(board);
        scrollToPanel(board, "mora-table");
      },
      onFechaSelect: (fecha) => {
        filters = { ...filters, fecha, mes: "" };
        syncUI(board);
        scrollToPanel(board, "prox-table");
      },
      onMesSelect: (mes) => {
        filters = { ...filters, mes, fecha: filters.fecha && filters.fecha.startsWith(mes) ? filters.fecha : "" };
        syncUI(board);
      },
      onMesRange: (fromMes, toMes) => {
        if (!fromMes || !toMes) return;
        filters = { ...filters, mes: "", dateFrom: `${fromMes}-01`, dateTo: `${toMes}-31` };
        board.querySelector("#dashDesde").value = filters.dateFrom;
        board.querySelector("#dashHasta").value = filters.dateTo;
        syncUI(board);
      },
      onDateRange: (from, to) => {
        filters = { ...filters, fecha: "", dateFrom: from || filters.dateFrom, dateTo: to || filters.dateTo };
        if (from) board.querySelector("#dashDesde").value = from;
        if (to) board.querySelector("#dashHasta").value = to;
        syncUI(board);
      },
      onAsesorDrill: (id) => {
        if (!showOrgDashboard) return;
        board.querySelector("#dashAsesor").value = String(id);
        paint(String(id));
      },
      onKpiFocus: (kind) => {
        if (kind === "pendiente" || kind === "proximos") {
          filters = { ...filters, vista: "proximos" };
          setVistaChips(board, "proximos");
          scrollToPanel(board, "prox-table");
        } else {
          scrollToPanel(board, "gauge");
        }
        syncUI(board);
      },
    });
    resizeChartsIn(root);
  };

  const syncUI = (board) => sync(board);

  function setVistaChips(board, vista) {
    board.querySelectorAll("[data-vista]").forEach((b) => {
      b.classList.toggle("dash-chip--on", b.dataset.vista === vista);
    });
  }

  const wireBoard = (board, paintFn) => {
    wireFullscreen(board);
    addL(board.querySelector("#dashClienteQ"), "input", () => {
      filters = { ...filters, cliente: board.querySelector("#dashClienteQ").value.trim() };
      syncUI(board);
    });
    addL(board.querySelector("#dashDesde"), "change", () => {
      filters = { ...filters, dateFrom: board.querySelector("#dashDesde").value };
      syncUI(board);
    });
    addL(board.querySelector("#dashHasta"), "change", () => {
      filters = { ...filters, dateTo: board.querySelector("#dashHasta").value };
      syncUI(board);
    });
    board.querySelectorAll("[data-vista]").forEach((btn) => {
      addL(btn, "click", () => {
        filters = { ...filters, vista: btn.dataset.vista };
        setVistaChips(board, btn.dataset.vista);
        syncUI(board);
        if (btn.dataset.vista === "mora") scrollToPanel(board, "mora-table");
        if (btn.dataset.vista === "proximos") scrollToPanel(board, "prox-table");
      });
    });
    board.querySelectorAll("[data-preset]").forEach((btn) => {
      addL(btn, "click", () => {
        const days = Number(btn.dataset.preset);
        const end = new Date();
        const start = new Date();
        start.setDate(end.getDate() - days);
        const to = end.toISOString().slice(0, 10);
        const from = start.toISOString().slice(0, 10);
        filters = { ...filters, dateFrom: from, dateTo: to, fecha: "", mes: "" };
        board.querySelector("#dashDesde").value = from;
        board.querySelector("#dashHasta").value = to;
        syncUI(board);
      });
    });
    addL(board.querySelector("#dashClear"), "click", () => {
      filters = emptyFilters();
      board.querySelector("#dashClienteQ").value = "";
      board.querySelector("#dashDesde").value = "";
      board.querySelector("#dashHasta").value = "";
      setVistaChips(board, "all");
      syncUI(board);
    });
    addL(board.querySelector("#dashReload"), "click", () => paintFn(board.querySelector("#dashAsesor")?.value ?? ""));
    addL(board.querySelector("#dashAsesor"), "change", () => paintFn(board.querySelector("#dashAsesor").value));
    board.querySelectorAll(".dash-kpi--btn").forEach((kpi) => {
      addL(kpi, "click", () => {
        const id = kpi.dataset.kpi;
        if (id === "mora") {
          filters = { ...filters, vista: "mora" };
          setVistaChips(board, "mora");
          scrollToPanel(board, "mora-chart");
        } else if (id === "proximos") {
          filters = { ...filters, vista: "proximos" };
          setVistaChips(board, "proximos");
          scrollToPanel(board, "cobros");
        } else if (id === "pendiente") {
          scrollToPanel(board, "donut");
        } else {
          scrollToPanel(board, "trend");
        }
        syncUI(board);
      });
    });
    board.querySelectorAll(".dash-row--click").forEach((tr) => {
      addL(tr, "click", () => {
        filters = { ...filters, cliente: tr.dataset.cliente || "" };
        board.querySelector("#dashClienteQ").value = filters.cliente;
        syncUI(board);
      });
    });
    board.querySelectorAll(".card:has(table.data-table)").forEach((card) => {
      wireDataTable(card, { searchPlaceholder: "Buscar…" });
    });
  };

  const paint = async (filter) => {
    listeners.forEach((off) => off());
    listeners.length = 0;
    activeDashboardCleanup?.();
    activeDashboardCleanup = null;
    disposeChartsIn(root);
    filters = emptyFilters();
    vendedorFilter = filter;
    root.replaceChildren();
    const { d, accounts } = await loadDashboardData(filter, isSeller);
    root.__dashData = d;
    root.appendChild(
      el(buildHtml(d, { isSeller, showOrgDashboard, accounts, vendedores, vendedorFilter: filter })),
    );
    const board = root.querySelector(".dash-board");
    if (!board) return;
    wireBoard(board, paint);
    syncUI(board);

    const themeObserver = new MutationObserver(() => syncUI(board));
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const resizeObserver = new ResizeObserver(() => resizeChartsIn(root));
    root.querySelectorAll(".dash-echart").forEach((n) => resizeObserver.observe(n));
    activeDashboardCleanup = () => {
      themeObserver.disconnect();
      resizeObserver.disconnect();
      listeners.forEach((off) => off());
      disposeChartsIn(root);
      root.__dashData = null;
    };
  };

  await paint("");
}