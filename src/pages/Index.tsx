import "@/styles/public-typography.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import HomeHeader from "@/components/home/HomeHeader";
import LandingView from "@/components/LandingView";
import CatalogView from "@/components/CatalogView";
import ProductDetailView from "@/components/ProductDetailView";
import QuoteCartView from "@/components/QuoteCartView";
import ProjectBriefView from "@/components/ProjectBriefView";
import AssistantWidget from "@/features/assistant/components/AssistantWidget";
import { addQuoteSelection, quoteLineKey, type QuoteSelectionItem, type NewQuoteSelectionItem } from "@/features/quotes/lib/quote-selection";
import { loadQuoteCart, saveQuoteCart, MAX_QUOTE_LINES } from "@/features/quotes/lib/quote-cart-storage";

type ViewType = "landing" | "catalog" | "pdp" | "cart" | "brief";

const createCartId = () => Date.now() + Math.floor(Math.random() * 1_000_000);

const SCROLL_KEY_PREFIX = "catalog-scroll:";

export default function Index() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [quoteCart, setQuoteCart] = useState<QuoteSelectionItem[]>(loadQuoteCart);
  useEffect(() => { saveQuoteCart(quoteCart); }, [quoteCart]);

  const viewParam = searchParams.get("view");
  const currentView: ViewType =
    viewParam === "catalog" || viewParam === "pdp" || viewParam === "cart" || viewParam === "brief" ? viewParam : "landing";
  const selectedProductId = searchParams.get("product");
  const selectedModelKey = searchParams.get("model");
  const selectedVariantSku = searchParams.get("variant");

  const setView = useCallback(
    (v: ViewType) => {
      const next = new URLSearchParams();
      if (v !== "landing") next.set("view", v);
      setSearchParams(next);
    },
    [setSearchParams],
  );

  const addToQuote = (item: NewQuoteSelectionItem) => {
    if (quoteCart.length >= MAX_QUOTE_LINES && !quoteCart.some((line) => quoteLineKey(line) === quoteLineKey(item))) {
      toast.error("La solicitud admite hasta 50 líneas. Quita una para agregar otra.");
      return;
    }
    setQuoteCart((prev) => addQuoteSelection(prev, { ...item, cartId: createCartId() }));
    setView("cart");
  };

  const removeFromQuote = (cartId: number) => {
    setQuoteCart((prev) => prev.filter((item) => item.cartId !== cartId));
  };

  const changeQuoteQuantity = (cartId: number, quantity: number) => {
    setQuoteCart((prev) => prev.map((item) => item.cartId === cartId ? { ...item, quantity, pricing: null } : item));
  };

  const openProduct = (productId: string, modelKey?: string | null, variantSku?: string | null) => {
    const returnTo = `${window.location.pathname}${window.location.search}`;
    try {
      sessionStorage.setItem(`${SCROLL_KEY_PREFIX}${returnTo}`, String(window.scrollY));
    } catch {
      /* ignore */
    }
    const next = new URLSearchParams();
    next.set("view", "pdp");
    next.set("product", productId);
    if (modelKey) next.set("model", modelKey);
    if (modelKey && variantSku?.trim()) next.set("variant", variantSku.trim());
    next.set("returnTo", returnTo);
    setSearchParams(next);
  };

  const backFromProduct = useCallback(() => {
    const returnTo = searchParams.get("returnTo");
    if (returnTo) {
      try {
        const url = new URL(returnTo, window.location.origin);
        navigate(`${url.pathname}${url.search}`);
        return;
      } catch {
        /* ignore */
      }
    }
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    setView("catalog");
  }, [searchParams, navigate, setView]);

  const goToCatalogCategories = useCallback(() => {
    const next = new URLSearchParams();
    next.set("view", "catalog");
    next.set("choose", "categories");
    setSearchParams(next);
  }, [setSearchParams]);

  const pendingSection = useRef<string | null>(null);
  const goToSection = useCallback(
    (id: string) => {
      if (currentView === "landing") {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
        return;
      }
      pendingSection.current = id;
      setView("landing");
    },
    [currentView, setView],
  );
  const goToHowItWorks = useCallback(() => goToSection("proceso"), [goToSection]);
  const goToSolutions = useCallback(() => goToSection("soluciones"), [goToSection]);

  // Scroll al inicio cuando cambia la vista (excepto pdp→catalog, que restaura scroll dentro del catálogo).
  useEffect(() => {
    if (currentView === "landing" && pendingSection.current) {
      const id = pendingSection.current;
      pendingSection.current = null;
      // Espera a que la portada termine de montar (categorías cargan async) antes de desplazar.
      const go = () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
      const t1 = window.setTimeout(go, 400);
      const t2 = window.setTimeout(go, 1200);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
    if (currentView === "landing" || currentView === "cart" || currentView === "brief") {
      window.scrollTo(0, 0);
    }
  }, [currentView]);

  return (
    <div className="min-h-screen bg-surface public-typography text-foreground">
      {/* NAV (B1) */}
      <HomeHeader
        quoteCount={quoteCart.length}
        onLogo={() => setView("landing")}
        onCatalog={goToCatalogCategories}
        onSolutions={goToSolutions}
        onHowItWorks={goToHowItWorks}
        onQuote={() => setView("cart")}
      />

      {/* VIEWS */}
      {currentView === "landing" && (
        <LandingView
          onViewChange={(v) => {
            if (v === "catalog") {
              const next = new URLSearchParams();
              next.set("view", "catalog");
              next.set("choose", "categories");
              setSearchParams(next);
              return;
            }
            setView(v as ViewType);
          }}
        />
      )}
      {currentView === "catalog" && (
        <CatalogView onViewChange={(v) => setView(v as ViewType)} onOpenProduct={openProduct} />
      )}
      {currentView === "pdp" && (
        <ProductDetailView
          productId={selectedProductId}
          modelKey={selectedModelKey}
          variantSku={selectedVariantSku}
          onBack={backFromProduct}
          onAddToQuote={addToQuote}
        />
      )}
      {currentView === "brief" && <ProjectBriefView onBack={() => setView("landing")} />}
      {currentView === "cart" && (
        <QuoteCartView
          cart={quoteCart}
          onRemove={removeFromQuote}
          onQuantityChange={changeQuoteQuantity}
          onBack={() => setView("catalog")}
          onSubmitted={() => setQuoteCart([])}
        />
      )}
      <div className={currentView === "cart" ? "flex items-center justify-center gap-3 py-4 max-sm:[&>button]:static sm:block sm:py-0" : "contents"}>
        {currentView !== "landing" && (
          <a
            href="https://wa.me/5215530311686"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Contactar por WhatsApp"
            className={`${currentView === "cart" ? "static sm:fixed" : "fixed"} bottom-6 right-6 z-50 bg-[#25D366] text-white p-4 rounded-full shadow-[0_10px_25px_rgba(37,211,102,0.5)] hover:scale-110 active:scale-95 transition-all flex items-center justify-center`}
          >
            <MessageCircle size={32} />
          </a>
        )}
        {currentView !== "landing" && currentView !== "brief" && <AssistantWidget />}
      </div>

      {/* Footer Corporativo */}
      <footer className="bg-foreground text-background py-8 px-4">
        <div className="max-w-7xl mx-auto text-center space-y-3">
          <address className="not-italic text-caption opacity-70">
            Sede Operativa: Av. Lomas Verdes 825, Centro Comercial Heliplaza, Loc. 213E. Naucalpan, Edomex. C.P. 53125
          </address>
          <div className="text-caption flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
            <a
              href="tel:+5215530311686"
              aria-label="Llamar al 55 3031 1686"
              className="opacity-80 hover:opacity-100 hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
            >
              📞 55 3031 1686
            </a>
            <span className="opacity-40 hidden sm:inline">|</span>
            <a
              href="mailto:promocionalesemocionales@gmail.com"
              aria-label="Enviar correo a promocionalesemocionales@gmail.com"
              className="opacity-80 hover:opacity-100 hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
            >
              ✉️ promocionalesemocionales@gmail.com
            </a>
          </div>
          <p className="text-caption">
            <a href="/aviso-de-privacidad" className="opacity-80 hover:opacity-100 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded">
              Aviso de Privacidad
            </a>
          </p>
          <p className="text-caption opacity-50 pt-2">
            © {new Date().getFullYear()} Promocionales Emocionales. Todos los derechos reservados.
          </p>
        </div>
      </footer>

    </div>
  );
}
