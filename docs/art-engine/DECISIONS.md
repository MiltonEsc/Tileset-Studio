# Decisiones

El prototipo usa una entrada HTML independiente para Vite en desarrollo. No modifica el formato de proyecto ni sustituye el generador predeterminado. El tamaño de las formas, la cantidad de masas y las fracturas dependen de la resolución. Las rampas se limitan por material. Los ocho tratamientos de cada pieza usan el hash existente y conservan el perímetro para una misma máscara.

La escena usa computeIndexMap, BITMASK_TO_INDEX y composeNativeSheet. El primer índice nuevo es transparente. El atlas histórico conserva su casilla de previsualización ajedrezada. En ambos casos la escena omite celdas vacías. El tamaño de escena y la clasificación de materiales se comparten. El generador anterior usa semillas internas fijas, de modo que 4242 controla la distribución de variantes y en el motor nuevo también la construcción de formas.

## Sustitución posterior

La petición de retirar el generador anterior reemplaza la decisión inicial de convivencia. proceduralGen.js conserva el contrato de entrada, la composición de imágenes importadas, la caché y las máscaras, y delega el arte en engine/materials.js. Se mantienen las imágenes antiguas de comparación como evidencia. Los campos procedurales de ruido retirados pueden permanecer en proyectos históricos sin volver a activar los algoritmos antiguos.
