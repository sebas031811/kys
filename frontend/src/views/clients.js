import { api } from "../api.js";
import { getClientes, invalidateClientes } from "../cache.js";
import { escAttr, escHtml, tableScroll } from "../format.js";
import { openModal, closeModal, modalBody } from "../modal.js";
import { wireDataTable } from "../table-tools.js";
import { render } from "../app-context.js";
import { el } from "../dom.js";

function clientFormHtml(client) {
  const raw = client?.texto_cliente || "";
  const name = client?.nombre || "";
  const phone = client?.telefono || "";
  const email = client?.email || "";
  const address = client?.direccion || "";
  const idDoc = client?.identificacion || "";
  const saveLabel = client ? "Guardar cambios" : "Guardar cliente";
  return `<label>Pegar bloque cliente<textarea id="raw" rows="4">${escHtml(raw)}</textarea></label>
    <button type="button" id="parseBtn" class="secondary">Analizar texto</button>
    <label>Nombre<input id="cName" value="${escAttr(name)}"/></label>
    <label>Teléfono<input id="cPhone" value="${escAttr(phone)}"/></label>
    <label>Email<input id="cEmail" type="email" value="${escAttr(email)}"/></label>
    <label>Dirección<input id="cAddress" value="${escAttr(address)}"/></label>
    <label>Identificación<input id="cId" value="${escAttr(idDoc)}"/></label>
    <button type="button" id="saveClient">${saveLabel}</button>
    <p class="error" id="clientErr"></p>`;
}

function clientPayloadFromForm(container) {
  return {
    nombre: container.querySelector("#cName").value,
    telefono: container.querySelector("#cPhone").value,
    email: container.querySelector("#cEmail").value || null,
    direccion: container.querySelector("#cAddress").value || null,
    identificacion: container.querySelector("#cId").value,
    texto_cliente: container.querySelector("#raw").value,
  };
}

function wireClientForm(container, clientId) {
  container.querySelector("#parseBtn").onclick = async () => {
    const parsed = await api("/api/clients/parse", {
      method: "POST",
      body: JSON.stringify({ nombre: "", texto_cliente: container.querySelector("#raw").value }),
    });
    container.querySelector("#cName").value = parsed.nombre || "";
    container.querySelector("#cPhone").value = parsed.telefono || "";
    container.querySelector("#cEmail").value = parsed.email || "";
    container.querySelector("#cAddress").value = parsed.direccion || "";
    container.querySelector("#cId").value = parsed.identificacion || "";
  };
  container.querySelector("#saveClient").onclick = async () => {
    try {
      const payload = clientPayloadFromForm(container);
      if (clientId) {
        await api(`/api/clients/${clientId}`, { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        await api("/api/clients", { method: "POST", body: JSON.stringify(payload) });
      }
      closeModal();
      invalidateClientes();
      render();
    } catch (e) {
      container.querySelector("#clientErr").textContent = e.message;
    }
  };
}

function openClientModal(client) {
  const title = client ? `Editar cliente — ${client.nombre}` : "Agregar cliente";
  openModal(title, clientFormHtml(client));
  wireClientForm(modalBody(), client?.id);
}

export async function viewClients(root) {
  const clients = await getClientes(api);
  root.appendChild(
    el(`<div class="card"><div class="card-head"><h1>Clientes</h1><button type="button" id="openClientModal">Agregar cliente</button></div>
    ${tableScroll(`<table class="data-table data-table--stack"><thead><tr><th>Nombre</th><th>Teléfono</th><th>Email</th><th>Dirección</th><th></th></tr></thead>
    <tbody>${clients
      .map(
        (c) =>
          `<tr data-id="${c.id}"><td data-label="Nombre">${escHtml(c.nombre)}</td><td data-label="Teléfono">${escHtml(c.telefono || "")}</td><td data-label="Email">${escHtml(c.email || "")}</td><td data-label="Dirección">${escHtml(c.direccion || "")}</td><td data-label=""><button type="button" class="secondary edit-client-btn" data-id="${c.id}">Editar</button></td></tr>`,
      )
      .join("") || `<tr><td colspan="5" class="muted">Sin clientes</td></tr>`}</tbody></table>`)}</div>`),
  );
  wireDataTable(root.querySelector(".card"), { searchPlaceholder: "Buscar cliente…" });
  root.querySelector("#openClientModal").onclick = () => openClientModal(null);
  root.querySelectorAll(".edit-client-btn").forEach((btn) => {
    const id = Number(btn.dataset.id);
    const client = clients.find((c) => Number(c.id) === id);
    if (!client) return;
    btn.onclick = () => openClientModal(client);
  });
}