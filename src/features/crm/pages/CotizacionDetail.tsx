import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Loader2,
  AlertCircle,
  MessageCircle,
  Mail,
  Phone,
  Copy,
  Check,
  ShieldAlert,
  Send,
  History,
  Package,
  FileCheck2,
  CalendarClock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useCrmAuth } from "@/features/crm/hooks/useCrmAuth";
import {
  useCotizacion,
  useCotizacionNotes,
  useCotizacionStatusHistory,
  useCotizacionEmailEvents,
  useStaffProfiles,
  useAsesorProfile,
} from "@/features/crm/hooks/useCotizaciones";
import { useCompanySettings } from "@/features/crm/hooks/useCompanySettings";
import { useFormalQuoteByLead, logFormalQuoteEvent } from "@/features/crm/hooks/useFormalQuotes";
import { QuoteVariantReference } from "@/features/crm/components/QuoteVariantReference";
import { mapLeadArticulosToItems } from "@/features/crm/lib/formal-quote-mapping";
import {
  resolveContact,
  buildEmailBody,
  buildGmailUrl,
  buildWaMessage,
  buildWaUrl,
} from "@/features/crm/lib/contact-defaults";
import { parseCliente, parseArticulos, formatDate, formatMoney, digits } from "@/features/crm/lib/cotizacion-format";
import {
  COTIZACION_ESTADOS,
  ESTADO_BADGE,
  ESTADO_LABEL,
  normalizeEstado,
  type CotizacionEstado,
} from "@/features/crm/lib/cotizacion-status";

const STAFF_ROLES = new Set(["admin", "sales_manager", "sales_agent"]);
const MANAGER_ROLES = new Set(["admin", "sales_manager"]);

export default function CotizacionDetail() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const auth = useCrmAuth();
  const isStaff = auth.roles.some((r) => STAFF_ROLES.has(r));
  const canReassign = auth.roles.some((r) => MANAGER_ROLES.has(r));

  const cot = useCotizacion(id);
  const notes = useCotizacionNotes(id);
  const history = useCotizacionStatusHistory(id);
  const emails = useCotizacionEmailEvents(id);
  const staff = useStaffProfiles();
  const asesor = useAsesorProfile(cot.data?.assigned_to);
  const company = useCompanySettings();
  const formal = useFormalQuoteByLead(id);
  const qc = useQueryClient();

  const [savingEstado, setSavingEstado] = useState(false);
  const [savingAsesor, setSavingAsesor] = useState(false);
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [copied, setCopied] = useState(false);
  const [creatingFormal, setCreatingFormal] = useState(false);
  const [nextFollowUpAt, setNextFollowUpAt] = useState("");
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  const toDateTimeLocal = (value: string | null | undefined) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  useEffect(() => {
    setNextFollowUpAt(toDateTimeLocal(cot.data?.next_follow_up_at));
  }, [cot.data?.next_follow_up_at]);

  if (auth.loading || cot.isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!isStaff) {
    return (
      <Card className="p-6 border-destructive/30 bg-destructive/5">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Acceso denegado</p>
            <p className="text-sm text-muted-foreground mt-1">Necesitas rol de asesor para ver esta cotización.</p>
          </div>
        </div>
      </Card>
    );
  }

  if (cot.error || !cot.data) {
    return (
      <Card className="p-6 border-destructive/30 bg-destructive/5">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">No pudimos cargar esta cotización</p>
            <p className="text-sm text-muted-foreground mt-1">
              {cot.error instanceof Error ? cot.error.message : "Es posible que no exista o no tengas acceso."}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link to="/crm/cotizaciones">
                <ArrowLeft className="w-4 h-4 mr-2" /> Volver
              </Link>
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const row = cot.data;
  const c = parseCliente(row.datos_cliente);
  const clienteRaw =
    row.datos_cliente && typeof row.datos_cliente === "object" ? (row.datos_cliente as Record<string, unknown>) : {};
  const modalidadCotizacion = (() => {
    const label = clienteRaw.modalidad_cotizacion_label;
    if (typeof label === "string" && label.trim()) return label;

    const value = clienteRaw.modalidad_cotizacion ?? clienteRaw.formato_propuesta;
    if (typeof value !== "string") return null;

    const normalized = value.trim().toUpperCase();
    if (normalized === "KIT") return "Armar kit o paquete";
    if (normalized === "INDIVIDUAL") return "Cotizar por separado";
    return value;
  })();
  const items = parseArticulos(row.articulos_cotizados);
  const est = normalizeEstado(row.estado_cotizacion);
  const wa = digits(c.whatsapp || c.telefono);
  const tel = digits(c.telefono || c.whatsapp);

  const asesorName = (uid: string | null) =>
    uid ? ((staff.data ?? []).find((s) => s.id === uid)?.full_name ?? uid.slice(0, 8)) : "Sin asignar";

  const handleEstado = async (next: CotizacionEstado) => {
    if (next === est) return;
    setSavingEstado(true);
    const { error } = await supabase.from("cotizaciones_leads").update({ estado_cotizacion: next }).eq("id", row.id);
    setSavingEstado(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Estado actualizado");
    qc.invalidateQueries({ queryKey: ["cotizaciones_leads"] });
    qc.invalidateQueries({ queryKey: ["cotizacion_status_history", row.id] });
  };

  const handleAsesor = async (value: string) => {
    const next = value === "__none__" ? null : value;
    setSavingAsesor(true);
    const { error } = await supabase.from("cotizaciones_leads").update({ assigned_to: next }).eq("id", row.id);
    setSavingAsesor(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Asesor actualizado");
    qc.invalidateQueries({ queryKey: ["cotizaciones_leads"] });
  };

  const handleAddNote = async () => {
    const trimmed = note.trim();
    if (!trimmed || !auth.user) return;
    setSavingNote(true);
    const { error } = await supabase.from("cotizacion_lead_notes").insert({
      cotizacion_lead_id: row.id,
      note: trimmed,
      user_id: auth.user.id,
    });
    setSavingNote(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setNote("");
    toast.success("Nota agregada");
    qc.invalidateQueries({ queryKey: ["cotizacion_lead_notes", row.id] });
  };

  const handleSaveFollowUp = async (value = nextFollowUpAt) => {
    if (!row.id) return;
    setSavingFollowUp(true);
    const nextIso = value ? new Date(value).toISOString() : null;
    const { error } = await supabase.rpc("set_cotizacion_lead_follow_up", {
      p_cotizacion_lead_id: row.id,
      p_next_follow_up_at: nextIso,
    });
    setSavingFollowUp(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setNextFollowUpAt(value);
    toast.success(nextIso ? "Próximo seguimiento guardado" : "Próximo seguimiento eliminado");
    qc.invalidateQueries({ queryKey: ["cotizaciones_leads", id] });
    qc.invalidateQueries({ queryKey: ["cotizaciones_leads", "list"] });
  };

  const handleCopyEmail = async () => {
    if (!c.email) return;
    try {
      await navigator.clipboard.writeText(c.email);
      setCopied(true);
      toast.success("Email copiado");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  const resolved = resolveContact(asesor.data, company.data);
  const waMessageText = buildWaMessage(
    { nombre: c.nombre, email: c.email, telefono: c.telefono, whatsapp: c.whatsapp },
    resolved,
  );
  const waHref = wa ? buildWaUrl(wa, waMessageText) : "#";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Button asChild variant="ghost" size="sm">
            <Link to="/crm/cotizaciones" aria-label="Volver a la lista">
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold truncate">{c.nombre ?? "Cotización"}</h1>
            <p className="text-xs text-muted-foreground truncate">
              {c.empresa ?? "Sin empresa"} · {formatDate(row.created_at)}
            </p>
          </div>
        </div>
        <Badge variant={ESTADO_BADGE[est]}>{ESTADO_LABEL[est]}</Badge>
      </div>

      {/* Cotización formal */}
      <div className="flex justify-end">
        {formal.isLoading ? (
          <Button variant="outline" size="sm" disabled>
            <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Cargando…
          </Button>
        ) : formal.data ? (
          <Button asChild size="sm">
            <Link to={`/crm/cotizaciones-formales/${formal.data.id}`}>
              <FileCheck2 className="w-4 h-4 mr-2" /> Ver cotización formal ({formal.data.folio})
            </Link>
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={async () => {
              if (!row.id || !auth.user) return;
              setCreatingFormal(true);
              try {
                // Guard anti-duplicado: si ya existe una formal para este lead, ir a ella
                const { data: existing, error: exErr } = await supabase
                  .from("formal_quotes")
                  .select("id")
                  .eq("cotizacion_lead_id", row.id)
                  .order("created_at", { ascending: false })
                  .limit(1)
                  .maybeSingle();
                if (exErr) throw exErr;
                if (existing?.id) {
                  qc.invalidateQueries({ queryKey: ["formal_quotes"] });
                  toast.info("Ya existe una cotización formal para esta solicitud");
                  nav(`/crm/cotizaciones-formales/${existing.id}`);
                  return;
                }

                const { data: created, error } = await supabase
                  .from("formal_quotes")
                  .insert({
                    cotizacion_lead_id: row.id,
                    cliente: {
                      ...(row.datos_cliente as Record<string, unknown>),
                      nombre: c.nombre,
                      empresa: c.empresa,
                      email: c.email,
                      telefono: c.telefono,
                      whatsapp: c.whatsapp,
                    } as unknown as never,
                    assigned_to: row.assigned_to ?? auth.user.id,
                    created_by: auth.user.id,
                  })
                  .select("id")
                  .single();
                if (error) throw error;
                const itemsToInsert = mapLeadArticulosToItems(row.articulos_cotizados);
                if (itemsToInsert.length > 0) {
                  const { error: itErr } = await supabase.from("formal_quote_items").insert(
                    itemsToInsert.map((it) => ({
                      ...it,
                      formal_quote_id: created.id,
                    })),
                  );
                  if (itErr) throw itErr;
                }
                await logFormalQuoteEvent(created.id, "CREATED", {
                  from_lead: row.id,
                  items: itemsToInsert.length,
                });
                toast.success("Cotización formal creada");
                qc.invalidateQueries({ queryKey: ["formal_quotes"] });
                nav(`/crm/cotizaciones-formales/${created.id}`);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Error al crear");
              } finally {
                setCreatingFormal(false);
              }
            }}
            disabled={creatingFormal || formal.isLoading || !!formal.data}
          >
            {creatingFormal ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <FileCheck2 className="w-4 h-4 mr-2" />
            )}
            Crear cotización formal
          </Button>
        )}
      </div>

      {/* CTAs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Button
          asChild
          variant="outline"
          disabled={!wa}
          className="bg-[#25D366]/10 hover:bg-[#25D366]/20 border-[#25D366]/30"
        >
          <a href={waHref} target="_blank" rel="noopener noreferrer" aria-label="Abrir WhatsApp">
            <MessageCircle className="w-4 h-4 mr-2" /> WhatsApp
          </a>
        </Button>
        <Button asChild variant="outline" disabled={!tel} aria-label="Llamar">
          <a href={tel ? `tel:+${tel}` : "#"}>
            <Phone className="w-4 h-4 mr-2" /> Llamar
          </a>
        </Button>
        <Button
          variant="outline"
          disabled={!c.email}
          onClick={() => {
            if (!c.email) return;
            const subject = "Seguimiento a tu solicitud de cotización";
            const body = buildEmailBody({ nombre: c.nombre, email: c.email }, resolved);
            const url = buildGmailUrl(c.email, subject, body);
            window.open(url, "_blank", "noopener,noreferrer");
          }}
          aria-label="Abrir Gmail"
        >
          <Mail className="w-4 h-4 mr-2" /> Email
        </Button>
        <Button variant="outline" disabled={!c.email} onClick={handleCopyEmail} aria-label="Copiar email">
          {copied ? <Check className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}
          Copiar email
        </Button>
      </div>

      {/* Acciones staff */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Estado</CardTitle>
          </CardHeader>
          <CardContent>
            <Select value={est} onValueChange={(v) => handleEstado(v as CotizacionEstado)} disabled={savingEstado}>
              <SelectTrigger aria-label="Cambiar estado">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COTIZACION_ESTADOS.map((e) => (
                  <SelectItem key={e} value={e}>
                    {ESTADO_LABEL[e]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Asesor asignado</CardTitle>
          </CardHeader>
          <CardContent>
            <Select
              value={row.assigned_to ?? "__none__"}
              onValueChange={handleAsesor}
              disabled={savingAsesor || !canReassign}
            >
              <SelectTrigger aria-label="Asignar asesor">
                <SelectValue placeholder="Sin asignar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Sin asignar</SelectItem>
                {(staff.data ?? []).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.full_name || s.id.slice(0, 8)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!canReassign && (
              <p className="text-xs text-muted-foreground mt-2">Solo admin o sales_manager pueden reasignar.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <CalendarClock className="w-4 h-4" /> Próximo seguimiento
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="space-y-1.5 flex-1">
            <Label htmlFor="next-follow-up-at">Fecha y hora</Label>
            <Input
              id="next-follow-up-at"
              type="datetime-local"
              value={nextFollowUpAt}
              onChange={(e) => setNextFollowUpAt(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button onClick={() => void handleSaveFollowUp()} disabled={savingFollowUp} size="sm">
              {savingFollowUp ? "Guardando…" : "Guardar seguimiento"}
            </Button>
            <Button
              onClick={() => {
                setNextFollowUpAt("");
                void handleSaveFollowUp("");
              }}
              disabled={savingFollowUp || !nextFollowUpAt}
              variant="outline"
              size="sm"
            >
              Limpiar
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Datos + Artículos */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Datos del cliente</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            <Row k="Nombre" v={c.nombre} />
            <Row k="Empresa" v={c.empresa} />
            <Row k="Email" v={c.email} />
            <Row k="Teléfono" v={c.telefono} />
            <Row k="WhatsApp" v={c.whatsapp} />
            <Row k="Modalidad" v={modalidadCotizacion} />
            <Row k="Ciudad" v={c.ciudad} />
            {c.notas && (
              <div className="pt-2 border-t border-border/50">
                <p className="text-xs text-muted-foreground mb-1">Mensaje</p>
                <p className="whitespace-pre-wrap">{c.notas}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base flex items-center gap-2">
              <Package className="w-4 h-4" /> Productos ({items.length})
            </CardTitle>
            <span className="text-sm font-semibold">{formatMoney(row.total_estimado)}</span>
          </CardHeader>
          <CardContent className="space-y-3">
            {items.length === 0 && <p className="text-sm text-muted-foreground">Sin productos.</p>}
            {items.map((it, idx) => (
              <div key={idx} className="flex gap-3 border-b border-border/50 last:border-0 pb-3 last:pb-0">
                {it.imagen_url ? (
                  <img
                    src={it.imagen_url}
                    alt={it.nombre ?? "Producto"}
                    className="w-14 h-14 rounded-md object-contain bg-muted shrink-0"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-md bg-muted shrink-0 flex items-center justify-center">
                    <Package className="w-5 h-5 text-muted-foreground" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{it.nombre ?? "Producto sin nombre"}</p>
                  <p className="text-xs text-muted-foreground">
                    {it.cantidad ?? "?"} × {formatMoney(it.precio_unitario)}
                  </p>
                  <QuoteVariantReference variant={it.variant} />
                  {it.personalizacion && (
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{it.personalizacion}</p>
                  )}
                  {it.stockConfirmation && (
                    <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">{it.stockConfirmation}</p>
                  )}
                  {it.observation && (
                    <div className="mt-1 text-xs">
                      <p className="font-medium text-muted-foreground">Observación del cliente</p>
                      <p className="whitespace-pre-wrap text-foreground">{it.observation}</p>
                    </div>
                  )}
                </div>
                <div className="text-sm font-medium whitespace-nowrap">{formatMoney(it.subtotal)}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Notas */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Notas internas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="nota">Nueva nota</Label>
            <Textarea
              id="nota"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Anota lo que necesites recordar sobre esta cotización…"
            />
            <div className="flex justify-end">
              <Button onClick={handleAddNote} disabled={!note.trim() || savingNote} size="sm">
                {savingNote ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Guardando…
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 mr-2" /> Agregar nota
                  </>
                )}
              </Button>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-border/50">
            {notes.isLoading && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
            {!notes.isLoading && (notes.data ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">Sin notas aún.</p>
            )}
            {(notes.data ?? []).map((n) => (
              <div key={n.id} className="rounded-md border border-border/60 bg-muted/30 p-3">
                <p className="text-sm whitespace-pre-wrap">{n.note}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {asesorName(n.user_id)} · {formatDate(n.created_at)}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Historial + Emails */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <History className="w-4 h-4" /> Historial de estado
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {history.isLoading && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
            {!history.isLoading && (history.data ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">Sin cambios registrados.</p>
            )}
            {(history.data ?? []).map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between text-sm border-b border-border/50 last:border-0 py-1.5"
              >
                <div>
                  <span className="text-muted-foreground">{h.old_status ?? "—"}</span> →{" "}
                  <span className="font-medium">{h.new_status}</span>
                </div>
                <span className="text-xs text-muted-foreground">{formatDate(h.created_at)}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Mail className="w-4 h-4" /> Emails enviados
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {emails.isLoading && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
            {!emails.isLoading && (emails.data ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">Sin eventos de email.</p>
            )}
            {(emails.data ?? []).map((e) => (
              <div key={e.id} className="text-sm border-b border-border/50 last:border-0 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{e.email_type}</span>
                  <Badge
                    variant={
                      e.status === "sent" || e.status === "delivered"
                        ? "default"
                        : e.status === "failed" || e.status === "error"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {e.status}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground truncate">
                  {e.recipient_email} · {formatDate(e.sent_at ?? e.created_at)}
                </p>
                {e.error_message && <p className="text-xs text-destructive mt-0.5">{e.error_message}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string | null | undefined }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/50 last:border-0 py-1.5">
      <span className="text-muted-foreground">{k}</span>
      <span className="font-medium text-right break-words">{v ?? "—"}</span>
    </div>
  );
}
