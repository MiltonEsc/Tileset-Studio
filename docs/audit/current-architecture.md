# Arquitectura observada · 9661c9a

App.jsx coordina la sesión, el editor y los niveles. EditorWorkspace y useTilesheet crean el atlas. tilesetDefinition reconstruye los proyectos a partir de parámetros, texturas o dibujos y aplica las ediciones guardadas. proceduralGen combina patrones con bordes, tileGenerator transforma dibujos y spritecookGen prepara otro formato de recursos. Comparten responsabilidades parciales, pero sus entradas no son intercambiables.

autotile calcula índices sobre la cuadrícula. tileVariants selecciona variantes, materialArt compone transiciones y composeSheet dibuja a resolución nativa. LevelCanvas usa PixiJS o Canvas 2D según la escena. exportSheet exporta hojas y exportLevel junto con levelPackage resuelve mapas y recursos para motores.

Se revisaron entradas, referencias, módulos de generación, exportación y dependencias. El rastreo estático local de importaciones relativas desde main.jsx encontró 93 módulos de 126 JS/JSX durante la auditoría, incluyendo pruebas y el laboratorio en el total. No detecta por sí solo Workers ni entradas HTML adicionales. Se contrastaron candidatos con git grep y el build. No implica cobertura línea por línea ni telemetría de uso.
