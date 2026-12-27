-- Chave da Siri no app do iPhone: só leitura, separada do widget e dos Atalhos antigos.
ALTER TABLE api_tokens DROP CONSTRAINT api_tokens_scope_check;
ALTER TABLE api_tokens ADD CONSTRAINT api_tokens_scope_check CHECK (scope IN ('read', 'widget', 'siri'));
