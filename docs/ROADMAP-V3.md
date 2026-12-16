# Hoja de ruta v3: creación de niveles supervisada

Principio: la IA interpreta y propone; el motor construye, valida y repara. Un resultado defectuoso nunca se da por terminado.

Se trabaja por bloques, en este orden. Un bloque no empieza hasta que el anterior esté validado.

| Bloque | Contenido (fases de la propuesta) | Estado |
|---|---|---|
| 0 | Documento de nivel v3, harness, validadores, reconstrucción con pasos (01, 02) | Hecho |
| 1 | Conjunto de evaluación: escenas, máscaras, predicciones reales; decidir SAM (03, 04) | En curso |
| 2 | Segmentación por objeto en el harness ("reintentar este elemento"), fondo en varios planos (04, 05) | Pendiente |
| 3 | Materiales reutilizables extraídos de la imagen y biblioteca (06, 07) | Pendiente |
| 4 | Gameplay: colisiones, recorrido, autocorrección, niveles grandes generados (09, 10) | Pendiente |
| 5 | Luces y efectos configurables (08) | Pendiente |
| 6 | Rediseño del editor en Crear / Editar / Biblioteca / Jugar y exportar (11) | Pendiente |

## Métricas de aceptación (ajustadas)
- La copia fiel y la reinterpretación editable se miden por separado. La copia fiel exige 100 % de píxeles; la editable, no.
- Los umbrales de segmentación (IoU, detección) se fijan después de medir con `docs/eval`, no antes.
- SAM o un servicio de visión solo se añaden si la medición muestra una mejora clara frente al método local.

## Depende del autor
- Aportar escenas de referencia y revisar las anotaciones (marcar `final`).
- Ejecutar las reconstrucciones que gastan cuota de OpenAI.
