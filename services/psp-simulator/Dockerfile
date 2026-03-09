FROM node:22-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY services/psp-simulator ./services/psp-simulator

RUN npm ci --include-workspace-root --workspace @enterprise-pos/psp-simulator-service
RUN npm run build -w @enterprise-pos/psp-simulator-service

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/services/psp-simulator/dist ./dist
COPY services/psp-simulator/package.json ./package.json
COPY services/psp-simulator/.env.example ./.env.example
COPY services/psp-simulator/db ./db
EXPOSE 4010
CMD ["node", "dist/src/server.js"]
