import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type CotizacionRow =
  Database["public"]["Tables"]["cotizaciones_leads"]["Row"];
export type CotizacionNote =
  Database["public"]["Tables"]["cotizacion_lead_notes"]["Row"];
export type CotizacionStatusHistory =
  Database["public"]["Tables"]["cotizacion_status_history"]["Row"];
export type ProposalEmailEvent =
  Database["public"]["Tables"]["proposal_email_events"]["Row"];

export function useCotizaciones() {
  return useQuery({
    queryKey: ["cotizaciones_leads", "list"],
    queryFn: async (): Promise<CotizacionRow[]> => {
      const { data, error } = await supabase
        .from("cotizaciones_leads")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as CotizacionRow[];
    },
  });
}

export function useCotizacion(id: string | undefined) {
  return useQuery({
    queryKey: ["cotizaciones_leads", id],
    enabled: !!id,
    queryFn: async (): Promise<CotizacionRow | null> => {
      const { data, error } = await supabase
        .from("cotizaciones_leads")
        .select("*")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return (data as CotizacionRow | null) ?? null;
    },
  });
}

export function useCotizacionNotes(id: string | undefined) {
  return useQuery({
    queryKey: ["cotizacion_lead_notes", id],
    enabled: !!id,
    queryFn: async (): Promise<CotizacionNote[]> => {
      const { data, error } = await supabase
        .from("cotizacion_lead_notes")
        .select("*")
        .eq("cotizacion_lead_id", id!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CotizacionNote[];
    },
  });
}

export function useCotizacionStatusHistory(id: string | undefined) {
  return useQuery({
    queryKey: ["cotizacion_status_history", id],
    enabled: !!id,
    queryFn: async (): Promise<CotizacionStatusHistory[]> => {
      const { data, error } = await supabase
        .from("cotizacion_status_history")
        .select("*")
        .eq("cotizacion_lead_id", id!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CotizacionStatusHistory[];
    },
  });
}

export function useCotizacionEmailEvents(id: string | undefined) {
  return useQuery({
    queryKey: ["proposal_email_events", id],
    enabled: !!id,
    queryFn: async (): Promise<ProposalEmailEvent[]> => {
      const { data, error } = await supabase
        .from("proposal_email_events")
        .select("*")
        .eq("cotizacion_lead_id", id!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ProposalEmailEvent[];
    },
  });
}

export interface StaffProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  cargo: string | null;
  whatsapp: string | null;
  email_comercial: string | null;
  firma: string | null;
}

export function useStaffProfiles() {
  return useQuery({
    queryKey: ["crm_staff_profiles"],
    queryFn: async (): Promise<StaffProfile[]> => {
      // Roles considered "staff" (admin, sales_manager, sales_agent).
      const { data: roles, error: rolesErr } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .in("role", ["admin", "sales_manager", "sales_agent"]);
      if (rolesErr) throw rolesErr;
      const ids = Array.from(new Set((roles ?? []).map((r) => r.user_id)));
      if (ids.length === 0) return [];
      const { data: profiles, error: profErr } = await supabase
        .from("profiles")
        .select("id, full_name, phone, cargo, whatsapp, email_comercial, firma, is_active")
        .in("id", ids);
      if (profErr) throw profErr;
      return (profiles ?? [])
        .filter((p) => p.is_active !== false)
        .map((p) => ({
          id: p.id,
          full_name: p.full_name,
          phone: p.phone ?? null,
          cargo: p.cargo ?? null,
          whatsapp: p.whatsapp ?? null,
          email_comercial: p.email_comercial ?? null,
          firma: p.firma ?? null,
        }));
    },
  });
}

export function useAsesorProfile(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["asesor_profile", userId],
    enabled: !!userId,
    queryFn: async (): Promise<StaffProfile | null> => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, phone, cargo, whatsapp, email_comercial, firma")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        id: data.id,
        full_name: data.full_name,
        phone: data.phone ?? null,
        cargo: data.cargo ?? null,
        whatsapp: data.whatsapp ?? null,
        email_comercial: data.email_comercial ?? null,
        firma: data.firma ?? null,
      };
    },
  });
}


// Cuenta solicitudes públicas por registro, independientemente de las notas de prospectos.
export type PublicQuoteDashboardRow = {
  id: string;
  created_at: string | null;
  nombre: string | null;
  empresa: string | null;
};

export async function fetchPublicQuoteDashboard() {
  const { data, count, error } = await supabase
    .from("cotizaciones_leads")
    .select("id,created_at,datos_cliente", { count: "exact" })
    .eq("public_submission", true)
    .order("created_at", { ascending: false, nullsFirst: false })
    .limit(8);

  if (error) throw error;
  if (count === null) throw new Error("No se pudo obtener el total de solicitudes.");
  const rows = (data ?? []).map((row): PublicQuoteDashboardRow => {
    const client = row.datos_cliente;
    const fields = client && typeof client === "object" && !Array.isArray(client) ? client : {};
    const text = (value: unknown) => typeof value === "string" ? value : null;
    return {
      id: row.id,
      created_at: row.created_at,
      nombre: text(fields.nombre),
      empresa: text(fields.empresa),
    };
  });
  return { count, rows };
}

export function usePublicQuoteDashboard() {
  return useQuery({
    queryKey: ["cotizaciones_leads", "dashboard-public"],
    queryFn: fetchPublicQuoteDashboard,
  });
}
