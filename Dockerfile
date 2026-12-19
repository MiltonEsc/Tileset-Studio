FROM node:22-alpine AS build
WORKDIR /studio
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY src src
COPY index.html vite.config.js ./
RUN VITE_LOCAL_API=1 npm run build && npm prune --omit=dev --no-audit

FROM node:22-alpine
WORKDIR /studio
COPY --from=build /studio/node_modules node_modules
COPY --from=build /studio/dist dist
COPY package.json ./
COPY server server
COPY src/core/artSpec.js src/core/direction.js src/core/
COPY src/core/platformVision.js src/core/decomposition.js src/core/objectMask.js src/core/imageLevel.js src/core/referenceTones.js src/core/sceneReference.js src/core/sceneArtwork.js src/core/sceneDirection.js src/core/moonProps.js src/core/platformSprites.js src/core/sceneProps.js src/core/sceneSpec.js src/core/sceneBundle.js src/core/profileArt.js src/core/proceduralProps.js src/core/canvasUtils.js src/core/tileVariants.js src/core/materialTiles.js src/core/quilt.js src/core/cartoon.js src/core/backLayer.js src/core/imageResize.js src/core/materialGrid.js src/core/playtest.js src/core/
COPY src/core/harness/repair.js src/core/harness/
COPY src/core/planCritique.js src/core/styleSheet.js src/core/
COPY src/engine/structural.js src/engine/
COPY src/lib/serialize.js src/lib/
COPY src/constants/biomes.js src/constants/bitmaskTable.js src/constants/platformMaterials.js src/constants/
USER node
CMD ["node","server/main.js"]
