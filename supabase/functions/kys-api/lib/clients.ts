import { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { parseClientBlock } from "../../../../shared/client-parse.mjs";

export async function listClients(db: SupabaseClient) {
  const { data, error } = await db.from("clientes").select("*").order("nombre").limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: Number(row.id),
    nombre: row.nombre,
    telefono: row.telefono ?? null,
    identificacion: row.identificacion ?? null,
    email: row.email ?? null,
    direccion: row.direccion ?? null,
    texto_cliente: row.texto_cliente ?? null,
    notas: row.notas ?? null,
  }));
}

function clientRowOut(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    nombre: row.nombre,
    telefono: row.telefono ?? null,
    identificacion: row.identificacion ?? null,
    email: row.email ?? null,
    direccion: row.direccion ?? null,
    texto_cliente: row.texto_cliente ?? null,
    notas: row.notas ?? null,
  };
}

function clientInputFromBody(body: Record<string, unknown>) {
  let data = {
    nombre: body.nombre || body.name || "Sin nombre",
    telefono: body.telefono ?? body.phone ?? "",
    identificacion: body.identificacion ?? body.identification ?? "",
    email: body.email ?? "",
    direccion: body.direccion ?? body.address ?? "",
    texto_cliente: body.texto_cliente ?? body.raw_client_text ?? "",
    notas: body.notas ?? body.notes ?? "",
  };
  if (data.texto_cliente && !data.identificacion) {
    const p = parseClientBlock(String(data.texto_cliente), String(data.telefono || ""));
    Object.assign(data, {
      nombre: data.nombre === "Sin nombre" ? p.name : data.nombre,
      telefono: p.phone || data.telefono,
      identificacion: p.identification || data.identificacion,
      email: p.email || data.email,
      direccion: p.address || data.direccion,
    });
  }
  return data;
}

export async function createClient(db: SupabaseClient, body: Record<string, unknown>) {
  const data = clientInputFromBody(body ?? {});
  const { data: row, error } = await db.from("clientes").insert(data).select("*").single();
  if (error) throw new Error(error.message);
  return clientRowOut(row);
}

export async function updateClient(db: SupabaseClient, clientId: number, body: Record<string, unknown>) {
  const data = clientInputFromBody(body ?? {});
  const { data: row, error } = await db.from("clientes").update(data).eq("id", clientId).select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) throw new Error("Cliente no encontrado");
  return clientRowOut(row);
}

export function parseClientRequest(body: Record<string, unknown>) {
  const p = parseClientBlock(String(body.texto_cliente ?? body.raw_client_text ?? body.nombre ?? ""), String(body.telefono ?? body.phone ?? ""));
  return {
    nombre: p.name,
    telefono: p.phone,
    identificacion: p.identification,
    email: p.email,
    direccion: p.address,
    texto_cliente: p.raw_client_text,
    notas: body.notas ?? null,
  };
}
