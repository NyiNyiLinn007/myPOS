FROM node:22-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

FROM base AS deps
COPY package.json package.json
RUN npm ci

FROM deps AS build
COPY tsconfig.json tsconfig.json
COPY src src
COPY openapi openapi
RUN npm run build

FROM base AS runtime
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY .env.example .env.example
EXPOSE 4010
CMD ["node", "dist/server.js"]
