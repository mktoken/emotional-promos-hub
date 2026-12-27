# Pruebas locales D-010

Estas pruebas utilizan PostgreSQL en memoria y un cliente Edge simulado. No acceden a Cloud. Desde esta carpeta, con Node.js 24, ejecutar `npm install` y `npm test`.

`fixture.sql` crea datos y roles exclusivamente en la base en memoria. `preflight.sql` es una consulta de diagnóstico de solo lectura. Las migraciones históricas se leen para extraer las funciones de referencia. La migración candidata solo se ejecuta dentro de PGlite.

El ensayo cubre las guardas de instalación, la conservación de resultados anteriores, la comparación con el motor canónico, los límites de nivel y el caso BP190. El manejador Edge se comprueba con autorización, dry-run, escritura shadow simulada e idempotencia. Una prueba de regresión verifica que la tarjeta guarde el precio correspondiente al mínimo cuando el nivel a 250 piezas es diferente. La prueba simulada no sustituye la validación en Deno o Cloud.
