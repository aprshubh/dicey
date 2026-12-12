# syntax=docker/dockerfile:1

FROM --platform=$BUILDPLATFORM node:25-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci

COPY . .
RUN npm run build

FROM nginx:stable-alpine

LABEL org.opencontainers.image.source="https://github.com/aprshubh/Dicey-backend"
LABEL org.opencontainers.image.description="Dicey frontend (Nginx + React SPA)"

RUN apk upgrade --no-cache

COPY --from=build /app/dist /var/www/frontend

EXPOSE 80
