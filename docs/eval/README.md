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

| Escena | Estado | Notas |
|---|---|---|
| moon-grotto | borrador | 17 objetos y 11 zonas de terreno anotados por inspección visual (±4 px). Todavía sin máscaras de píxel. |

Objetivo del plan: entre 10 y 20 escenas en estado `final`, de estilos distintos, antes de comparar con SAM. Con una sola escena en borrador, los números sirven para comparar cambios entre sí, no como valores absolutos.
