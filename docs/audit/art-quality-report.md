# Diagnóstico visual

Las piezas de g-grass y g-dirt activan ditherStrength 0,16, patrones y borde texturizado. drawTile superpone estas operaciones. Las variaciones de luminosidad y los píxeles pequeños compiten por la misma superficie. La piedra g-stone desactiva el tramado, pero el patrón cobble acentúa las juntas en cada repetición. Por ello quitar únicamente el tramado no corrige los tres materiales.

La ruta heredada de makeFillVariants reorienta el interior, incluida la iluminación. La ruta de motivos ya coloca formas y merece reutilizarse. composeNativeSheet escribe ImageData directamente. El grano aparece en el bitmap antes del escalado. La reducción de zoom puede añadir diferencias de muestreo, como se midió en T13.

[Comparación y metodología](../art-engine/VISUAL-REPORT.md)
