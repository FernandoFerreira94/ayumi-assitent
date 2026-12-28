-- Devolver a conversa para a IA: o que a pessoa escreveu antes desta hora não cala mais a IA (espera de 12 h).
-- Só acrescenta uma coluna vazia; o código antigo a ignora.
-- Rollback: ALTER TABLE ai_conversations DROP COLUMN given_back_at;

ALTER TABLE ai_conversations ADD COLUMN given_back_at timestamptz;
