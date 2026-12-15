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
