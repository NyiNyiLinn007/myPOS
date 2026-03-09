FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/notifications ./services/notifications

RUN npm ci --include-workspace-root --workspace @enterprise-pos/notifications-service
RUN npm run build -w @enterprise-pos/notifications-service

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/notifications/dist ./dist
COPY services/notifications/package.json ./package.json
COPY services/notifications/.env.example ./.env.example
COPY services/notifications/db ./db
EXPOSE 4006
CMD ["node", "dist/src/server.js"]
