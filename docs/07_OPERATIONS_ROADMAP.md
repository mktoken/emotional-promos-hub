# ROADMAP OPERATIVO — OPERACIÓN PRIMERO

## Decisión de prioridad

La prioridad formal del proyecto es **OPERACIÓN PRIMERO**: comenzar a utilizar la plataforma comercialmente con el flujo estable disponible, mientras Pricing de Conversión, Super Agente, inteligencia comercial y WhatsApp evolucionan incrementalmente sin bloquear la operación.

La utilización comercial controlada desde esta baseline no equivale a un lanzamiento público. El lanzamiento público, la promoción activa, las campañas de adquisición y el escalamiento significativo de tráfico requieren cerrar previamente `CHK-BRAND-WEB-1`.

Reglas permanentes:

- producción estable no se detiene por desarrollos futuros;
- nuevas funciones usan shadow mode o feature flags cuando corresponda;
- cambios backward compatible, activación gradual y rollback disponible;
- ningún flujo estable se sustituye antes de PASS;
- P2 y posteriores no bloquean P0 salvo dependencia real;
- cada corrección sigue Construir → Validar → Documentar → Cerrar subcheckpoint → Commit/push → Verificar sincronización.

### Regla vinculante PE-OPS-001 — prioridad comparativa (D-037, 2026-11-09)

Complementa OPERACIÓN PRIMERO; no sustituye fases ni prioridades.

- Toda auditoría, prueba, reparación, integración, desarrollo, gasto o actividad debe demostrar **antes**, con evidencia, por qué es la siguiente acción de mayor valor frente a las alternativas del backlog.
- Requisitos: (a) riesgo o beneficio concreto; (b) por qué ahora; (c) efecto demostrable de posponer; (d) entregable funcional verificable o decisión desbloqueada; (e) costo, recursos y créditos; (f) criterio de cierre único; (g) responsable y entorno; (h) dictamen GO / NO-GO / CONDICIONADO.
- Sin prioridad comparativa acreditada: **NO-GO o POSPONER**.
- Excepción proporcionada: seguridad, privacidad, datos, integridad de precios/financiera y continuidad ante riesgo crítico demostrado, aunque no genere ventas inmediatas.
- Auditorías solo si cambian una decisión o reducen un riesgo material; no encadenarlas ni reabrir cierres sin evidencia nueva.
- Estados: PROPUESTO → DESARROLLADO → INSTALADO → VERIFICADO. El avance se mide por capacidad útil verificada y resultados operativos, no por documentos, prompts o commits.
- La dirección debe objetar al propietario o a los especialistas cuando la evidencia lo exige.
- Se aplican las escalas P0/P1/P2 y R0/R1/R2 existentes.

## Metodología de entrega acotada — registro 2026-12-15

### Objetivo y límites

Priorizar una experiencia comercial útil y rentable. Conservar la navegación y el diseño aprobados, mantener una autoridad de precios y comprobar la versión que recibe el comprador. Aplicar PE-OPS-001 y D-037 en cada decisión. Los controles G01–G06 siguen siendo los existentes.

El mandato de registrar la metodología no autoriza cambios funcionales, SQL, activaciones, publicación, campañas, gasto ni modificaciones de datos. Cada cambio que afecte esos destinos requiere autorización específica. Las fases siguientes orientan el trabajo y pueden ajustarse según evidencia y prioridad comparativa.

### Secuencia y criterios de cierre

| Corte | Entregable | Criterio de cierre |
|---|---|---|
| 0. Versión | Conciliar la versión de GitHub, Lovable y el artefacto servido, con evidencia fechada. | Identificar el SHA servido y su relación con la candidata. Si no hay evidencia autorizada, cerrar este intento como CONDICIONADO y registrar el bloqueo concreto. |
| 1. Experiencia | Validar en la versión identificada la Home, catálogo, filtros, ficha y rutas de solicitud. Reutilizar los cierres B1–B4 y Ruta B cuando correspondan al artefacto. | Dos recorridos trazables en móvil y escritorio, categorías reales, estados de error y navegación accesible. Las escrituras de prueba requieren entorno y autorización específicos. Registrar el alcance que no se pudo verificar. |
| 2. Precios | Solo si la prioridad comparativa lo justifica, contrastar V2, el simulador de conversión y el candidato G4 con casos reproducibles. | Resultados coherentes de costo, cantidad, MOQ, unidad, subtotal y redondeo. Comparables identificados y vigentes cuando existan. Sin benchmark suficiente, informar la limitación y conservar el cálculo autorizado. No activar el candidato por superar pruebas locales. |
| 3. Entrega | Preparar un cambio pequeño y reversible únicamente si un hallazgo justifica intervenir. | Contratos y regresiones focales pasan en el entorno declarado, evidencia vinculada al SHA, reversión definida y decisión de publicación separada. El cierre global de Brand/Web sigue siendo requisito para promoción amplia. |

Los cortes no son una cadena de proyectos obligatorios. Pricing competitivo, buscador global y asesor IA mantienen su prioridad y estado propios. Una carencia independiente no bloquea la operación controlada. Un riesgo crítico demostrado de seguridad, privacidad, continuidad o integridad comercial sí puede bloquear el alcance afectado.

### Método de cada cambio

1. Recuperar decisión, contrato y evidencia existentes. Comparar el beneficio de intervenir con mantener el estado actual y con la alternativa más cercana. Registrar costo, entorno, responsable, riesgo de posponer y dictamen GO, NO-GO o CONDICIONADO.
2. Fijar un solo problema, archivos permitidos, resultado esperado y criterio de cierre. Identificar qué autoridades y contratos quedan protegidos. Estimar recursos y créditos antes de ejecutar.
3. Preparar casos deterministas y comprobar primero la solución aislada. Separar evidencia estática, pruebas con datos sintéticos, integración y verificación real. Ninguna clase implica por sí sola un PASS de producción.
4. Cuando corresponda, ejecutar regresiones focales y revisar el diff, el SHA y las dependencias. Si aparece un conflicto material, detener solo el alcance afectado y registrar la decisión necesaria.
5. Registrar resultado y límites en el estado y la evidencia existentes. Cerrar el corte o dejar un bloqueo concreto. Repriorizar el siguiente corte con PE-OPS-001. La promoción y el rollback conservan sus autorizaciones específicas.

### Reglas de integridad comercial

- Conservar la autoridad de Pricing V2, búsqueda, stock, identidad de variantes y solicitudes. No replicar cálculos comerciales en la interfaz.
- Separar la política progresiva aprobada, el simulador de conversión y G4 V2. La instalación privada o una simulación no autorizan precios públicos.
- En G4, comprobar fuentes y escalas de la oferta exacta, mínimos, anclas, índices y el efecto del redondeo. Contrastar los resultados de SQL y TypeScript cuando ambos expresen el mismo contrato.
- Comparar competidores con producto y condiciones homologables, cantidad, moneda, IVA, impresión, envío, disponibilidad y fecha. Si los datos o el margen autorizado impiden competir, registrar la excepción y solicitar decisión comercial antes de cambiar la regla.
- Medir errores de navegación, solicitudes válidas y diferencias de precio con el alcance y el entorno declarados. Definir una línea base antes de fijar metas de conversión.

### Siguiente acción única

El intento de conciliación queda CONDICIONADO. GitHub y los metadatos de Lovable identifican referencias distintas y no acreditan el SHA servido. En el Preview del editor, la Home abrió y el formulario de proyecto fue visible. El catálogo mostró un error al abrirse y tras un reintento. El SHA del Preview no está acreditado. La evidencia de alcance limitado consta en `docs/10_QA_EVIDENCE.md`.

GO para diagnóstico focal de solo lectura del catálogo en ese Preview. Priorizarlo por el bloqueo observado en la exploración de productos. Revisar el error y su relación con el consumidor y las RPC de búsqueda usando evidencia autorizada y sin exponer credenciales. En el código revisado, la búsqueda por modelo recurre a la búsqueda de productos cuando corresponde. La coincidencia estática de argumentos no demuestra que las funciones estén disponibles en el entorno.

Cerrar el diagnóstico al identificar la causa con evidencia del entorno o al documentar exactamente qué evidencia falta. Si se identifica una causa, proponer el cambio mínimo con pruebas y reversión. Cualquier modificación, SQL o despliegue requiere autorización específica. La identificación del SHA servido sigue pendiente para decidir el lanzamiento.

## Prioridades

| Prioridad | Frente | Estado de alcance |
|---|---|---|
| P0 | Web operativa | Baseline usable; validación interactiva completa aún parcial |
| P1 | Flujo comercial base | Implementado y validado en el caso QA; frescura y operación general requieren control |
| P2 | Super Agente Web | QA interna y piloto Web cliente local/controlado E2E PASS; canal público y escritura CRM anónima no habilitados |
| P3 | Sector Intelligence | Dos playbooks piloto estructurados y validados; no es investigación masiva |
| P4 | Company Intelligence | Perfil QA reutilizable y perfil mínimo de empresa nueva validados; no es producto CRM general |
| P5 | WhatsApp | Canal manual validado en QA; IA no construida |
| P6 | Pricing competitivo México | Shadow mode PASS en repositorio; no productivo |
| P7 | Aprendizaje comercial | No construido; no ML |

## Gate de lanzamiento público — CHK-BRAND-WEB-1

### Redefinición de marca, comunicación y experiencia web

`CHK-BRAND-WEB-1` es un checkpoint pendiente y obligatorio antes de cualquier lanzamiento público, promoción activa, campaña de adquisición o escalamiento significativo de tráfico hacia `articulospromocionales.vip`. No es un simple rediseño estético y no bloquea la operación interna, la atención comercial controlada, el desarrollo del Super Agente, QA, CRM ni Pricing shadow.

El trabajo debe partir de la historia real de Promocionales Emocionales, su posicionamiento histórico, el nuevo modelo de negocio, el Plan de negocio PromoPro B2B, la línea de promocionales estándar, la línea de kits/soluciones, la estrategia de marketing, el comportamiento del mercado mexicano, el análisis de competencia, Google Ads/GA4 históricos cuando aporten evidencia, Super Agente y Pricing de Conversión.

El gate mínimo de aprobación debe cubrir:

1. Posicionamiento actualizado y propuesta de valor.
2. Mensajes principales, hero/home y arquitectura de comunicación.
3. Identidad visual, jerarquía y experiencia visual.
4. Señales de confianza y diferenciación frente a la competencia mexicana.
5. Comunicación adecuada para pequeños compradores, PyMEs, grandes empresas y compradores corporativos.
6. Integración conceptual de catálogo, atención inmediata, Super Agente, Pricing competitivo, kits, soluciones B2B y trayectoria histórica.
7. QA desktop/mobile antes de lanzamiento.

La percepción objetivo debe combinar profesionalismo, confianza, trayectoria, tecnología, servicio, velocidad, claridad, competitividad y diferenciación: una empresa grande debe poder confiar en la plataforma, y un comprador de cantidades accesibles debe sentir que el sitio también es para él.

## Baseline operativa CHK-OPS-1

### Critical path

```text
Home → catálogo/búsqueda → ficha → selección/cantidad → solicitud
→ prospecto → oportunidad → cotización → PDF → seguimiento
```

| Flujo | Estado | Prioridad | Evidencia / límite |
|---|---|---:|---|
| Home público | PASS | P0 | HTTP 200 y evidencia histórica de producción |
| Catálogo y búsqueda | PARCIAL | P0/P1 | Catálogo validado; carga/paginación intermitentes en diagnóstico previo |
| Ficha, imágenes y variantes | PARCIAL | P1 | Flujo implementado; disponibilidad/frescura de imágenes y fichas no certificada actualmente |
| Cantidad, precio y estado comercial | PARCIAL | P0/P1 | V2 es autoridad; precio/stock runtime por proveedor no comprobado en este corte |
| Solicitud pública | PASS | P0 | RPC, validaciones, idempotencia y flujo QA comprobados |
| Prospecto CRM | PASS | P0 | Solicitud QA llegó al CRM |
| Oportunidad | PASS | P1 | Flujo QA comprobado; trazabilidad post-envío parcial |
| Cotización formal | PASS | P0/P1 | `COT-2026-00008` emitida y validada |
| PDF producto-only | PASS | P0/P1 | PDF QA generado, recibido y abierto |
| Impresión/personalización | PARCIAL | P1 | Motor y campos existen; costo/precio aplicado a una cotización real no comprobado |
| Seguimiento | PARCIAL | P1/P2 | Persistencia QA comprobada; próxima acción estructurada e historial completos pendientes |
| Gmail | PASS controlado | P1 | E2E real QA; no extrapolar a cualquier destinatario |
| WhatsApp | PASS controlado | P1 | E2E real QA con PDF; operación sigue manual |
| Auth/login/recuperación | PASS | P0/P1 | AUTH-1 y AUTH-2 documentados |
| Roles y permisos detallados | PARCIAL | P1/P2 | Navegación por roles existe; matriz completa no certificada |
| Rutas públicas HTTP | PASS limitado | P0 | `/`, `/login`, `/crm`, `/catalogo` responden 200; HTTP no prueba interacción autenticada |
| Release productiva exacta | NO COMPROBADO | P1 | El shell publicado responde; el asset no demuestra por sí solo qué commit está desplegado |

## P0

No se encontró un P0 reproducible en esta auditoría. La web pública responde, el critical path existe en código y la evidencia QA cubre solicitud, CRM, cotización, PDF y comunicaciones controladas.

Esto no equivale a certificar cada ejecución comercial ni la frescura de proveedores. Los estados `request_quote`, `unresolved` y `unavailable` deben respetarse.

## P1 y gestión operativa

Los riesgos P1 no se corrigen con un rediseño en esta misión porque no hay defecto determinista aislado y algunos requieren datos runtime o decisión de negocio:

- validar manualmente precio/stock cuando el producto sea importante para una oportunidad;
- no prometer impresión hasta confirmar técnica, compatibilidad y precio;
- tratar Gmail/WhatsApp como acciones manuales y revisar destinatario;
- registrar seguimiento aunque la próxima acción estructurada aún sea parcial;
- no tratar HTTP 200 como prueba de sesión CRM o despliegue exacto.

Si alguno se convierte en fallo reproducible que impida vender, abrir un subcheckpoint P0/P1 focalizado.

## Qué podemos utilizar YA

### Validado

- mostrar Home y catálogo público;
- seleccionar productos, cantidad y observaciones;
- recibir solicitud pública;
- crear prospecto y oportunidad;
- trabajar cotizaciones en CRM;
- emitir cotización formal;
- generar PDF de producto-only;
- preparar y ejecutar comunicaciones manuales con autorización, como en QA;
- guardar seguimiento básico;
- usar login y recuperación.

### Implementado pero no validado de forma general

- frescura actual de stock/precios por proveedor;
- disponibilidad completa de imágenes y fichas;
- impresión cotizada de extremo a extremo;
- matriz completa de permisos por rol;
- release exacta actualmente servida en producción;
- cobertura general de Gmail/WhatsApp fuera del caso QA.

### No disponible todavía

- Super Agente completo;
- inteligencia sectorial cargada;
- perfiles de empresa persistentes como producto;
- WhatsApp AI;
- Pricing de Conversión productivo;
- aprendizaje comercial o Expected Profit con datos reales.

## Fases del roadmap

### Fase 0 — Web operativa

Mantener el critical path usable, observar P0/P1, aplicar solo correcciones focales y reversibles, y conservar la autoridad V2.

### Fase 1 — Super Agente Web

Solicitud simple, expediente estructurado, producto real, alternativas, CRM y cotización borrador con human handoff. `CHK-AI-SALES-1` cerró **PASS para el caso QA acotado** con `COT-2026-00009`; `CHK-AI-SALES-2` cerró **PASS del piloto Web cliente local/controlado** con BOOKRAFT Royal Blue, 50→80, prospecto QA reutilizado, oportunidad nueva y `COT-2026-00010` en `BORRADOR`, sin emisión ni envío. El piloto no está publicado ni permite escritura CRM anónima; un canal público para clientes reales requiere autorización posterior.

### Fase 2 — Multiproducto + CRM + cotización borrador

`CHK-AI-SALES-3` implementó y validó líneas independientes de producto, referencias naturales, precio/stock por producto, modificación/retiro/reingreso, contexto único de oportunidad y conciliación de partidas en un único borrador. El E2E runtime local controlado usó tres productos reales, una oportunidad y `COT-2026-00011` en `BORRADOR`; persistencia, partidas, totales, handoff y QA desktop/mobile pasaron. Suite completa 134/134, tipos, lint dirigido y builds normal/QA pasan. El checkpoint queda **CERRADO / PASS**; no se desplegó el piloto y kits siguen sin validación independiente.

### Fase 3 — Sector Intelligence + Company Intelligence + visión

`CHK-AI-SALES-4` cerró **PASS** para la primera capa de inteligencia comercial sin visión: dos playbooks piloto sustentados por documentación interna, perfil QA reutilizable, perfil mínimo sin hechos inventados, provenance/confidence/last_verified, composición separada con Opportunity Context, razones comerciales, kit conceptual y cross-sell limitado a categorías. El E2E creó `COT-2026-00013` en `BORRADOR` con dos partidas reales y handoff enriquecido. No se construyó crawler, investigación externa masiva, visión, WhatsApp AI, Pricing nuevo ni producto CRM general de perfiles.

### Fase 4 — WhatsApp

Mismo cerebro central, consentimiento, identidad del contacto, handoff y controles de envío.

### Fase 5 — Pricing competitivo México + price match + enterprise

Canasta real, parámetros aprobados, benchmark normalizado, activación gradual del motor shadow y revisión enterprise.

### Fase 6 — Won/Lost + Expected Profit + aprendizaje

Telemetría de resultados, pérdidas, descuentos, utilidad y lead source. ML queda fuera hasta contar con datos suficientes y gobierno.

## Estimaciones de esfuerzo

Son estimaciones de ingeniería basadas en la estructura actual, no compromisos calendario.

| Frente | Tiempo para utilizar | Tiempo para madurar |
|---|---:|---:|
| Baseline operativa y guardrails | 1–2 días | 1–2 semanas de operación observada |
| Corrección P0 focal | 0.5–3 días por defecto | 1 semana de QA y monitoreo |
| Super Agente Web simple | 1–2 semanas | 3–6 semanas |
| Multiproducto + CRM + borrador | 1–2 semanas | 4–8 semanas |
| Sector Intelligence | 1–2 semanas para 5 playbooks | 4–8 semanas |
| Company Intelligence | 1–2 semanas para perfil mínimo | 4–8 semanas |
| Visión e imágenes | 1–2 semanas para captura/clasificación | 4–10 semanas |
| WhatsApp con el mismo agente | 1–2 semanas para handoff controlado | 4–8 semanas |

## CHK-AI-SALES-5 — Visión y documentos comerciales

**Estado:** **CLOSED / PASS para E2E visual QA controlado (2026-09-29)**.

Se implementó intake QA/local de imágenes y PDF comercial simple con validación de MIME, tamaño y nombre; preview, tipo, estado, confidence, provenance, UNKNOWN explícito, eliminación previa al guardado, asociación a una o varias product lines y handoff CRM. La capa no sustituye catálogo, pricing V2, stock ni revisión humana de impresión. No modifica Pricing Conversion, G4, producción, Lovable, Supabase, WhatsApp ni `CHK-BRAND-WEB-1`.

El E2E QA controlado del 2026-09-29 validó fixture visual neutral, motor OpenAI V1, catálogo real, candidato pre-pricing sin cantidad/precio, selección explícita, cantidad 50, MOQ 44, Pricing V2, stock observado, product line, oportunidad/cotización `BORRADOR` y handoff humano. Disponibilidad final e impresión quedaron por confirmar; no hubo emisión ni comunicación. El detalle está en `docs/10_QA_EVIDENCE.md`. El PASS no incluye runtime de logo/competidor ni exposición pública.

## Próximo checkpoint

`CHK-AI-SALES-1`, `CHK-AI-SALES-2`, `CHK-AI-SALES-3` y `CHK-AI-SALES-4` quedan **CERRADOS / PASS** dentro de sus alcances QA controlados. `CHK-AI-SALES-5` queda **CLOSED / PASS** para el E2E visual QA controlado documentado; no se autoriza exponer ni desplegar el piloto al público. Pricing de Conversión, G4 e impresión automatizada permanecen fuera de producción; el lanzamiento público sigue condicionado al cierre de `CHK-BRAND-WEB-1`, que se registra como próximo frente mayor y no se inicia en este cierre.
