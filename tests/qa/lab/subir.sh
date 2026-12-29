#!/usr/bin/env bash
# Sobe o laboratório: banco qa_test, serviços falsos, app compilado e worker. `subir.sh parar` derruba.
set -euo pipefail
cd "$(dirname "$0")/../../.."
RUN=/tmp/qa-lab; mkdir -p $RUN
parar() { for f in $RUN/*.pid; do [ -f "$f" ] && kill -- -"$(cat "$f")" 2>/dev/null || true; rm -f "$f"; done; }
[ "${1:-}" = parar ] && { parar; exit 0; }
parar
bash scripts/test-db-nuvem.sh >/dev/null
. tests/qa/lab/env.sh
psql -h localhost -p 54331 -U postgres -tAc "select 1 from pg_database where datname='qa_test'" | grep -q 1 || createdb -h localhost -p 54331 -U postgres qa_test
node scripts/migrate.mjs >/dev/null
[ -d .next ] && [ "${QA_BUILD:-}" != 1 ] || pnpm build > $RUN/build.log 2>&1
export NODE_OPTIONS="--require $PWD/tests/qa/lab/fetch-falso.cjs"
setsid node tests/qa/lab/externos.mjs > $RUN/externos.log 2>&1 & echo $! > $RUN/externos.pid
setsid pnpm exec next start -p 3200 > $RUN/app.log 2>&1 & echo $! > $RUN/app.pid
setsid pnpm worker > $RUN/worker.log 2>&1 & echo $! > $RUN/worker.pid
for i in $(seq 60); do curl -sf --noproxy localhost localhost:3200/api/health >/dev/null && break; sleep 1; done
curl -sf --noproxy localhost localhost:3200/api/health && echo " laboratório no ar"
