FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/orders ./services/orders

RUN npm ci --include-workspace-root --workspace @enterprise-pos/orders-service
RUN npm run build -w @enterprise-pos/orders-service

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/orders/dist ./dist
COPY services/orders/package.json ./package.json
COPY services/orders/.env.example ./.env.example
COPY services/orders/db ./db
EXPOSE 4003
CMD ["node", "dist/src/server.js"]
