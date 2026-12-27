#!/usr/bin/env bash
# Sobe o Postgres _test na nuvem (sem Docker) e aplica as migrations. Pode rodar de novo.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=/usr/lib/postgresql/16/bin
DIR=/tmp/pgtest
export DATABASE_URL=postgres://postgres:postgres@localhost:54331/assist_test
mkdir -p "$DIR" && chown postgres "$DIR"
[ -f "$DIR/data/PG_VERSION" ] || su postgres -c "$BIN/initdb -D $DIR/data -A trust" >/dev/null
su postgres -c "$BIN/pg_ctl -D $DIR/data status" >/dev/null ||
  su postgres -c "$BIN/pg_ctl -D $DIR/data -o '-p 54331 -k $DIR' -l $DIR/log start" >/dev/null
psql -h localhost -p 54331 -U postgres -tAc "select 1 from pg_database where datname='assist_test'" | grep -q 1 ||
  su postgres -c "$BIN/createdb -h localhost -p 54331 assist_test"
node scripts/migrate.mjs
echo "export DATABASE_URL=$DATABASE_URL"
