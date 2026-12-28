# Backup diário do banco (serviço cron no Railway; contexto de build = raiz do repo).
# O pg_dump precisa ser da mesma versão do servidor ou mais nova: produção roda Postgres 18.
FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY scripts/backup.ts scripts/
COPY src/lib/backup.ts src/lib/log.ts src/lib/
COPY src/features/admin/ntfy.ts src/features/admin/
RUN pnpm exec esbuild scripts/backup.ts --bundle --platform=node --target=node22 --outfile=backup.cjs

# Imagem oficial do Postgres já traz o pg_dump da versão certa; só falta o Node.
FROM postgres:18-alpine
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /app/backup.cjs /app/backup.cjs
RUN node -e "require('node:zlib')" && pg_dump --version
USER postgres
ENTRYPOINT []
CMD ["node", "/app/backup.cjs"]
