# Conjunto de evaluación

Escenas anotadas a mano para medir la separación de objetos y la detección de terreno con números, y para decidir con datos si hace falta un modelo de segmentación (SAM) o un servicio de visión aparte.

## Ejecutar

```bash
node scripts/eval.mjs            # tabla + docs/eval/results.json
node scripts/eval.mjs --overlay  # además escribe <escena>/overlay.png para revisar la anotación
```

El script no llama a ninguna API. Mide:

1. **Silueta local** (`objectMask.silhouette`): dentro de cada caja anotada, ampliada 6 px, calcula la IoU entre la caja anotada y la caja de la silueta. Indica si el método por contraste encuentra la extensión del objeto. Mide la extensión, no la forma píxel a píxel.
2. **Superficies locales** (`imageLevel.detectSurfaces`): recall y precisión de las celdas de 32 px donde empieza el suelo o una plataforma, con una celda de tolerancia.
3. **Inventarios del modelo**: cada `predictions/<método>.json` de la escena, con el esquema `inventoryFormat` de `decomposition.js` y coordenadas de 0 a 1000. Se emparejan con las cajas anotadas por IoU ≥ 0,5 y se mide recall, precisión, IoU media y los objetos que faltan. Para registrar una predicción real, guarda la respuesta `inventory` de una reconstrucción.

## Pintar máscaras

1. `npm run dev` y abre `http://localhost:3000/eval-annotator.html`.
2. Carga `scene.png` y `annotation.json` de la escena.
3. Elige un objeto de la lista y pinta su silueta. El pincel añade con el clic izquierdo y borra con el derecho. El relleno inunda por color, solo dentro de la caja del objeto, según la tolerancia.
4. Pinta lo que es el objeto según tu criterio, no lo que crees que detectaría el algoritmo. Si no, la medida queda sesgada a favor del método local.
5. Pulsa "Exportar (zip)" y descomprime el zip en la carpeta de la escena. Contiene `annotation.json`, con el campo `mask` en cada objeto, y la carpeta `masks/`.
6. Para seguir otro día, vuelve a cargar los dos archivos y arrastra los PNG de `masks/` sobre la página.

Con máscaras, el script también mide la IoU de forma de la silueta local dentro de la caja ampliada.

### Borradores automáticos

`node scripts/draft-masks.mjs <escena>...` crea un primer borrador de máscaras para corregir a mano. No usa la silueta por contraste: marca como objeto los colores que no aparecen en un anillo de fondo alrededor de la caja. Las máscaras quedan con `"maskStatus": "draft-auto"` y **el script de evaluación no las usa para medir**. Cuando retocas una en el anotador y exportas, pierde esa marca y pasa a contar.

En las escenas generadas con IA el borrador acierta en torno a la mitad de los objetos. Falla cuando el objeto comparte colores con el fondo (troncos, tocones, cascadas, faroles sobre vegetación). Hay borradores en crystal-mine, green-forest y dungeon.

## Registrar una predicción del modelo

Después de una reconstrucción ("Crear con IA" → "Reconstruir por capas con IA"), pulsa "Inventario para evaluación". Guarda el archivo como `docs/eval/scenes/<id>/predictions/openai.json`. La imagen tiene que ser la misma `scene.png` de la escena.

## Añadir una escena

```
docs/eval/scenes/<id>/
  scene.png          # PNG de 8 bits sin entrelazar
  annotation.json
  predictions/       # opcional
```

`annotation.json`:

```json
{
  "image": "scene.png", "width": 1536, "height": 864,
  "status": "draft | final",
  "objects": [{"label": "Portal", "box": [left, top, right, bottom], "size": "small|medium|large"}],
  "terrain": [{"kind": "ground|platform|water", "polygon": [[x, y], ...]}]
}
```

- Las cajas están en píxeles de la imagen. `right` y `bottom` son exclusivos.
- Anota cada instancia por separado.
- Las cajas van ajustadas al objeto y terminan en la superficie del suelo.
- Revisa siempre `overlay.png`: objetos en amarillo, terreno en rojo y agua en azul.

## Estado

10 escenas, todas en borrador. Cajas y terreno anotados a mano por inspección visual (±6 px); todavía sin máscaras de píxel ni predicciones del modelo.

| Escena | Estilo | Objetos |
|---|---|---|
| moon-grotto | gruta nocturna, plataformas (app) | 17 |
| violet-ruins | ruinas violetas, lava morada | 10 |
| desert-oasis | desierto sobre fondo de cuadrícula | 15 |
| canyon-sunset | cañón al atardecer | 16 |
| night-jungle | jungla nocturna con cascadas | 19 |
| green-forest | bosque diurno | 16 |
| crystal-mine | mina de cristales | 21 |
| dungeon | mazmorra | 13 |
| desert-temple | templo en el desierto | 14 |
| volcano | volcán con lava | 16 |

Criterio común: solo objetos del plano jugable. Se excluyen el fondo lejano (planetas, ruinas a lo lejos) y la vegetación menuda. Los líquidos (agua, lava) cuentan como `water`.

## Primeros resultados (método local, sin máscaras)

- **Silueta por contraste:** en las 9 escenas generadas con IA, la IoU de caja media (0,76–0,84) apenas supera la de devolver el recorte entero (+0,01 a +0,05), y la silueta conserva el 60–78 % del recorte. Es decir: con fondos detallados, el método local casi no aísla el objeto. La métrica de cajas no basta para cuantificarlo; hacen falta las máscaras.
- **Bordes superiores del terreno:** recall 0,61–1,0 y precisión 0,50–0,92. Los peores casos son canyon-sunset y desert-temple, donde hay arena y bordes dorados parecidos al terreno.

Mientras todas las escenas estén en borrador, estos números sirven para comparar métodos entre sí, no como valores absolutos.
