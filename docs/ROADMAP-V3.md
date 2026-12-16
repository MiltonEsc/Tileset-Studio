# Hoja de ruta v3: creación de niveles supervisada

Principio: la IA interpreta y propone; el motor construye, valida y repara. Un resultado defectuoso nunca se da por terminado.

**Foco (2026-12-16): juegos de plataformas 2D con vista lateral.** La creación con IA solo genera niveles de plataformas. Los niveles en vista superior ya guardados se siguen abriendo y editando, pero no se invierte más en ellos.

Se trabaja por bloques, en este orden. Un bloque no empieza hasta que el anterior esté validado.

| Bloque | Contenido | Estado |
|---|---|---|
| 0 | Documento de nivel v3, harness, validadores, reconstrucción con pasos | Hecho |
| 1 | Conjunto de evaluación (10 escenas, anotador, borradores de máscaras) | Hecho en lo básico; las máscaras se revisan a medida que haga falta |
| 2 | **Crear desde una descripción dentro del harness**: la IA propone el plano, el motor construye pieza a pieza, valida recorrido y estructura, repara y pide revisión | En curso |
| 3 | Arte de plataformas de calidad: tilesets laterales (bordes de césped, laterales, esquinas, plataformas flotantes) y props por IA, uno a uno y transparentes, con el estilo de una imagen de referencia | Pendiente |
| 4 | Gameplay de plataformas: física de salto real en la validación, peligros, coleccionables, plataformas móviles, niveles más largos | Pendiente |
| 5 | Luces y efectos configurables | Pendiente |
| 6 | Rediseño del editor en Crear / Editar / Biblioteca / Jugar y exportar | Pendiente |
| 7 | Reconstruir desde una imagen con segmentación precisa (SAM o similar), decidido con `docs/eval` | Aplazado |

**Por qué cambió el orden (2026-12-16):** la evaluación mostró que en escenas generadas por IA el objeto y el fondo comparten paleta, y ningún método por color los separa bien. Generar desde una descripción evita el problema: cada objeto y cada terreno nacen por separado, así que el nivel es editable y verificable por construcción.

## Métricas de aceptación (ajustadas)
- La copia fiel y la reinterpretación editable se miden por separado. La copia fiel exige 100 % de píxeles; la editable, no.
- Los umbrales de segmentación (IoU, detección) se fijan después de medir con `docs/eval`, no antes.
- SAM o un servicio de visión solo se añaden si la medición muestra una mejora clara frente al método local.

## Depende del autor
- Aportar escenas de referencia y revisar las anotaciones (marcar `final`).
- Ejecutar las reconstrucciones que gastan cuota de OpenAI.
