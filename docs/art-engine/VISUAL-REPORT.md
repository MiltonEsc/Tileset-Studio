# Prueba visual · 4242

![Comparativa](comparison.png)

Piezas ampliadas 8× y recorte de la misma zona a 1×. Escena de 64 × 32 celdas de 32 px, con plataformas, túnel, cuevas, escalones y afloramientos. Todo procede de los generadores locales en Chromium.

| Vista | Anterior | Artístico |
|---|---|---|
| Terreno completo | [2048 × 1024](old-scene1.png) | [2048 × 1024](new-scene1.png) |
| Tres atlas Blob47 | [Anterior](old-atlas1.png) | [Nuevo](new-atlas1.png) |
| Detalle | [1×](old-tiles1.png) · [4×](old-tiles4.png) · [8×](old-tiles8.png) | [1×](new-tiles1.png) · [4×](new-tiles4.png) · [8×](new-tiles8.png) |

Se midieron los píxeles interiores que difieren en color de los cuatro vecinos cardinales en una pieza por material. El césped pasó de 350 a 34, la tierra de 325 a 0 y la piedra de 54 a 3. [Datos](stats.json). Esta medida también cuenta detalles legítimos y no garantiza calidad estética.

La primera iteración repetía el perfil vegetal y producía piedra de mampostería regular. Se variaron ondas, cantidad de hileras y ángulos de fractura. Se añadieron piedras enterradas. La superficie verde ahora distingue la parte jugable del subsuelo. Las juntas minerales siguen mostrando filas y la separación tierra-roca es abrupta. Antes de integrar, probar agrupaciones de varias celdas y transición de material en cortes diagonales.

## Entregas 01 y 02 · Dirección de arte 2.1

Escena Blob47 de 20 × 10 celdas con semilla 4242, bosque, tierra y piedra. La referencia se capturó en ace165c. Se mantienen las máscaras, los materiales y las paletas de entrada. La nueva escena usa hasta 24 colores por material, variación del 85 % y flores en la superficie. Las capturas de 16 px se amplían al doble sin interpolar.

![Comparativa a 16 px](art21-compare16.png)
![Comparativa a 32 px](art21-compare32.png)
![Comparativa a 64 px](art21-compare64.png)

Las raíces cambian de longitud y posición. Las rocas ya no forman hiladas horizontales. Todavía se distinguen repeticiones en extensiones grandes y el contacto entre capas de materiales distintos sigue siendo recto. La prueba de continuidad comprueba la igualdad RGBA entre el perímetro de cada variante y su pieza de origen.

Con Vite en el puerto 3000, ejecutar `node scripts/art21.mjs` para regenerar las comparativas. Una ejecución local tardó 46, 84 y 271 ms respectivamente para generar tres atlas, componerlos y dibujar el mapa. Los tiempos son orientativos y no miden el coste por fotograma.

[Propuesta simulada en el editor](director-mock.png)

## Fase 3 · Materiales contiguos

La escena de 20 × 10 mantiene la geometría y la semilla 4242. La referencia de 513bacb usa el pincel Original con g-stone para representar la piedra. En la nueva captura se usa el pincel Piedra en las mismas celdas. Las demás zonas conservan sus identificadores. Los contornos de tierra, piedra y espuma varían con la posición y vuelven al mismo punto en ambos extremos de cada perfil.

![Materiales a 16 px](phase3-compare16.png)
![Materiales a 32 px](phase3-compare32.png)
![Materiales a 64 px](phase3-compare64.png)

La siguiente serie conserva el escenario de plataformas de la fase 2.1 y sus parámetros. Permite comparar únicamente el reparto de variantes. El corte entre franjas independientes se mantiene. Los contactos orgánicos requieren materiales vecinos en la misma cuadrícula.

[Plataformas a 16 px](phase3-variants16.png) · [Plataformas a 32 px](phase3-variants32.png) · [Plataformas a 64 px](phase3-variants64.png)

Con Vite en el puerto 3000, `node scripts/phase3.mjs` y `node scripts/art21.mjs phase3` regeneran ambas series sin sobrescribir las referencias. En una ejecución local, la composición de las 200 celdas de materiales junto con la preparación del atlas de exportación tardó 19, 33 y 64 ms respectivamente. Los tiempos dependen de la máquina y del estado de la caché.

[Editor de niveles](../visual/materials-level.png) · [Playa exportada](../visual/materials-beach.png) · [Camino de tierra](../visual/materials-path.png)

## Fase 4 · Relieve y sombras de contacto

Referencias capturadas en 4f337db. Las dos series conservan la misma escena de 20 × 10 celdas, la semilla 4242, el tamaño y la posición de la cámara. La vista de 16 px se amplía al doble con vecino más cercano. Cada imagen presenta la fase 3 a la izquierda y la fase 4 a la derecha.

| Escena | 16 px | 32 px | 64 px |
| --- | --- | --- | --- |
| Materiales | [Comparar](phase4-compare16.png) | [Comparar](phase4-compare32.png) | [Comparar](phase4-compare64.png) |
| Plataformas | [Comparar](phase4-platforms16.png) | [Comparar](phase4-platforms32.png) | [Comparar](phase4-platforms64.png) |

En la costa hay arena húmeda, reflejos discontinuos en el interior de las piezas y un perfil común en las uniones. En plataformas, la vegetación y el inicio de las raíces siguen el mismo contorno. La iluminación se calcula al generar los píxeles. Las grandes extensiones de roca conservan algunas formas repetidas y los materiales de capas separadas mantienen sus cortes rectos.

Con Vite en el puerto 3000, ejecutar `node scripts/phase3.mjs --phase4` y `node scripts/art21.mjs phase4`. En una ejecución local la escena de plataformas con tres atlas tardó 41, 75 y 231 ms, y la de materiales con preparación de exportación tardó 18, 37 y 87 ms. Son observaciones de una ejecución, sujetas a la carga del equipo.

## Fase 5 · Editor de tilesets

[Antes y después a 1366 × 768](phase5-compare.png). Ambas capturas parten de Dungeon a 32 px. Se sustituyó el segundo atlas por una vista de terreno y se agruparon los controles según la acción activa.

| Vista | Comprobación |
| --- | --- |
| [Crear](phase5-create.png) | Acceso a GPT, plantillas e importación. La descripción se conserva al cambiar de sección. |
| [Editar](phase5-edit.png) | Atlas ajustado a la zona de trabajo, edición de piezas, controles de color y fotogramas. |
| [Probar](phase5-test.png) | Forest con cuadrícula y un trazo en la fila superior. Se comprueba el historial por escena y la independencia del dibujo. |
| [Exportar](phase5-export.png) | PNG de 16 piezas a 2× y ZIP de la escena a escala original. |

Con Vite en el puerto 3000, ejecutar `node scripts/phase5.mjs`. El recorrido verifica también los tamaños de los PNG estático y animado, las posiciones de las celdas en el mapa Tiled, los archivos para Godot y Unity, los controles en inglés y la navegación a 1024 × 720. No se ejecutaron los motores externos.

## Fase 6 · Comparación de propuestas

Forest, 32 px, semilla 4242, una pieza retocada a mano. Playwright interceptó /api/art con respuestas simuladas. La primera solicitud pedía hierba alta, tonos de noche y cristales turquesa. La segunda redujo raíces y fijó la cantidad de piedras en cero. Los depósitos de tierra siguen visibles. El bosque usa una rampa de tierra independiente de la vegetación.

![Original y segunda propuesta](phase6-pixels.png)

[Primera comparación](phase6-compare.png) · [Refinamiento](phase6-refine.png) · [Resultado aplicado](phase6-applied.png)

Con la aplicación local en el puerto 3080, `node scripts/phase6.mjs` verifica igualdad de píxeles al aplicar, revertir y rehacer. También revisa la definición enviada al guardar, la recuperación tras JSON inválido, el bloqueo de geometría en Solo paleta y una respuesta tardía al cambiar de plantilla. La prueba no evalúa la interpretación de instrucciones por el modelo en vivo.

## Escenas completas con IA

[Editor anterior](scene-before.png) · [Descripción y tamaño](scene-input.png) · [Vista previa guardada](scene-saved.png) · [Nivel abierto y recursos](scene-editor.png)

Bosque de los luceros usa la propuesta fija de scripts/sceneFixture.mjs para reproducir la composición sin consumir créditos. En 48 × 24 celdas de 32 px se combinaron cuatro terrenos y siete tipos de objetos con 83 instancias. La orilla sigue el contorno escalonado de la cuadrícula. Las capturas verifican el renderizado y la integración en el editor. La composición del modelo en vivo puede variar.

![Mapa de Bosque de los luceros](scene-map.png)

## Bosque al atardecer

Comparación reproducible con platformFixture y node scripts/check-scenes.mjs --platform. La base anterior se capturó con la versión 4217966 y la misma respuesta simulada. El ejemplo reconstruye los problemas de la captura del usuario. Se conservaron el tamaño, la semilla, los terrenos y las siete clases de objetos.

[Antes en el editor](platform-before-editor.png) · [Después en el editor](platform-editor.png) · [Prueba de juego](platform-play.png)

![Antes, 8 objetos](platform-before-map.png)

![Después, 44 objetos y el lago descubierto](platform-map.png)

## Props de bosque

Comparación en la biblioteca real con patrones defectuosos reconstruidos a partir de la captura. La referencia se tomó con 03c4caa. El farol conserva el diseño existente. Ejecutar node scripts/check-props.mjs con Docker local para verificar la generación directa sin usar OpenAI.

![Antes](props-before.png)

![Después](props-after.png)

## Sendero de las luciérnagas

[Escena lateral anterior](platform-map.png) · [Nuevo ejemplo](forest-map.png) · [Editor](forest-editor.png) · [Prueba de juego](forest-play.png)

La composición también cambia. Se usa un ejemplo local reproducible en lugar de una respuesta en vivo. Ejecutar node scripts/check-scenes.mjs --forest con Docker local. La prueba verifica que se persisten todas las referencias sin llamadas a OpenAI, que reintentar conserva el nivel y que el ZIP contiene las cinco capas de terreno, el fondo y el atlas de objetos.

![Bosque de plataformas](forest-map.png)

## Santuario de la luna turquesa

El nivel de referencia tenía 2 terrenos y 4 objetos colocados de 10 recursos. El nuevo ejemplo conserva la disposición de las cinco terrazas y las tres pozas, añade islas de musgo y usa 29 instancias. La prueba se reproduce con node scripts/check-scenes.mjs --moon. La composición de un plan nuevo de GPT puede variar.

![Bosque nocturno](moon-map.png)

[Vista previa](moon-saved.png) · [Editor](moon-editor.png) · [Prueba de juego](moon-play.png)

## Santuario animado

La muestra APNG recorre los 24 fotogramas del editor en 1,92 segundos. Para reproducirla, ejecutar node scripts/check-scenes.mjs --moon con Docker y luego node scripts/capture-moon.mjs con Vite local en el puerto 3000.

![Animación del santuario](moon-animation.png)

[Fondo PNG sin objetos](moon-background.png) · [Controles de escena](moon-editor.png) · [Probar](moon-play.png)

## Fases 07 y 08 · Referencia y hoja de objetos

[Formulario anterior](scene-input.png) · [Referencia y colores](reference-input.png) · [Hoja simulada](reference-sheet.png) · [Resultado](reference-result.png)

La prueba usa [el santuario](moon-map.png) como entrada y un plano de prueba basado en su distribución. La hoja se construye con tres sprites del proyecto y una cuarta celda vacía. Tres recortes se guardan en Assets y el hongo conserva su diseño local. El ajuste cromático acerca el pino verde a la paleta azul del bosque. Las imágenes demuestran el procesado y el guardado. No permiten valorar la interpretación visual de un modelo en vivo.

Ejecutar node scripts/check-reference.mjs contra Docker local en el puerto 3080. El script usa una cuenta temporal, procesa la petición con el controlador de arte y sustituye el transporte a OpenAI por respuestas fijas.

## Importación por celdas

[Original](moon-map.png) · [Selección](exact-input.png) · [Resultado](exact-result.png) · [Editor](exact-editor.png) · [PNG exportado](exact-export.png)

Ejecutar node scripts/check-exact.mjs con Docker local. La prueba verifica que se puede separar una región, guardar, recargar y exportar el mismo contenido RGBA sin enviar la imagen al proveedor.
