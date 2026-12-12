# ---- Stage 1: build the React apps (SamjhaKya + Aether Health at /hospital) and bundle the server ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY aether-health/package.json aether-health/package-lock.json ./aether-health/
RUN npm ci --prefix aether-health --no-audit --no-fund
COPY . .
RUN npm run build

# ---- Stage 2: small runtime (Express serves dist/ + the API) ----
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir -p /app/data
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s --start-period=8s --retries=5 \
  CMD sh -c 'wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1'
CMD ["node", "dist-server/index.mjs"]
