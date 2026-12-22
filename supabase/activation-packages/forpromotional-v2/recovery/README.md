# Recuperación manual de un ciclo interrumpido

Este procedimiento queda pendiente de revisión y autorización operativa. El SQL se ejecuta manualmente con psql y una conexión administrativa autorizada. No se instala como función, cron ni migración automática.

1. Pausar el ciclo y su cron mediante el procedimiento autorizado. Confirmar que no quedan workers ni solicitudes de activación en curso. La base por sí sola no demuestra que el worker terminó.
2. Consultar en modo lectura el run, su candidato, la generación, el release vigente, la evidencia de restauración y los valores actuales. Si faltan los UUID de una respuesta de inicio perdida, localizar el run por su idempotency_key. Registrar una referencia del incidente sin secretos.
3. Elegir explícitamente `abort_before_activation` para un candidato que nunca se activó, incluso si ya quedó marcado como fallido o `confirm_after_activation` para una activación confirmada con evidencia y valores actuales coincidentes.
4. Ejecutar el archivo con los UUID revisados y las variables psql indicadas abajo. El script exige el ciclo pausado, toma los mismos bloqueos transaccionales del ciclo y verifica la relación entre las filas.
5. Revisar el recibo y el estado final. Si el run ya es terminal, verificar el candidato y el release vigentes sin ejecutar la recuperación. El ciclo permanece deshabilitado. Su reanudación requiere una autorización independiente.

Ejemplo para un entorno autorizado con socket local. Las variables deben contener los identificadores revisados y la referencia del incidente.

```sh
psql -X --host="$SOCKET_LOCAL" --dbname="$DB_NAME" --username=postgres \
  --set=run_id="$RUN_ID" --set=candidate_id="$CANDIDATE_ID" \
  --set=action=abort_before_activation --set=worker_stopped=true \
  --set=incident_ref="$INCIDENT_REF" \
  --file=recovery/24_recover_interrupted_forpromotional_cycle.sql
```

Si alguna comprobación falla, la transacción se revierte. Un candidato activo conserva su estado y sus datos. Las discrepancias, los cambios posteriores de release o la falta de evidencia requieren investigación manual. El tiempo transcurrido nunca autoriza un desbloqueo.
