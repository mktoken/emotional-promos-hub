# ForPromotional 0014 y 0015 para SQL Editor

La revisión modifica solo la propuesta 0014/0015 aún no instalada. Si una versión anterior de 0014 ya figura en el historial, deténgase y prepare una nueva migración compensatoria versionada. No sustituya el SQL aplicado.

Estos bloques corresponden a la ruta de captura por lotes. La reversión opcional de 0013 que figura en el directorio `sql-editor` pertenece a otra ruta. No combine ambas rutas.

## Condiciones previas

- Solicitar autorización independiente para avanzar o revertir. Este paquete no autoriza una instalación.
- Deshabilitar el ciclo automático, impedir nuevas invocaciones de ambos handlers y confirmar que terminaron los workers y escritores en curso. Resolver cualquier corrida o candidato pendiente mediante el procedimiento autorizado. Las guardas rechazan ciclos activos.
- Detener el migrador Drizzle durante toda la operación. Confirmar el historial real y la ruta de migración elegida.
- Confirmar el rol efectivo del editor. Necesita acceso al esquema y al registro Drizzle, permiso para insertar y bloquear el registro, uso de su secuencia, y propiedad o permisos DDL suficientes sobre los objetos afectados. La reversión exige que el rol sea propietario de las tablas de captura. La seguridad por filas del registro debe permitir una lectura completa.
- Confirmar que el editor envía cada bloque DO íntegro y conserva UTF-8 y las comillas de dólar. Los límites de duración y tamaño del editor real siguen pendientes de verificar.

## Avance autorizado

1. Verificar `shasum -a 256 -c SHA256SUMS` desde este directorio.
2. Ejecutar `reconcile_capture_batches_readonly.sql` completo. Debe reconocer 0013 y la ausencia de objetos de captura por lotes.
3. Ejecutar `0014_capture_batches_apply_with_drizzle.sql` completo. El bloque comprueba el historial exacto, bloquea el registro, verifica el hash del SQL canónico y aplica SQL y asiento en una sola transacción.
4. Repetir la conciliación. Debe reconocer 0014. Una segunda aplicación se rechaza.
5. Mantener el ciclo deshabilitado hasta instalar y verificar, mediante autorización independiente, las versiones correspondientes de ambos handlers Edge. No habilitar escritores con versiones de Edge y base incompatibles.

## Reversión coordinada autorizada

1. Deshabilitar el ciclo y bloquear nuevas invocaciones de ambos handlers. Confirmar el drenaje de workers y escritores y la ausencia de candidatos pendientes.
2. Verificar la conciliación en 0014 y los hashes. Ejecutar `0015_capture_batches_rollback_with_drizzle.sql` completo. La reversión guarda las sesiones y filas de captura en el esquema privado, retira las funciones protegidas y registra 0015 dentro de la misma transacción.
3. Verificar la conciliación en 0015. Restaurar ambos handlers y sus módulos compartidos a la versión compatible anterior a 0014 antes de permitir nuevas invocaciones. Conservar la evidencia archivada.
4. Antes de reanudar Drizzle, incorporar el SQL compensatorio de `recovery/0015_forpromotional_capture_batches_rollback.sql` a `drizzle/migrations` y su entrada `recovery/journal_0015_capture_batches_rollback.json` al journal canónico mediante el cambio autorizado. No registrar 0015 si se conserva 0014.

El asiento histórico 0007 conserva el hash aplicado `22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca` y timestamp `1791774395037`. El hash posterior del archivo 0007 no se acepta. Los timestamps son los del journal y no la hora de ejecución. Los identificadores seriales pueden tener saltos.

Los bloques no cambian cron, precios ni G4/CDO. Un fallo de SQL o del asiento revierte los cambios transaccionales. Un fallo o pérdida de respuesta del editor requiere conciliar antes de cualquier reintento. La conciliación devuelve una fila visible con PASS o STOP, el historial reconocido, la presencia de abort_candidate_v2 y recover_cycle_v2, y sus permisos relevantes. Si el rol no puede leer el registro, la consulta falla. Si RLS puede filtrar filas, devuelve STOP. Las migraciones ejecutan además las guardas de definición y permisos. Las garantías del editor y su rol efectivo requieren evidencia operativa propia.

## Recuperación de una corrida abandonada

La función `pe_forpromotional_recover_cycle_v2` queda reservada al propietario de los objetos. No se concede ejecución a Edge, service_role, anon ni authenticated. No hay desbloqueo por antigüedad ni invocación automática.

Antes de usarla, un operador autorizado debe detener y verificar los workers, pausar el ciclo y el cron correspondiente, e identificar de forma independiente el run y su candidato. El parámetro `worker_stopped` registra esa verificación externa. Si no puede confirmarse, se detiene la operación.

La invocación manual requiere UUID reales verificados, acción explícita y referencia de incidente de 8 a 200 caracteres. La firma es `pe_forpromotional_recover_cycle_v2(run_id, candidate_id, action, worker_stopped, incident_ref)`.

- `abort_before_activation` exige que el candidato no esté activo, que la versión base siga vigente y que no exista evidencia de publicación. Cierra candidato, generación y corrida en una transacción. Conserva las filas parciales.
- `confirm_after_activation` exige candidato activo, versión publicada, evidencia de restauración, política y valores vigentes concordantes. Solo confirma la corrida. Si hay discrepancias, requiere investigación manual.
- La repetición con la misma referencia y acción devuelve el recibo ya registrado. Mantener el ciclo pausado hasta verificar el resultado. Un nuevo intento debe pasar por el inicio diario normal.

## Ensayos locales

Los arneses están en `tests/forpromotional-capture-integrated-local.py` y `tests/forpromotional-sql-editor-0014-0015-postgres.py`. Requieren PostgreSQL 17.6, PostgREST 13.0.7, Deno y Node con soporte de eliminación de tipos. La caché del SDK fijado debe estar preparada antes del ensayo. Los procesos solo usan socket Unix y loopback.

El ensayo integrado ejecuta los handlers reales con Deno local y PostgREST. El proveedor y las credenciales son sintéticos. Inyecta una interrupción en el segundo lote, comprueba el cierre de candidato, generación y corrida, y controla el reintento con un reloj de prueba. Prueba terminación forzada antes de completar un lote y después de confirmar la activación. Mide el ciclo completo, la certificación y el CPU/RSS de los procesos Deno. Registra CPU de usuario y sistema por invocación de sync, con solicitudes secuenciales. El delta del proceso incluye trabajo de fondo. No mide el runtime ni los límites administrados de Supabase Edge. La memoria es el máximo muestreado cada 0,5 segundos y puede omitir picos.

El ensayo SQL Editor verifica la secuencia del registro, el rechazo de conflictos y repeticiones, permisos, RLS, fallos de inserción del registro y conservación de 200 filas parciales en la reversión. Los ensayos generan sus propias instancias y las eliminan al terminar.
