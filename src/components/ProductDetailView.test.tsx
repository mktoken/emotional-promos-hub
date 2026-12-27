import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpcMock, priceMock, fromMock, selectMock, eqMock, maybeSingleMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  priceMock: vi.fn(),
  fromMock: vi.fn(),
  selectMock: vi.fn(),
  eqMock: vi.fn(),
  maybeSingleMock: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
  },
}));

vi.mock("@/features/catalog/lib/public-product-price", () => ({
  fetchPublicProductPriceQuote: priceMock,
  estimatedLineTotal: (quote: { status?: string; unitPriceBeforeTaxMxn?: number | null } | null, quantity: number) =>
    quote?.status === "priced" && quote.unitPriceBeforeTaxMxn ? quote.unitPriceBeforeTaxMxn * quantity : null,
  isValidQuoteQuantity: (quantity: number) => Number.isInteger(quantity) && quantity >= 1,
}));

vi.mock("@/components/catalog/SafeProductImage", () => ({
  default: ({ images, alt }: { images: string[]; alt: string }) => (
    <div role="img" aria-label={alt} data-image={images[0] ?? "placeholder"} />
  ),
}));

vi.mock("@/components/catalog/ProductImageLightbox", () => ({
  default: () => null,
}));

import ProductDetailView from "./ProductDetailView";

const modelRow = {
  result_grain: "MODEL_RESULT",
  model_key: "manga",
  default_producto_b2b_id: "product-azu",
  canonical_model_name: "MANGA",
  selected_variant_sku: "manga-azu",
  variants: [
    {
      producto_b2b_id: "product-azu",
      sku: null,
      variant_value: "Azul",
      stock_qty: 120,
      stock_status: "available",
      material: "Plástico",
      image: { url: "https://images.example/manga-azu.webp", role: "VARIANT_MASTER", status: "PUBLIC_READY" },
      public_eligible: true,
    },
    {
      producto_b2b_id: "product-rojo",
      sku: "manga-rojo",
      variant_value: "Rojo",
      stock_qty: 80,
      stock_status: "disponible",
      material: "Plástico",
      image: { url: "https://images.example/manga-rojo.webp", role: "VARIANT_MASTER", status: "PUBLIC_READY" },
      public_eligible: true,
    },
  ],
  representative_image: { url: "https://images.example/manga-azu.webp", role: "VARIANT_MASTER", status: "PUBLIC_READY" },
};

const pricedQuote = {
  status: "priced" as const,
  currency: "MXN",
  unitPriceBeforeTaxMxn: 12,
  minimumQuantity: 50,
  pricingGenerationId: "pricing-v2",
  requestedQuantity: 100,
  isValidQuantity: true,
};

describe("ProductDetailView PDP simplificada", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    priceMock.mockReset();
    fromMock.mockReset();
    selectMock.mockReset();
    eqMock.mockReset();
    maybeSingleMock.mockReset();
    fromMock.mockReturnValue({ select: selectMock });
    selectMock.mockReturnValue({ eq: eqMock });
    eqMock.mockReturnValue({ maybeSingle: maybeSingleMock });
    maybeSingleMock.mockResolvedValue({ data: null, error: null });
    rpcMock.mockResolvedValue({ data: [modelRow], error: null });
    priceMock.mockImplementation((_productId: string, quantity: number) =>
      Promise.resolve({ ...pricedQuote, requestedQuantity: quantity }),
    );
  });

  it("muestra la descripción con espacios y símbolos legibles", async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        id: "product-bottle", id_interno: "T538", sku_base: "T538",
        categoria_principal: "Bebidas",
        datos_generales: {
          nombre: "Botella",
          descripcion: "Botella de plástico. Medidas:&nbsp;&Oslash; 6,5 x 21,5 cm. (sin tapa) y&nbsp;Ø 6,5 x 25 cm. (con tapa)",
        },
        variantes: [], imagenes: [], motor_de_personalizacion: null, activo: true, updated_at: null,
      },
      error: null,
    });
    rpcMock.mockResolvedValue({ data: [], error: null });
    render(<ProductDetailView productId="product-bottle" onBack={vi.fn()} onAddToQuote={vi.fn()} />);
    await waitFor(() => expect(screen.getByText(
      "Botella de plástico. Medidas: Ø 6,5 x 21,5 cm. (sin tapa) y Ø 6,5 x 25 cm. (con tapa)",
    )).toBeInTheDocument());
  });

  it("abre y cotiza la variante exacta seleccionada en el catálogo", async () => {
    rpcMock.mockResolvedValue({
      data: [{ ...modelRow, default_producto_b2b_id: "product-rojo", selected_variant_sku: "manga-rojo" }],
      error: null,
    });
    render(
      <ProductDetailView productId="product-azu" modelKey="manga" variantSku="manga-rojo"
        onBack={vi.fn()} onAddToQuote={vi.fn()} />,
    );
    await waitFor(() => expect(screen.getByText("SKU: manga-rojo")).toBeInTheDocument());
    expect(rpcMock).toHaveBeenCalledWith("get_model_projection_detail_v1", {
      p_model_key: "manga", p_variant_sku: "manga-rojo",
    });
    expect(screen.getByRole("combobox", { name: "Color o variante" })).toHaveValue("1");
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-rojo", 100));
  });

  it("no sustituye una variante solicitada que ya no está disponible", async () => {
    rpcMock.mockResolvedValue({ data: [], error: null });
    render(
      <ProductDetailView productId="product-azu" modelKey="manga" variantSku="removed"
        onBack={vi.fn()} onAddToQuote={vi.fn()} />,
    );
    await waitFor(() => expect(screen.getByText("Producto no encontrado.")).toBeInTheDocument());
    expect(fromMock).not.toHaveBeenCalled();
    expect(priceMock).not.toHaveBeenCalled();
  });

  it("recupera el nombre público cuando el modelo solo tiene una etiqueta técnica", async () => {
    rpcMock.mockResolvedValue({
      data: [{ ...modelRow, canonical_model_name: "G4 provider model manga" }], error: null,
    });
    maybeSingleMock.mockResolvedValue({
      data: { id: "product-azu", datos_generales: { nombre: "Manga comercial" } }, error: null,
    });
    render(
      <ProductDetailView productId="product-azu" modelKey="manga"
        onBack={vi.fn()} onAddToQuote={vi.fn()} />,
    );
    await waitFor(() => expect(screen.getByRole("heading", { name: "Manga comercial" })).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: /G4 provider model/i })).not.toBeInTheDocument();
  });

  it("mantiene SKU, cantidad y variante al agregar a Mi solicitud", async () => {
    const onAddToQuote = vi.fn();
    render(
      <ProductDetailView
        productId="product-azu"
        modelKey="manga"
        onBack={vi.fn()}
        onAddToQuote={onAddToQuote}
      />,
    );

    await waitFor(() => expect(screen.getByText("MANGA")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Cantidad mínima: 50 piezas")).toBeInTheDocument());
    expect(fromMock).toHaveBeenCalledWith("productos_publicos");
    expect(selectMock).toHaveBeenCalledWith("id,datos_generales");
    expect(eqMock).toHaveBeenCalledWith("id", "product-azu");
    expect(screen.getByText("SKU: manga-azu")).toBeInTheDocument();
    expect(screen.getAllByText("Stock disponible: 120 piezas").length).toBeGreaterThan(0);

    const quantity = screen.getByDisplayValue("100");
    fireEvent.change(quantity, { target: { value: "250" } });
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-azu", 250));

    fireEvent.change(screen.getByRole("combobox", { name: "Color o variante" }), { target: { value: "1" } });
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-rojo", 250));
    expect(eqMock).toHaveBeenCalledWith("id", "product-rojo");
    fireEvent.click(screen.getByRole("button", { name: "Con mi logo" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));

    expect(onAddToQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: "product-rojo",
        sku: "manga-rojo",
        quantity: 250,
        logoFormat: "advisor_review",
        personalizacionSolicitadaCliente: expect.objectContaining({
          tipo: "advisor_review",
          label: "Con mi logo",
          requiereRevision: true,
        }),
      }),
    );
  });

  it("muestra una selección compacta y la nota de costo solo al elegir el logo", async () => {
    render(
      <ProductDetailView
        productId="product-azu"
        modelKey="manga"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    const withoutLogo = await screen.findByRole("button", { name: "Sin personalización" });
    const withLogo = screen.getByRole("button", { name: "Con mi logo" });
    const note = "Costo sujeto a revisión del diseño gráfico y la técnica de personalización.";
    expect(withoutLogo).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    expect(screen.getAllByText("Entrega por confirmar.")).toHaveLength(1);
    expect(screen.queryByText("Entrega estimada")).not.toBeInTheDocument();

    fireEvent.click(withLogo);
    expect(withLogo).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent(note);
    expect(screen.queryByText("Logo a 1 tinta")).not.toBeInTheDocument();

    fireEvent.click(withoutLogo);
    expect(withoutLogo).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it("mantiene disponibilidad por confirmar cuando la variante no reporta stock confiable", async () => {
    rpcMock.mockResolvedValue({
      data: [
        {
          ...modelRow,
          variants: modelRow.variants.map((variant, index) =>
            index === 0 ? { ...variant, stock_qty: 0, stock_status: "consultar" } : variant,
          ),
        },
      ],
      error: null,
    });

    render(
      <ProductDetailView
        productId="product-azu"
        modelKey="manga"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("MANGA")).toBeInTheDocument());
    expect(screen.getAllByText("Disponibilidad por confirmar").length).toBeGreaterThan(0);
    expect(screen.queryByText("Stock disponible: 0 piezas")).not.toBeInTheDocument();
  });

  it("resuelve SKU comercial y stock del offer exacto en un producto standalone", async () => {
    const onAddToQuote = vi.fn();
    priceMock.mockImplementation((_productId: string, quantity: number) =>
      Promise.resolve(
        quantity < 834
          ? {
              ...pricedQuote,
              status: "below_minimum",
              unitPriceBeforeTaxMxn: null,
              minimumQuantity: 834,
              requestedQuantity: quantity,
              isValidQuantity: false,
            }
          : {
              ...pricedQuote,
              unitPriceBeforeTaxMxn: 1.8,
              minimumQuantity: 834,
              requestedQuantity: quantity,
              isValidQuantity: true,
            },
      ),
    );
    const legacyProduct = {
      id: "product-goma",
      id_interno: "O 014",
      sku_base: null,
      categoria_principal: "Escritura",
      datos_generales: { nombre: "GOMA" },
      variantes: [{ oferta_id: "00000000-0000-0000-0000-000000000014", color_nombre: "BLANCO" }],
      imagenes: [],
      motor_de_personalizacion: null,
      activo: true,
      updated_at: null,
    };

    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: legacyProduct, error: null }),
        }),
      }),
    });
    rpcMock.mockResolvedValue({
      data: [
        {
          producto_b2b_id: "product-goma",
          oferta_id: "00000000-0000-0000-0000-000000000014",
          display_sku: "O 014",
          sku_scope: "PRODUCT",
          variant_value: "BLANCO",
          color_code: null,
          color_nombre: "BLANCO",
          material: null,
          stock_status: "disponible",
          stock_qty: 126514,
        },
      ],
      error: null,
    });

    render(
      <ProductDetailView
        productId="product-goma"
        onBack={vi.fn()}
        onAddToQuote={onAddToQuote}
      />,
    );

    await waitFor(() => expect(screen.getByText("GOMA")).toBeInTheDocument());
    expect(screen.getByText("SKU de producto: O 014")).toBeInTheDocument();
    expect(screen.getAllByText("Stock disponible: 126,514 piezas").length).toBeGreaterThan(0);
    expect(screen.queryByText(/FP\|O_014/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByDisplayValue("834")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Cantidad mínima: 834 piezas")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "100" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "250" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "500" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "834" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1,000" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1,000" }));
    await waitFor(() => expect(screen.getByDisplayValue("1000")).toBeInTheDocument());
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-goma", 1000));
    fireEvent.click(screen.getByRole("button", { name: "834" }));
    await waitFor(() => expect(screen.getByDisplayValue("834")).toBeInTheDocument());
    await waitFor(() => expect(screen.getAllByText("$1.80").length).toBeGreaterThan(0));
    expect(screen.queryByText("Por confirmar")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));
    expect(onAddToQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        productId: "product-goma",
        sku: "O 014",
        quantity: 834,
        color: expect.objectContaining({ name: "BLANCO" }),
      }),
    );
  });

  it("sugiere 100 para un MOQ menor, pero corrige exactamente al MOQ", async () => {
    rpcMock.mockResolvedValue({
      data: [
        {
          ...modelRow,
          variants: [{ ...modelRow.variants[0], minimum_quantity: 36 }],
        },
      ],
      error: null,
    });
    priceMock.mockImplementation((_productId: string, quantity: number) =>
      Promise.resolve(
        quantity < 36
          ? {
              ...pricedQuote,
              status: "below_minimum",
              unitPriceBeforeTaxMxn: null,
              minimumQuantity: 36,
              requestedQuantity: quantity,
              isValidQuantity: false,
            }
          : {
              ...pricedQuote,
              minimumQuantity: 36,
              requestedQuantity: quantity,
              isValidQuantity: true,
            },
      ),
    );

    render(
      <ProductDetailView
        productId="product-azu"
        modelKey="manga"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByDisplayValue("100")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Cantidad mínima: 36 piezas")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "36" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Cantidad para cotizar" }), { target: { value: "50" } });
    await waitFor(() => expect(screen.getByDisplayValue("50")).toBeInTheDocument());
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-azu", 50));

    fireEvent.change(screen.getByRole("spinbutton", { name: "Cantidad para cotizar" }), { target: { value: "36" } });
    await waitFor(() => expect(screen.getByDisplayValue("36")).toBeInTheDocument());
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-azu", 36));

    fireEvent.change(screen.getByRole("spinbutton", { name: "Cantidad para cotizar" }), { target: { value: "35" } });
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-azu", 35));
    await waitFor(() => expect(screen.getByDisplayValue("36")).toBeInTheDocument());
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-azu", 36));
  });

  it("muestra el MOQ autoritativo de BOOKRAFT/T671 sin imponerlo como cantidad inicial", async () => {
    rpcMock.mockResolvedValue({
      data: [
        {
          ...modelRow,
          model_key: "bookraft",
          default_producto_b2b_id: "857df6f5-2abc-4a71-8840-c045262ea194",
          canonical_model_name: "BOOKRAFT",
          selected_variant_sku: "T671",
          variants: [
            {
              ...modelRow.variants[0],
              producto_b2b_id: "857df6f5-2abc-4a71-8840-c045262ea194",
              sku: "T671",
              variant_value: "Royal Blue",
              minimum_quantity: null,
            },
          ],
        },
      ],
      error: null,
    });
    priceMock.mockResolvedValue({
      ...pricedQuote,
      minimumQuantity: 36,
      requestedQuantity: 100,
      isValidQuantity: true,
    });

    render(
      <ProductDetailView
        productId="857df6f5-2abc-4a71-8840-c045262ea194"
        modelKey="bookraft"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("BOOKRAFT")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Cantidad mínima: 36 piezas")).toBeInTheDocument());
    expect(screen.getByDisplayValue("100")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "36" })).toBeInTheDocument();
  });

  it("actualiza la cantidad mínima al cambiar a una variante con MOQ mayor", async () => {
    rpcMock.mockResolvedValue({
      data: [
        {
          ...modelRow,
          variants: [
            { ...modelRow.variants[0], minimum_quantity: 50 },
            { ...modelRow.variants[1], minimum_quantity: 834 },
          ],
        },
      ],
      error: null,
    });
    priceMock.mockImplementation((_productId: string, quantity: number) =>
      Promise.resolve({ ...pricedQuote, minimumQuantity: quantity >= 834 ? 834 : 50, requestedQuantity: quantity }),
    );

    render(
      <ProductDetailView
        productId="product-azu"
        modelKey="manga"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByDisplayValue("100")).toBeInTheDocument());
    fireEvent.change(screen.getByRole("combobox", { name: "Color o variante" }), { target: { value: "1" } });
    await waitFor(() => expect(screen.getByDisplayValue("834")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Cantidad mínima: 834 piezas")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "100" })).not.toBeInTheDocument();
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-rojo", 834));
  });

  it("mantiene los mensajes conservadores si no hay una relación pública exacta", async () => {
    const legacyProduct = {
      id: "product-unknown",
      id_interno: "UNKNOWN",
      sku_base: null,
      categoria_principal: null,
      datos_generales: { nombre: "Producto sin contexto" },
      variantes: [{ color_nombre: "AZUL" }],
      imagenes: [],
      motor_de_personalizacion: null,
      activo: true,
      updated_at: null,
    };

    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: legacyProduct, error: null }),
        }),
      }),
    });
    rpcMock.mockResolvedValue({ data: null, error: { message: "function unavailable" } });

    render(
      <ProductDetailView
        productId="product-unknown"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("Producto sin contexto")).toBeInTheDocument());
    expect(screen.getByText("Cantidad mínima por confirmar")).toBeInTheDocument();
    expect(screen.getByText("SKU por confirmar")).toBeInTheDocument();
    expect(screen.getAllByText("Disponibilidad por confirmar").length).toBeGreaterThan(0);
  });

  it("relaciona cada variante únicamente con su oferta exacta", async () => {
    const legacyProduct = {
      id: "product-multi-offer",
      id_interno: "MULTI",
      sku_base: null,
      categoria_principal: "Escritura",
      datos_generales: { nombre: "Producto multivariante" },
      variantes: [
        { oferta_id: "offer-a", color_nombre: "AZUL" },
        { oferta_id: "offer-b", color_nombre: "VERDE" },
      ],
      imagenes: [],
      motor_de_personalizacion: null,
      activo: true,
      updated_at: null,
    };

    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: legacyProduct, error: null }),
        }),
      }),
    });
    rpcMock.mockResolvedValue({
      data: [
        {
          producto_b2b_id: "product-multi-offer",
          oferta_id: "offer-b",
          display_sku: "SKU-B",
          sku_scope: "VARIANT",
          variant_value: "VERDE",
          color_code: null,
          color_nombre: "VERDE",
          material: null,
          stock_status: "disponible",
          stock_qty: 7,
        },
        {
          producto_b2b_id: "product-multi-offer",
          oferta_id: "offer-a",
          display_sku: "SKU-A",
          sku_scope: "VARIANT",
          variant_value: "AZUL",
          color_code: null,
          color_nombre: "AZUL",
          material: null,
          stock_status: "disponible",
          stock_qty: 5,
        },
      ],
      error: null,
    });

    render(
      <ProductDetailView
        productId="product-multi-offer"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("Producto multivariante")).toBeInTheDocument());
    expect(screen.getByText("SKU: SKU-A")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Color o variante" }), { target: { value: "1" } });
    await waitFor(() => expect(screen.getByText("SKU: SKU-B")).toBeInTheDocument());
    expect(screen.getAllByText("Stock disponible: 7 piezas").length).toBeGreaterThan(0);
  });

  it("recupera por código único la oferta y el color de variantes B2B sin oferta_id", async () => {
    const productId = "8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d";
    const data = [
      ["Azul", "3059", "b548afd8-31e8-4e27-b3cf-62effd63ca1f"],
      ["Naranja", "3062", "7f075d44-7bd8-4661-b884-09bf34356c96"],
      ["Rojo", "3061", "1eda8d1f-7ae5-4946-a761-bc64bea54b50"],
      ["Rosa", "7181", "0914ad95-967a-4039-83bf-372a807be2aa"],
      ["Verde", "3060", "580fb725-8b6d-41d1-96ee-9d4980749086"],
    ];
    const legacy = {
      id: productId, id_interno: "BP190", sku_base: null, categoria_principal: "Bolígrafos",
      datos_generales: { nombre: "Vivid" },
      variantes: data.map(([color, code]) => ({
        sku_variante: `CDO|BP190_${color.toUpperCase()}_COLOR_TINTA_NEGRO`, color_code: code,
      })),
      imagenes: [], motor_de_personalizacion: null, activo: true, updated_at: null,
    };
    const contexts = data.map(([color, code, id]) => ({
      producto_b2b_id: productId, oferta_id: id, display_sku: null, sku_scope: "NONE",
      stored_variant_sku: `CDO|BP190_${color.toUpperCase()}_COLOR_TINTA_NEGRO`,
      color_code: code, color_nombre: color, variant_value: color, material: null,
      stock_status: "disponible", stock_qty: 500,
    }));
    maybeSingleMock.mockResolvedValue({ data: legacy, error: null });
    rpcMock.mockResolvedValue({ data: [...contexts].reverse(), error: null });
    const onAddToQuote = vi.fn();
    render(<ProductDetailView productId={productId} onBack={vi.fn()} onAddToQuote={onAddToQuote} />);
    await waitFor(() => expect(screen.getByText("Vivid")).toBeInTheDocument());
    const selector = screen.getByRole("combobox", { name: "Color o variante" });
    for (const [color] of data) expect(screen.getByRole("option", { name: new RegExp(`^${color}(?: ·|$)`) })).toBeInTheDocument();
    fireEvent.change(selector, { target: { value: "4" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled(),
      { timeout: 4000 });
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));
    expect(onAddToQuote).toHaveBeenCalledWith(expect.objectContaining({
      productId, variantOfferId: data[4][2],
      color: expect.objectContaining({ name: "Verde" }), variantIdentityRequired: true,
    }));
  });

  it("vincula el SKU único y conserva stock cuando el color recibido es inválido", async () => {
    const productId = "8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d";
    const offerId = "b548afd8-31e8-4e27-b3cf-62effd63ca1f";
    const sku = "CDO|BP190_AZUL_COLOR_TINTA_NEGRO";
    maybeSingleMock.mockResolvedValue({ data: {
      id: productId, id_interno: "BP190", sku_base: null, categoria_principal: "Bolígrafos",
      datos_generales: { nombre: "Vivid" },
      variantes: [{ sku_variante: sku, color_code: "3059" }],
      imagenes: [], motor_de_personalizacion: null, activo: true, updated_at: null,
    }, error: null });
    rpcMock.mockResolvedValue({ data: [{
      producto_b2b_id: productId, oferta_id: offerId, stored_variant_sku: sku,
      display_sku: null, sku_scope: "NONE", color_code: "3059",
      color_nombre: "[object Object]", variant_value: "[object Object]",
      material: null, stock_status: "disponible", stock_qty: 109,
    }], error: null });
    const onAddToQuote = vi.fn();
    render(<ProductDetailView productId={productId} onBack={vi.fn()} onAddToQuote={onAddToQuote} />);
    await waitFor(() => expect(screen.getByText("Vivid")).toBeInTheDocument());
    expect(screen.getAllByText("Stock disponible: 109 piezas").length).toBeGreaterThan(0);
    expect(screen.getByRole("combobox", { name: "Color o variante" })).toHaveDisplayValue(/Color por confirmar/);
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));
    expect(onAddToQuote).toHaveBeenCalledWith(expect.objectContaining({ productId, variantOfferId: offerId }));
  });

  it("no asocia por código cuando la relación es ambigua o contradictoria", async () => {
    const productId = "8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d";
    const idA = "b548afd8-31e8-4e27-b3cf-62effd63ca1f";
    const idB = "7f075d44-7bd8-4661-b884-09bf34356c96";
    const legacy = {
      id: productId, id_interno: "TEST", sku_base: null, categoria_principal: null,
      datos_generales: { nombre: "Ambiguo" },
      variantes: [
        { sku_variante: "A", color_code: "3059" }, { sku_variante: "A", color_code: "3059" },
        { sku_variante: "B", color_code: "3060", oferta_id: "invalid-id" },
        { sku_variante: "C", color_code: "3061", color_nombre: "Azul" },
        { sku_variante: "D", color_code: "3062" }, { sku_variante: "E", color_code: "3063" },
      ],
      imagenes: [], motor_de_personalizacion: null, activo: true, updated_at: null,
    };
    const context = (sku: string, color_code: string, oferta_id: string, color_nombre: string, owner = productId) => ({
      producto_b2b_id: owner, oferta_id, stored_variant_sku: sku, color_code, color_nombre, variant_value: color_nombre,
      display_sku: null, sku_scope: "NONE", material: null, stock_status: "disponible", stock_qty: 500,
    });
    maybeSingleMock.mockResolvedValue({ data: legacy, error: null });
    rpcMock.mockResolvedValue({ data: [
      context("A", "3059", idA, "Azul"), context("B", "3060", idB, "Verde"),
      context("C", "3061", "0914ad95-967a-4039-83bf-372a807be2aa", "Rojo"),
      context("D", "3062", "1eda8d1f-7ae5-4946-a761-bc64bea54b50", "Rojo", "other-product"),
      context("E", "3063", "580fb725-8b6d-41d1-96ee-9d4980749086", "Verde"),
      context("E", "3063", "bcd57a62-1a09-40c9-9fa9-f8494bfcd22f", "Verde"),
    ], error: null });
    const onAddToQuote = vi.fn();
    render(<ProductDetailView productId={productId} onBack={vi.fn()} onAddToQuote={onAddToQuote} />);
    await waitFor(() => expect(screen.getByText("Ambiguo")).toBeInTheDocument());
    expect(screen.getAllByRole("option", { name: /Color por confirmar/ }).length).toBe(5);
    expect(screen.getByRole("button", { name: "Sin stock disponible" })).toBeDisabled();
    expect(onAddToQuote).not.toHaveBeenCalled();
  });

  it("no muestra códigos numéricos como color en la proyección del modelo", async () => {
    rpcMock.mockResolvedValue({
      data: [{ ...modelRow, variants: [{
        ...modelRow.variants[0], variant_value: "39050",
      }] }],
      error: null,
    });
    render(<ProductDetailView productId="product-azu" modelKey="manga" onBack={vi.fn()} onAddToQuote={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByText("Seleccionado: Color por confirmar · Referencia de variante 39050")).toBeInTheDocument(),
    );
    expect(screen.queryByText(/Seleccionado: 39050/)).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Color o variante" })).toHaveDisplayValue(/Color por confirmar/);
    await waitFor(() => expect(priceMock).toHaveBeenCalledWith("product-azu", 100));
  });

  it("no muestra el identificador como color cuando falta color_code en el contexto", async () => {
    maybeSingleMock.mockResolvedValue({
      data: {
        id: "product-numeric", id_interno: "TEST", sku_base: "TEST",
        categoria_principal: "Bebidas", datos_generales: { nombre: "Botella de prueba" },
        variantes: [{ oferta_id: "offer-numeric", color_nombre: "39050" }],
        imagenes: [], motor_de_personalizacion: null, activo: true, updated_at: null,
      },
      error: null,
    });
    rpcMock.mockResolvedValue({ data: [{
      producto_b2b_id: "product-numeric", oferta_id: "offer-numeric",
      color_nombre: null, color_code: null, variant_value: "39050",
      display_sku: "TEST", sku_scope: "PRODUCT", material: "PET",
      stock_status: "disponible", stock_qty: 10,
    }], error: null });
    render(<ProductDetailView productId="product-numeric" onBack={vi.fn()} onAddToQuote={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByText("Seleccionado: Color por confirmar · Referencia de variante 39050")).toBeInTheDocument(),
    );
    expect(screen.getByRole("combobox", { name: "Color o variante" })).toHaveDisplayValue(/Color por confirmar/);
    expect(screen.getByText("PET")).toBeInTheDocument();
    expect(screen.queryByText(/Seleccionado: 39050/)).not.toBeInTheDocument();
  });

  it("distingue las seis variantes de T538-T521 y conserva selección, imagen, stock y cotización", async () => {
    const productId = "84b25154-2f84-42e8-8cdb-7f90c39480c5";
    const productSku = "T538-T521";
    const variantCodes = ["39294", "39057", "39312", "39050", "39053", "39052"];
    const stockByIndex = [14, 22, 33, 41, 52, 63];
    const imageByIndex = variantCodes.map((code) => `https://images.example/t538-${code}.webp`);
    const offerByCode = new Map(variantCodes.map((code) => [code, `00000000-0000-0000-0000-0000000${code}`]));
    const legacyProduct = {
      id: productId,
      id_interno: productSku,
      sku_base: productSku,
      categoria_principal: "Bebidas",
      datos_generales: { nombre: "Botella Hawaii-Maui", agregable_a_propuesta: true },
      variantes: variantCodes.map((code, index) => ({
        oferta_id: offerByCode.get(code),
        color_nombre: code,
        imagen_url: imageByIndex[index],
      })),
      imagenes: ["https://images.example/t538-shared.webp"],
      motor_de_personalizacion: null,
      activo: true,
      updated_at: null,
    };
    const onAddToQuote = vi.fn();

    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: legacyProduct, error: null }),
        }),
      }),
    });
    rpcMock.mockResolvedValue({
      data: variantCodes.map((code, index) => ({
        producto_b2b_id: productId,
        oferta_id: offerByCode.get(code),
        display_sku: productSku,
        sku_scope: "PRODUCT",
        variant_value: code,
        color_code: code,
        color_nombre: null,
        material: null,
        stock_status: "available",
        stock_qty: stockByIndex[index],
      })),
      error: null,
    });

    render(
      <ProductDetailView productId={productId} onBack={vi.fn()} onAddToQuote={onAddToQuote} />,
    );

    await waitFor(() => expect(screen.getByRole("heading", { name: "Botella Hawaii-Maui" })).toBeInTheDocument());
    const selector = screen.getByRole("combobox", { name: "Color o variante" });
    const optionLabels = screen.getAllByRole("option").map((option) => option.textContent?.trim());
    expect(optionLabels).toEqual(variantCodes.map((code) => `Color por confirmar · Referencia de variante ${code}`));
    expect(new Set(optionLabels).size).toBe(6);
    expect(screen.getByText(`SKU de producto: ${productSku}`)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Botella Hawaii-Maui" })).toHaveAttribute("data-image", imageByIndex[0]);

    fireEvent.change(selector, { target: { value: "2" } });
    await waitFor(() =>
      expect(screen.getByText("Seleccionado: Color por confirmar · Referencia de variante 39312")).toBeInTheDocument(),
    );
    expect(screen.getByRole("img", { name: "Botella Hawaii-Maui" })).toHaveAttribute("data-image", imageByIndex[2]);
    expect(screen.getAllByText(`Stock disponible: ${stockByIndex[2]} piezas`).length).toBeGreaterThan(0);
    expect(screen.getByText(`SKU de producto: ${productSku}`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver imagen 2 de 2" }));
    expect(screen.getByRole("img", { name: "Botella Hawaii-Maui" }))
      .toHaveAttribute("data-image", "https://images.example/t538-shared.webp");
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));
    expect(onAddToQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        productId,
        sku: productSku,
        variantReference: "39312",
        variantOfferId: offerByCode.get("39312"),
        variantIdentityRequired: true,
        imageUrl: imageByIndex[2],
        quantity: 100,
        pricing: expect.objectContaining({ unitPriceBeforeTaxMxn: 12, requestedQuantity: 100 }),
        color: expect.objectContaining({ id: "c2", name: "Color por confirmar", stock: stockByIndex[2] }),
      }),
    );
    expect(onAddToQuote.mock.calls[0]?.[0].color).not.toHaveProperty("variantReference");
  });

  it("muestra el color nombrado de la oferta y el material explícito del producto", async () => {
    const legacyProduct = {
      id: "product-material",
      id_interno: "TEST",
      sku_base: "TEST",
      categoria_principal: "Bebidas",
      datos_generales: {
        nombre: "Botella de prueba",
        descripcion: "Botella. Materiales:&nbsp;PET y polipropileno.",
      },
      variantes: [{ oferta_id: "offer-green", color_nombre: "" }],
      imagenes: [],
      motor_de_personalizacion: null,
      activo: true,
      updated_at: null,
    };
    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: legacyProduct, error: null }),
        }),
      }),
    });
    rpcMock.mockResolvedValue({
      data: [{
        producto_b2b_id: "product-material",
        oferta_id: "offer-green",
        display_sku: "TEST",
        sku_scope: "PRODUCT",
        variant_value: "39050",
        color_code: "39050",
        color_nombre: "Verde manzana",
        material: null,
        stock_status: "disponible",
        stock_qty: 10,
      }],
      error: null,
    });
    render(<ProductDetailView productId="product-material" onBack={vi.fn()} onAddToQuote={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("Botella de prueba")).toBeInTheDocument());
    expect(screen.getByText("Seleccionado: Verde manzana")).toBeInTheDocument();
    expect(screen.getByText("Material del producto")).toBeInTheDocument();
    expect(screen.getByText("PET y polipropileno")).toBeInTheDocument();
  });

  it("mantiene disponibilidad por confirmar cuando cantidad y estado son inconsistentes", async () => {
    const legacyProduct = {
      id: "product-inconsistent-stock",
      id_interno: "INCONSISTENT",
      sku_base: null,
      categoria_principal: "Escritura",
      datos_generales: { nombre: "Producto con stock inconsistente" },
      variantes: [{ oferta_id: "offer-inconsistent", color_nombre: "ROJO" }],
      imagenes: [],
      motor_de_personalizacion: null,
      activo: true,
      updated_at: null,
    };

    fromMock.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: legacyProduct, error: null }),
        }),
      }),
    });
    rpcMock.mockResolvedValue({
      data: [
        {
          producto_b2b_id: "product-inconsistent-stock",
          oferta_id: "offer-inconsistent",
          display_sku: "O 015",
          sku_scope: "PRODUCT",
          variant_value: "ROJO",
          color_code: null,
          color_nombre: "ROJO",
          material: null,
          stock_status: "agotado",
          stock_qty: 12,
        },
      ],
      error: null,
    });

    render(
      <ProductDetailView
        productId="product-inconsistent-stock"
        onBack={vi.fn()}
        onAddToQuote={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("Producto con stock inconsistente")).toBeInTheDocument());
    expect(screen.getAllByText("Disponibilidad por confirmar").length).toBeGreaterThan(0);
    expect(screen.queryByText("Stock disponible: 12 piezas")).not.toBeInTheDocument();
  });
  it("resuelve la oferta exacta del modelo y bloquea una identidad ambigua", async () => {
    const productId = "84b25154-2f84-42e8-8cdb-7f90c39480c5";
    const first = "00000000-0000-0000-0000-000000039294";
    const second = "00000000-0000-0000-0000-000000039057";
    const projected = {
      ...modelRow, model_key: "T538", default_producto_b2b_id: productId,
      selected_variant_sku: "T538-T521",
      variants: ["39294", "39057"].map((value, index) => ({
        producto_b2b_id: productId, sku: "T538-T521", variant_value: value,
        offer_resolution: "exact_offer_resolved", public_eligible: true,
        stock_qty: 14 + index, stock_status: "available",
      })),
    };
    let ambiguous = false;
    rpcMock.mockImplementation(async (name: string, args: { p_variant_value?: string }) => {
      if (name === "get_model_projection_detail_v1") return { data: [projected], error: null };
      if (name === "get_public_model_variant_offer_identity_v1") return {
        data: ambiguous ? [{ oferta_id: first }, { oferta_id: second }]
          : [{ oferta_id: args.p_variant_value === "39057" ? second : first }],
        error: null,
      };
      throw new Error("RPC inesperada");
    });
    const onAddToQuote = vi.fn();
    const view = render(<ProductDetailView productId={productId} modelKey="T538"
      onBack={vi.fn()} onAddToQuote={onAddToQuote} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));
    expect(onAddToQuote).toHaveBeenLastCalledWith(expect.objectContaining({ productId, variantOfferId: first }));
    fireEvent.change(screen.getByRole("combobox", { name: "Color o variante" }), { target: { value: "1" } });
    await waitFor(() => expect(rpcMock).toHaveBeenCalledWith("get_public_model_variant_offer_identity_v1", {
      p_model_key: "T538", p_producto_b2b_id: productId, p_variant_sku: "T538-T521", p_variant_value: "39057",
    }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));
    expect(onAddToQuote).toHaveBeenLastCalledWith(expect.objectContaining({
      productId, variantOfferId: second, variantReference: "39057",
    }));
    view.unmount();
    ambiguous = true;
    render(<ProductDetailView productId={productId} modelKey="T538" onBack={vi.fn()} onAddToQuote={onAddToQuote} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Variante por confirmar" })).toBeDisabled());
    expect(onAddToQuote).toHaveBeenCalledTimes(2);
  });


  it("permite agregar una cantidad superior al stock positivo y avisa del surtido pendiente", async () => {
    const productId = "8b8ca8a9-ddc9-41ae-80db-f8e9dbded36d";
    const offerId = "b548afd8-31e8-4e27-b3cf-62effd63ca1f";
    maybeSingleMock.mockResolvedValue({ data: {
      id: productId, id_interno: "BP190", sku_base: null, categoria_principal: "Bolígrafos",
      datos_generales: { nombre: "Vivid" },
      variantes: [{ sku_variante: "CDO|BP190_AZUL_COLOR_TINTA_NEGRO", color_code: "3059" }],
      imagenes: [], motor_de_personalizacion: null, activo: true, updated_at: null,
    }, error: null });
    rpcMock.mockResolvedValue({ data: [{
      producto_b2b_id: productId, oferta_id: offerId, display_sku: null, sku_scope: "NONE",
      stored_variant_sku: "CDO|BP190_AZUL_COLOR_TINTA_NEGRO", color_code: "3059", color_nombre: "Azul",
      variant_value: "Azul", material: null, stock_status: "disponible", stock_qty: 109,
    }], error: null });
    const onAddToQuote = vi.fn();
    render(<ProductDetailView productId={productId} onBack={vi.fn()} onAddToQuote={onAddToQuote} />);
    await waitFor(() => expect(screen.getByText("Vivid")).toBeInTheDocument());
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cantidad para cotizar" }), { target: { value: "405" } });
    expect(await screen.findByText(/296 piezas adicionales requiere confirmación/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Agregar a mi solicitud" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Agregar a mi solicitud" }));
    expect(onAddToQuote).toHaveBeenCalledWith(expect.objectContaining({ quantity: 405, variantOfferId: offerId }));
  });
});
