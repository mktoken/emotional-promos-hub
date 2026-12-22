# ForPromotional 0013–0015

Paquete acotado para revisar el candidato. Las migraciones 0011–0013 conservan sus bytes originales. 0014 es la propuesta de captura por lotes y 0015 la reversión compensatoria.

Los SQL históricos y las copias de funciones incluidos sirven como dependencias de las pruebas y del contexto de recuperación. Este paquete no contiene una secuencia completa de instalación histórica. No ejecutar esos archivos como una secuencia.

Los bloques revisables de la ruta 0014/0015 están en `sql-editor-capture-batches/`. La ruta alternativa de reversión de 0013 en `sql-editor/` es excluyente. La recuperación compensatoria de 0015 está en `recovery/`.

Las pruebas locales se encuentran en `tests/`. La instalación y cualquier reversión requieren autorización independiente.
