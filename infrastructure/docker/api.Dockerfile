# Development base Dockerfile for OPTICA NestJS API
FROM node:22-alpine AS base

RUN corepack enable && corepack prepare pnpm@10.0.0 --activate

WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* tsconfig.base.json ./
COPY packages ./packages
COPY apps/api/package.json ./apps/api/package.json

RUN pnpm install --frozen-lockfile --filter api... || pnpm install --filter api...

COPY apps/api ./apps/api

RUN pnpm --filter "./packages/*" build && pnpm --filter api build

EXPOSE 4000

CMD ["node", "apps/api/dist/main.js"]
