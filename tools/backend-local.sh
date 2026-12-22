#!/usr/bin/env bash
# Local stand-in for a Supabase project: Postgres + Supabase Auth (GoTrue) + PostgREST behind one tiny gateway.
# Needs: Postgres 15+, and the `auth` and `postgrest` release binaries in $SB. Test use only.
set -e; SB=${SB:-$HOME/sb}; ROOT=$(cd "$(dirname "$0")/.." && pwd); D=${PGDIR:-/tmp/ljpg}; BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); export SECRET=local-test-secret-local-test-secret-1234
rm -rf $D; install -d -o postgres $D; su postgres -c "$BIN/initdb -D $D/db -A trust >/dev/null; $BIN/pg_ctl -D $D/db -o '-p 55432 -k /tmp' -l $D/log -w start >/dev/null"
P="psql -h 127.0.0.1 -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create role authenticator login noinherit; grant anon,authenticated,service_role to authenticator; create role supabase_auth_admin login createrole; create schema auth authorization supabase_auth_admin; alter role supabase_auth_admin set search_path=auth; grant usage on schema public,auth to anon,authenticated,service_role; grant create on database postgres to supabase_auth_admin; create publication supabase_realtime;"
cd $SB; export API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 GOTRUE_API_HOST=127.0.0.1 PORT=9999 GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:55432/postgres?sslmode=disable" GOTRUE_SITE_URL=http://127.0.0.1 GOTRUE_JWT_SECRET=$SECRET GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_JWT_EXP=3600 GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_DISABLE_SIGNUP=false GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DB_MIGRATIONS_PATH=$SB/migrations
./auth migrate > $D/migrate.log 2>&1
nohup ./auth serve > $D/auth.log 2>&1 &
for i in $(seq 40); do curl -sf http://127.0.0.1:9999/health >/dev/null && break; sleep .5; done
$P -c "grant usage on schema auth to anon,authenticated; create or replace function auth.uid() returns uuid language sql stable as \$\$ select nullif(coalesce(current_setting('request.jwt.claim.sub',true),(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')),'')::uuid \$\$; grant execute on function auth.uid() to anon,authenticated;" -f $ROOT/supabase/schema.sql -f $ROOT/supabase/schema.sql
PGRST_DB_URI="postgres://authenticator@127.0.0.1:55432/postgres" PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$SECRET PGRST_SERVER_PORT=9998 nohup $SB/postgrest > $D/rest.log 2>&1 &
nohup node $ROOT/tools/gateway.mjs > $D/gw.log 2>&1 &
sleep 2; echo ready
