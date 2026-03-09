FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/catalog ./services/catalog

RUN npm ci --include-workspace-root --workspace @enterprise-pos/catalog-service
RUN npm run build -w @enterprise-pos/catalog-service

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/catalog/dist ./dist
COPY services/catalog/package.json ./package.json
COPY services/catalog/.env.example ./.env.example
COPY services/catalog/db ./db
EXPOSE 4002
CMD ["node", "dist/src/server.js"]
