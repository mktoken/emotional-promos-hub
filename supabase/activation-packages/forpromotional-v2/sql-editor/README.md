# ForPromotional 0013 — revisión para SQL Editor

Estos archivos se prepararon y probaron localmente en PostgreSQL 17.6. No se conectaron a Lovable ni a producción.

## Condiciones previas

- Autorización específica de instalación o reversión. El ciclo automático debe estar deshabilitado y no debe haber ciclos en ejecución ni candidatos en construcción o certificados.
- El migrador Drizzle debe estar detenido durante la operación. La sesión necesita permisos sobre la función y el respaldo 0012, acceso al esquema y registro Drizzle, capacidad de bloqueo exclusivo del registro y uso de su secuencia.
- El editor debe enviar el bloque DO completo, conservando las comillas de dólar y el contenido UTF-8. Los permisos y el comportamiento del editor real siguen pendientes de confirmar.
- El historial debe coincidir exactamente con la etapa esperada. Una discrepancia, falta de permisos o bloqueo detiene el bloque. No se corrige el historial manualmente.

## Avance

1. Revisar el SHA-256 de los archivos con shasum -a 256 -c SHA256SUMS desde este directorio.
2. Ejecutar reconcile_history_readonly.sql completo. Debe reconocer 0012.
3. Con autorización, ejecutar 0013_apply_with_drizzle.sql como un único bloque. El SQL comprueba el historial 0000–0012, valida el SHA-256 del contenido 0013, aplica la migración e inserta su hash y timestamp en la misma transacción PostgreSQL.
4. Ejecutar de nuevo la conciliación. Debe reconocer 0013. Una segunda aplicación se rechaza.

## Reversión compensatoria

1. Requiere autorización independiente. Ejecutar 0014_rollback_with_drizzle.sql completo solo desde el estado 0013 reconocido.
2. El bloque restaura la definición anterior mediante la migración compensatoria 0014 y añade su registro. Conserva las filas 0011–0013.
3. La conciliación debe reconocer 0014. Antes de reanudar Drizzle, incorporar el archivo canónico 0014_forpromotional_capture_hash_once_rollback.sql en drizzle/migrations/ y añadir exactamente journal_0014_entry.json al journal canónico mediante el cambio autorizado. No añadir 0014 al journal activo si se conserva 0013.

### Referencia histórica de 0007

El asiento con timestamp 1791774395037 conserva el hash aplicado
22c6737dec9cc16ed3981f1390234aea61165cf4a90b851ccffb882f854a3aca.
La referencia comunicada para esa versión es el commit
ae1dd7b4862601799a67e2e30d5bcfab25a57a23. El archivo 0007 actual
tiene el hash posterior 4636df6a64d8651e748ef190fa47c17403b7cf09833c947c01685a7a74d357a6.
Los bloques esperan el hash histórico aplicado. No cambian el archivo 0007
ni corrigen el registro histórico.

Las fechas de Drizzle son los valores when del journal, no la hora de ejecución. El identificador serial puede tener saltos después de un fallo. La conciliación compara hash y timestamp.

## Alcance

Los bloques no modifican precios, cron, G4/CDO ni activan ciclos. El bloqueo y la transacción pertenecen a PostgreSQL. Una reversión fallida conserva las definiciones y filas anteriores. La secuencia de IDs puede avanzar sin dejar una fila.

La prueba local se ejecuta con python3 tests/forpromotional-sql-editor-0013-postgres.py --pg-bin /ruta/postgresql-17.6/bin desde el directorio del paquete ForPromotional. El ensayo de captura usa tests/forpromotional-capture-performance-postgres.py con la misma opción.
