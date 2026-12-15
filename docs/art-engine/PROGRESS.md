# Avance · 15 de diciembre de 2026

Rama feature/art-engine-v2, base 9661c9a. Primera evaluación de fases 0–2. Limpieza parcial de fase 4. [Auditoría](../audit/current-architecture.md) · [Limpieza](CLEANUP.md) · [Resultados visuales](VISUAL-REPORT.md).

Ejecutar npm run dev y abrir http://127.0.0.1:3000/art-lab.html. Seleccionar Artístico, alternar motores, pintar con clic, restablecer, cambiar escala o descargar PNG. El laboratorio no guarda proyectos.

- npm test pasó 129/129, incluidos nueve casos de determinismo, diversidad de variantes, cobertura central y conservación de perímetros para 16, 32 y 64 px. npm run build correcto.
- node scripts/art.mjs generó capturas y comprobó edición y restablecimiento en ambos motores. node scripts/review.mjs regression y package verificaron guardado, reapertura, deshacer, exportación PNG y ZIP.
- Con el protocolo de scripts/bench.mjs after . y salida separada para conservar los históricos, p95 de pincel del editor estable de 34,2 / 34,4 / 34,1 ms para 64² / 256² / 512². [Resultados](bench-prod-after.json). El prototipo se midió aparte en una ejecución de tres atlas de 32 px, 30,8 ms sin caché propia. La lectura anterior ya estaba cacheada y no es comparable.
- Queda pendiente la aprobación visual antes de integrar el motor, cambiar interfaces o migrar IA. No se modificó producción.
