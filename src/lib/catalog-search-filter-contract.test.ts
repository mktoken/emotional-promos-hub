import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readMigration = (name: string) => readFileSync(resolve(process.cwd(), "supabase/migrations", name), "utf8");
const previous = readMigration("20261014110000_catalog_search_products_canonical_visibility_v1.sql");
const proposed = readMigration("20261224090000_catalog_search_require_query_match_v1.sql");
const bypass = `        OR (
          eq.effective_category_slug IS NOT NULL
          AND bp.categoria_slug = eq.effective_category_slug
        )
`;

describe("contrato de la migración de búsqueda propuesta", () => {
  it("elimina el acceso por categoría como sustituto de la coincidencia de texto", () => {
    expect(previous.split(bypass)).toHaveLength(2);
    expect(proposed).not.toContain(bypass);
    expect(proposed).toContain("OR bp.search_text LIKE '%' || replace(eq.q, ' ', '%') || '%'");
    expect(proposed).toContain("OR bp.subcategoria_slug = eq.requested_subcategory_slug");
    const body = (sql: string) => sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION")).trimEnd();
    expect(body(proposed)).toBe(body(previous).replace(bypass, ""));
  });
});
