FROM node:22-alpine AS build
WORKDIR /app

ARG VITE_API_BASE_URL=http://localhost:4000
ARG VITE_EDGE_WS_URL=ws://127.0.0.1:4107/rpc/v1
ARG VITE_DEV_TENANT_ID=11111111-1111-1111-1111-111111111111
ARG VITE_DEV_SUB=cashier.demo
ARG VITE_DEV_ROLES=tenant_admin,store_manager,cashier
ARG VITE_DEV_SCOPES=gateway:read,catalog:read,orders:read,orders:write,payments:read,payments:write,inventory:read
ARG VITE_DEV_TOKEN_TYPE=user
ARG VITE_DEFAULT_STORE_ID=22222222-2222-2222-2222-222222222222
ARG VITE_DEFAULT_CURRENCY=MMK
ARG VITE_PAYMENT_PROVIDER=psp-sim
ARG VITE_PAYMENT_TOKEN=sim_tok_pos_ui

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_EDGE_WS_URL=$VITE_EDGE_WS_URL
ENV VITE_DEV_TENANT_ID=$VITE_DEV_TENANT_ID
ENV VITE_DEV_SUB=$VITE_DEV_SUB
ENV VITE_DEV_ROLES=$VITE_DEV_ROLES
ENV VITE_DEV_SCOPES=$VITE_DEV_SCOPES
ENV VITE_DEV_TOKEN_TYPE=$VITE_DEV_TOKEN_TYPE
ENV VITE_DEFAULT_STORE_ID=$VITE_DEFAULT_STORE_ID
ENV VITE_DEFAULT_CURRENCY=$VITE_DEFAULT_CURRENCY
ENV VITE_PAYMENT_PROVIDER=$VITE_PAYMENT_PROVIDER
ENV VITE_PAYMENT_TOKEN=$VITE_PAYMENT_TOKEN

COPY package*.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY web/pos-ui ./web/pos-ui
RUN npm ci --include-workspace-root --workspace @enterprise-pos/pos-ui

RUN npm run build -w @enterprise-pos/pos-ui

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN npm install -g serve@14.2.4

COPY --from=build /app/web/pos-ui/dist ./dist

EXPOSE 4173
CMD ["serve", "-s", "dist", "-l", "4173"]
