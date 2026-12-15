FROM node:22-alpine AS build
WORKDIR /studio
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY src src
COPY public public
COPY index.html vite.config.js ./
RUN VITE_LOCAL_API=1 npm run build && npm prune --omit=dev --no-audit

FROM node:22-alpine
WORKDIR /studio
COPY --from=build /studio/node_modules node_modules
COPY --from=build /studio/dist dist
COPY package.json ./
COPY server server
COPY src/core/artSpec.js src/core/direction.js src/core/
COPY src/constants/biomes.js src/constants/
USER node
CMD ["node","server/main.js"]
