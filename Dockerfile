# syntax=docker/dockerfile:1
FROM node:22-bookworm

RUN npm install --global pnpm@9.15.9

WORKDIR /app
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/server/package.json apps/server/package.json
RUN PRISMA_SKIP_POSTINSTALL_GENERATE=true pnpm install --frozen-lockfile

COPY --chown=node:node apps/server/ apps/server/
RUN pnpm db:generate && pnpm build:server

ENV NODE_ENV=production
USER node
WORKDIR /app/apps/server
EXPOSE 3000
CMD ["node", "dist/main.js"]
