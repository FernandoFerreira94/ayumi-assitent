-- 0129 · O app passa a ativar e cancelar pacote vendido por link (UPDATE só nas colunas do ciclo do pagamento).
-- Rollback: REVOKE UPDATE (awaiting_cents, link_at, link_sent_at, cancelled_at, expires_on) ON client_packages FROM app_user;
-- Só aditiva: concede privilégio, não muda dados.

GRANT UPDATE (awaiting_cents, link_at, link_sent_at, cancelled_at, expires_on) ON client_packages TO app_user;
