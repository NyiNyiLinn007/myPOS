FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/reconciliation ./services/reconciliation

RUN npm ci --include-workspace-root --workspace @enterprise-pos/reconciliation-service
RUN npm run build -w @enterprise-pos/reconciliation-service

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/reconciliation/dist ./dist
COPY services/reconciliation/package.json ./package.json
COPY services/reconciliation/.env.example ./.env.example
COPY services/reconciliation/db ./db
EXPOSE 4005
CMD ["node", "dist/src/server.js"]
