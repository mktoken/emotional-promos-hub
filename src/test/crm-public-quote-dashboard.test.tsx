import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CrmDashboard from "@/features/crm/pages/CrmDashboard";
import { fetchPublicQuoteDashboard } from "@/features/crm/hooks/useCotizaciones";

const mocks = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(),
  publicHook: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/features/crm/hooks/useCotizaciones", async (original) => ({
  ...(await original<typeof import("@/features/crm/hooks/useCotizaciones")>()),
  usePublicQuoteDashboard: mocks.publicHook,
}));
vi.mock("@/features/crm/hooks/useLeads", () => ({
  useLeads: () => ({
    data: [{ id: "prospecto", company_name: "Empresa", status: "interesado", notes: "pidió cotización" }],
    isLoading: false,
  }),
}));
vi.mock("@/features/crm/hooks/useCampaigns", () => ({
  useCampaigns: () => ({ data: [], isLoading: false }),
}));

afterEach(cleanup);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ order: mocks.order });
  mocks.order.mockReturnValue({ limit: mocks.limit });
  mocks.publicHook.mockReturnValue({ data: { count: 1, rows: [
    { id: "solicitud", nombre: "Cliente", empresa: "Empresa" },
  ] }, isLoading: false, isError: false });
});

describe("solicitudes públicas del Dashboard", () => {
  it("cuenta registros públicos y limita solo la lista reciente", async () => {
    mocks.limit.mockResolvedValue({ count: 23, error: null, data: [
      { id: "s1", created_at: null, datos_cliente: { nombre: "Ana", empresa: "Empresa" } },
    ] });
    const result = await fetchPublicQuoteDashboard();
    expect(mocks.from).toHaveBeenCalledWith("cotizaciones_leads");
    expect(mocks.select).toHaveBeenCalledWith("id,created_at,datos_cliente", { count: "exact" });
    expect(mocks.eq).toHaveBeenCalledWith("public_submission", true);
    expect(mocks.order).toHaveBeenCalledWith("created_at", { ascending: false, nullsFirst: false });
    expect(mocks.limit).toHaveBeenCalledWith(8);
    expect(result).toEqual({ count: 23, rows: [
      { id: "s1", created_at: null, nombre: "Ana", empresa: "Empresa" },
    ] });
  });

  it("representa cero solicitudes", async () => {
    mocks.limit.mockResolvedValue({ count: 0, data: [], error: null });
    expect(await fetchPublicQuoteDashboard()).toEqual({ count: 0, rows: [] });
  });

  it("tolera datos de cliente incompletos", async () => {
    mocks.limit.mockResolvedValue({ count: 1, error: null, data: [
      { id: "s1", created_at: null, datos_cliente: [] },
    ] });
    expect((await fetchPublicQuoteDashboard()).rows[0]).toEqual({
      id: "s1", created_at: null, nombre: null, empresa: null,
    });
  });

  it("propaga errores de consulta", async () => {
    const error = new Error("consulta");
    mocks.limit.mockResolvedValue({ count: null, data: null, error });
    await expect(fetchPublicQuoteDashboard()).rejects.toBe(error);
  });

  it("no convierte un total desconocido en cero", async () => {
    mocks.limit.mockResolvedValue({ count: null, data: [], error: null });
    await expect(fetchPublicQuoteDashboard()).rejects.toThrow("No se pudo obtener el total");
  });

  it("enlaza cada solicitud y mantiene separadas las notas de prospectos", () => {
    render(<MemoryRouter><CrmDashboard /></MemoryRouter>);
    expect(screen.getByText("Solicitudes del sitio")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Cliente Empresa/ })).toHaveAttribute("href", "/crm/cotizaciones/solicitud");
    expect(screen.getAllByRole("link", { name: "Ir al prospecto Empresa" }).every((link) => link.getAttribute("href") === "/crm/prospectos/prospecto")).toBe(true);
    expect(screen.getByText("Prospectos con cotización en notas")).toBeInTheDocument();
  });

  it("muestra un error sin presentar cero como total", () => {
    mocks.publicHook.mockReturnValue({ isLoading: false, isError: true });
    render(<MemoryRouter><CrmDashboard /></MemoryRouter>);
    expect(screen.getByText("No se pudieron cargar las solicitudes.")).toBeInTheDocument();
    const card = screen.getByText("Solicitudes del sitio").closest("div")?.parentElement?.parentElement;
    expect(card).not.toBeNull();
    expect(within(card!).getByText("—")).toBeInTheDocument();
  });
});
