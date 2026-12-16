# Avance · 15 de diciembre de 2026

Rama feature/art-engine-v2, base 9661c9a. Primera evaluación de fases 0–2. Limpieza parcial de fase 4. [Auditoría](../audit/current-architecture.md) · [Limpieza](CLEANUP.md) · [Resultados visuales](VISUAL-REPORT.md).

Ejecutar npm run dev y abrir http://127.0.0.1:3000/art-lab.html. Seleccionar Artístico, alternar motores, pintar con clic, restablecer, cambiar escala o descargar PNG. El laboratorio no guarda proyectos.

- npm test pasó 129/129, incluidos nueve casos de determinismo, diversidad de variantes, cobertura central y conservación de perímetros para 16, 32 y 64 px. npm run build correcto.
- node scripts/art.mjs generó capturas y comprobó edición y restablecimiento en ambos motores. node scripts/review.mjs regression y package verificaron guardado, reapertura, deshacer, exportación PNG y ZIP.
- Con el protocolo de scripts/bench.mjs after . y salida separada para conservar los históricos, p95 de pincel del editor estable de 34,2 / 34,4 / 34,1 ms para 64² / 256² / 512². [Resultados](bench-prod-after.json). El prototipo se midió aparte en una ejecución de tres atlas de 32 px, 30,8 ms sin caché propia. La lectura anterior ya estaba cacheada y no es comparable.
- Queda pendiente la aprobación visual antes de integrar el motor, cambiar interfaces o migrar IA. No se modificó producción.

## Sustitución del motor y UX · 15 de diciembre de 2026

La decisión posterior del usuario sustituye el alcance del prototipo. Se retiró el generador procedural anterior del código y del laboratorio. Las referencias históricas quedan como PNG. El editor, los niveles y la galería reconstruyen definiciones procedurales con el motor artístico. Un proyecto antiguo puede cambiar de aspecto al abrirse. Se mantienen dibujo manual, texturas importadas, overrides y máscaras específicas de SpriteCook.

[Antes](gallery-before.png) · [Después](gallery-after.png) · [23 ejemplos](catalog.png) · [Vista del editor con respuesta GPT simulada](editor-gpt-mock.png)

La sección Crear ofrece GPT, plantillas e importación. La propuesta GPT valida identificador, cinco colores y semilla antes de dibujar el atlas local. Requiere confirmación para aplicar y se bloquea con ediciones manuales. Edición conversacional continua y navegación global de cuatro pasos quedan pendientes. [Configuración y límites del servidor](OPENAI.md).

npm test pasó 130/130. Se sustituyeron cinco pruebas obsoletas de adaptadores y se añadieron seis para la integración nueva. Build correcto. Playwright pasó gallery, gpt, regression, package y materials. La captura ampliada de catálogo expande el panel para mostrar todas las tarjetas. Los controles del editor se probaron sin sesión y con una respuesta simulada. No se realizó una llamada facturable. El benchmark de producción del editor dio 34,2 / 34,3 / 34,1 ms de p95 para 64² / 256² / 512² con terreno estático. [Mediciones](openai-bench-prod-after.json).

## PostgreSQL 17 y Docker Compose · 15 de diciembre de 2026

La [instalación local]( ../DOCKER.md ) reemplaza Supabase y sus funciones. El servidor Node sirve la web en 127.0.0.1:3080 y centraliza las cuentas, documentos y OpenAI. Se archivó el esquema anterior sin acceder a datos remotos. La aplicación utiliza un volumen nuevo.

Pasaron 130 pruebas unitarias y node scripts/check-docker.mjs --restart. Playwright verificó alta, guardado, recarga, aislamiento, cuotas, recuperación, cierre de sesión y persistencia del nivel y la sesión al reiniciar ambos servicios. Sin solicitudes facturables. Falta la clave privada para usar OpenAI en vivo.

## 01 y 02 · Dirección de arte y variación estructural

- El esquema de GPT incorpora controles validados. El editor presenta un terreno conectado y permite ajustar la propuesta localmente. La definición conserva `proceduralParams.art` con versión 1.
- En Blob47 se conservan 48 posiciones de base. Hasta 64 px, con variación activa, se añaden tres variantes por máscara y seis para el relleno, hasta 192 posiciones en total. Las ediciones manuales quedan protegidas. Los ajustes explícitos de motivos de capa tienen prioridad.
- Los documentos sin dirección mantienen sus valores originales. La sección Dirección de arte 2.1 permite activar los ajustes en Pixel Art. Los controles dependen del material.
- [Comparativas y límites](VISUAL-REPORT.md). Pendiente la prueba con una respuesta real de OpenAI.

## Fase 3 · Transiciones y variantes

- Diez pares de césped, tierra, arena, agua y piedra. Blob47 evalúa también diagonales cóncavas, Cardinal-17 usa los cuatro lados y Dual Grid-15 interpola esquinas. Los perfiles conservan extremos comunes. Original queda reservado para el atlas del usuario.
- La cuadrícula de materiales conserva los identificadores 0–5. Piedra usa el 6 y activa la versión 2 de la cuadrícula al guardar. Al retirar la última piedra se vuelve a escribir versión 1. La máscara binaria de ocupación acompaña ambas versiones.
- Las texturas distribuyen doce variantes de superficie por posición. En Blob47 con dirección de arte, la selección estructural separa índices iguales entre vecinos horizontales y verticales de la misma máscara a partir del 50 % de variación. Una pieza manual mantiene prioridad.
- Pasaron las pruebas de vecinos, parches incrementales, historial, guardado, PNG, referencias de atlas y animación del paquete. [Informe visual](VISUAL-REPORT.md).

## Fase 4 · Relieve, iluminación y limpieza

- El terreno de plataformas comparte el perfil de silueta con las raíces. La luz mueve los reflejos sin desplazar los depósitos. El perímetro del campo de roca conserva sus tonos entre variantes.
- Los materiales incorporan sombras de contacto, agrupaciones de color y espuma discontinua. Se corrigió una diferencia entre los extremos de espuma en Dual Grid.
- Se unificaron las comparativas Playwright y se retiraron dos paneles sin consumidores. Véanse [limpieza](CLEANUP.md) y [comparativas](VISUAL-REPORT.md).

## Fase 5 · Crear, Editar, Probar y Exportar

- El área central cambia entre terreno, dibujo, atlas editable y vista del archivo PNG. El generador del PNG comparte la composición con su vista previa.
- Plataformas, Cavernas y Superficie continua tienen cuadrículas temporales de 20 × 8 con historial independiente de hasta 50 acciones por escena. Un arrastre es una sola acción. Los atajos se limitan al lienzo activo.
- El ZIP usa el exportador de niveles con el terreno de prueba como capa sólida. Agregar tileset al nivel crea una capa para pintar con el tileset actual. La prueba sigue separada del nivel del proyecto.
- [Recorrido visual](VISUAL-REPORT.md) y pruebas con `node scripts/phase5.mjs`.

## Fase 6 · Revisión conversacional

Editar con GPT admite propuestas parciales, refinamiento, comparación previa y diez aplicaciones reversibles. El servidor fija el esquema de revisión. El cliente valida los campos y mantiene los valores sin cambios, el bioma, la semilla y los retoques de píxeles. El historial se limita a la sesión de edición. [Uso y privacidad](OPENAI.md) · [Evidencia visual](VISUAL-REPORT.md).

## Escenas completas en Niveles

El cliente y el servidor comparten sceneSpec y sceneBundle. POST /api/scenes valida y reconstruye el nivel para el usuario autenticado. Una transacción enlaza los documentos con sus IDs definitivos y serializa reintentos del mismo identificador. No requiere migraciones.

Verificación local con npm test (171), npm run build, node scripts/check-scenes.mjs, node scripts/check-docker.mjs, node scripts/phase6.mjs, node scripts/review.mjs regression y node scripts/review.mjs package --stone. La prueba de escenas necesita Docker local en el puerto 3080 y crea cuentas temporales. Simula GPT, usa PostgreSQL real y comprueba guardado, reintento, aislamiento, recarga y exportación. [Resultados visuales](VISUAL-REPORT.md).

## Fases 07 y 08

El servidor valida tamaño, formato y paleta antes de reservar cuota. La integración usa la [entrada visual de Responses](https://developers.openai.com/api/docs/guides/images-vision/) y mantiene el esquema de niveles. El navegador extrae objetos de una hoja opcional con el procesado de Assets. El servidor reconstruye el nivel, valida la lista de recortes y aplica los tonos antes de la transacción.

Se verificó con npm test, npm run build y los scripts check-reference.mjs, check-scenes.mjs --moon, check-scenes.mjs y check-art-errors.mjs en Docker local. Las respuestas del proveedor son simuladas.
