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
