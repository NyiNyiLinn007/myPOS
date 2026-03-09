FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/auth ./services/auth

RUN npm ci --include-workspace-root --workspace @enterprise-pos/auth-service
RUN npm run build -w @enterprise-pos/auth-service

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/auth/dist ./dist
COPY services/auth/package.json ./package.json
COPY services/auth/.env.example ./.env.example
COPY services/auth/db ./db
EXPOSE 4001
CMD ["node", "dist/src/server.js"]
