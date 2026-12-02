# Development base Dockerfile for OPTICA Next.js Web
FROM node:22-alpine AS base

RUN corepack enable && corepack prepare pnpm@10.0.0 --activate

WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* tsconfig.base.json ./
COPY packages ./packages
COPY apps/web/package.json ./apps/web/package.json

RUN pnpm install --frozen-lockfile --filter web... || pnpm install --filter web...

COPY apps/web ./apps/web

RUN pnpm --filter "./packages/*" build && pnpm --filter web build

EXPOSE 3000

CMD ["pnpm", "--filter", "web", "start"]
