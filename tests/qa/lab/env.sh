# Ambiente do laboratório. Só valores falsos.
export QA_APP=http://localhost:3200
export DATABASE_URL=postgres://postgres:postgres@localhost:54331/qa_test
export BETTER_AUTH_URL=http://localhost:3200 BETTER_AUTH_SECRET=qa-secret-qa-secret-qa-secret-qa-secret
export EVOLUTION_URL=http://localhost:4010 EVOLUTION_API_KEY=qa
export ANTHROPIC_BASE_URL=http://localhost:4010/anthropic ANTHROPIC_API_KEY=qa-falsa
export RESEND_API_KEY=qa EMAIL_FROM="Bubbly <qa@example.test>"
export MP_ENABLED=true MP_CLIENT_ID=qa MP_CLIENT_SECRET=qa MP_WEBHOOK_SECRET=qa-mp-secret
export BILLING_ENABLED=true MP_BILLING_ACCESS_TOKEN=qa MP_BILLING_WEBHOOK_SECRET=qa-mp-billing-secret
export ADMIN_USER_IDS=qa-admin
export NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1
unset ANTHROPIC_AUTH_TOKEN
