import type { Json } from "@/integrations/supabase/types";
import { mapLeadArticulosToItems } from "./formal-quote-mapping";

type Lead = { id: string; datos_cliente: Json; articulos_cotizados: Json };
export type FormalQuoteConversionArgs = {
  p_lead_id: string;
  p_expected_snapshot: Json;
  p_items: Json;
};

type InvokeConversion = (args: FormalQuoteConversionArgs) => PromiseLike<{
  data: Json | null;
  error: { message: string } | null;
}>;

const messages: Record<string, string> = {
  formal_quote_lead_changed: "La solicitud cambió. Recarga el detalle antes de convertirla.",
  formal_quote_existing_incomplete: "Ya existe una cotización incompleta. Revisa ese registro antes de continuar.",
  formal_quote_already_exists_refresh: "Ya existe una cotización para esta solicitud. Recarga el detalle.",
  formal_quote_invalid_items: "Revisa las partidas de la solicitud antes de convertirla.",
  formal_quote_items_do_not_match_lead: "Las partidas cambiaron. Recarga la solicitud antes de convertirla.",
  formal_quote_staff_required: "No tienes permiso para crear una cotización formal.",
};

export async function convertLeadToFormalQuote(lead: Lead, invoke: InvokeConversion) {
  const items = mapLeadArticulosToItems(lead.articulos_cotizados);
  if (!lead.id || items.length === 0) {
    throw new Error("La solicitud no tiene partidas para crear una cotización.");
  }
  let response: Awaited<ReturnType<InvokeConversion>>;
  try {
    response = await invoke({
      p_lead_id: lead.id,
      p_expected_snapshot: {
        datos_cliente: lead.datos_cliente,
        articulos_cotizados: lead.articulos_cotizados,
      },
      p_items: items as unknown as Json,
    });
  } catch {
    throw new Error("No se pudo confirmar la conversión. Recarga la solicitud y revisa si la cotización existe antes de repetir.");
  }
  const { data, error } = response;
  if (error) {
    const known = Object.entries(messages).find(([code]) => error.message.includes(code));
    throw new Error(known?.[1] ?? "No se pudo confirmar la conversión. Recarga la solicitud y revisa si la cotización existe antes de repetir.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      typeof data.id !== "string" || !data.id || typeof data.created !== "boolean") {
    throw new Error("La respuesta de la conversión no es válida. Revisa la solicitud antes de repetir.");
  }
  return { id: data.id, created: data.created };
}
