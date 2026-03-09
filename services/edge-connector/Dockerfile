FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/edge-connector ./services/edge-connector

RUN npm ci --include-workspace-root --workspace @enterprise-pos/edge-connector-service
RUN npm run build -w @enterprise-pos/edge-connector-service

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/edge-connector/dist ./dist
COPY services/edge-connector/package.json ./package.json
COPY services/edge-connector/.env.example ./.env.example
COPY services/edge-connector/db ./db

EXPOSE 4011
CMD ["node", "dist/app/server.js"]
