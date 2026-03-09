FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/payments ./services/payments

RUN npm ci --include-workspace-root --workspace @enterprise-pos/payments-service
RUN npm run build -w @enterprise-pos/payments-service

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/payments/dist ./dist
COPY services/payments/package.json ./package.json
COPY services/payments/.env.example ./.env.example
COPY services/payments/db ./db
EXPOSE 4004
CMD ["node", "dist/src/server.js"]
