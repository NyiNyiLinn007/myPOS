FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/api-gateway ./services/api-gateway

RUN npm ci --include-workspace-root --workspace @enterprise-pos/api-gateway-service
RUN npm run build -w @enterprise-pos/api-gateway-service

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/api-gateway/dist ./dist
COPY services/api-gateway/package.json ./package.json
COPY services/api-gateway/.env.example ./.env.example
COPY services/api-gateway/db ./db

EXPOSE 4000
CMD ["node", "dist/src/server.js"]
