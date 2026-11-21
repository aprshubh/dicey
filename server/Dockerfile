# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine AS production

LABEL org.opencontainers.image.source="https://github.com/shubh/dicey-backend"
LABEL org.opencontainers.image.description="Dicey API backend"

ENV NODE_ENV=production HOST=0.0.0.0 PORT=10000
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev
COPY --from=build --chown=node:node /app/dist ./dist

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:10000/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

USER node
EXPOSE 10000
CMD ["node", "--enable-source-maps", "dist/server.js"]
