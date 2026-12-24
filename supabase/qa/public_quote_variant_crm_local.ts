// Ejecutar solo con el socket privado creado para la prueba SQL local.
// Usa el lector, componente y mapeador reales del CRM sobre el registro PostgreSQL.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QuoteVariantReference } from "../../src/features/crm/components/QuoteVariantReference";
import { parseArticulos } from "../../src/features/crm/lib/cotizacion-format";
import { mapLeadArticulosToItems } from "../../src/features/crm/lib/formal-quote-mapping";

const socket = process.argv[2] ?? "";
if (!/^\/private\/tmp\/pe-quote-crm-[A-Za-z0-9]+$/.test(socket)) {
  throw new Error("Se requiere el socket privado de la instancia de prueba");
}
function sql(query: string): string {
  return execFileSync("psql", [
    "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", socket, "-p", "55439",
    "-U", "pe_local", "-d", "pe_quote_variant_test", "-c", query,
  ], { encoding: "utf8", env: { PATH: process.env.PATH ?? "/opt/homebrew/bin:/usr/bin:/bin" } }).trim();
}
assert.equal(sql("SELECT current_database()='pe_quote_variant_test' AND inet_server_addr() IS NULL"), "t");
const raw = JSON.parse(sql(`
  SELECT articulos_cotizados FROM public.cotizaciones_leads
  WHERE public_request_id='00000000-0000-0000-0000-000000000201'
`));
const displayed = parseArticulos(raw);
assert.deepEqual(displayed.map((line) => line.precio_unitario), [18, 20]);
assert.deepEqual(displayed.map((line) => line.variant.reference), ["39294", "39057"]);
const html = displayed.map((line) => renderToStaticMarkup(createElement(QuoteVariantReference, { variant: line.variant }))).join("");
assert.match(html, /Referencia de variante: 39294/);
assert.match(html, /Referencia de variante: 39057/);
console.log("PASS: registro real leído y referencias renderizadas por el componente CRM");

const items = mapLeadArticulosToItems(raw);
assert.deepEqual(items.map((line) => [line.clave_producto, line.cantidad, line.precio_unitario]), [
  ["T538-T521", 250, 18], ["T538-T521", 100, 20],
]);
assert.deepEqual(items.map((line) => (line.personalizacion as Record<string, unknown>).material), ["PET", "Acero"]);
assert.ok(items.every((line) => Boolean((line.personalizacion as Record<string, unknown>).__product_ref)));
const hex = Buffer.from(JSON.stringify(items), "utf8").toString("hex");
sql(`BEGIN;
  INSERT INTO public.formal_quotes (id,cotizacion_lead_id)
  SELECT '00000000-0000-0000-0000-000000000301',id FROM public.cotizaciones_leads
  WHERE public_request_id='00000000-0000-0000-0000-000000000201';
  INSERT INTO public.formal_quote_items
  SELECT (jsonb_populate_record(NULL::public.formal_quote_items,
    item || jsonb_build_object('id',gen_random_uuid(),'formal_quote_id','00000000-0000-0000-0000-000000000301'))).*
  FROM jsonb_array_elements(convert_from(decode('${hex}','hex'),'UTF8')::jsonb) AS e(item);
  COMMIT;`);
const saved = JSON.parse(sql(`SELECT jsonb_agg(jsonb_build_object(
  'product',product_ref_id,'key',clave_producto,
  'offer',personalizacion->>'oferta_id','reference',personalizacion->>'referencia_variante',
  'quantity',cantidad,'price',precio_unitario,'subtotal',subtotal) ORDER BY position)
  FROM public.formal_quote_items WHERE formal_quote_id='00000000-0000-0000-0000-000000000301'`));
assert.deepEqual(saved, [
  { product: "84b25154-2f84-42e8-8cdb-7f90c39480c5", key: "T538-T521", offer: "00000000-0000-0000-0000-000000039294", reference: "39294", quantity: 250, price: 18, subtotal: 4500 },
  { product: "84b25154-2f84-42e8-8cdb-7f90c39480c5", key: "T538-T521", offer: "00000000-0000-0000-0000-000000039057", reference: "39057", quantity: 100, price: 20, subtotal: 2000 },
]);
console.log("PASS: conversión real del mapeador e inserción local de ambas partidas formales");
