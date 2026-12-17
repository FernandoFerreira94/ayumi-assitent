-- 0146 · Chave do widget do celular: só a agenda da própria pessoa, sem valores. Não abre as rotas da Siri.
ALTER TABLE api_tokens DROP CONSTRAINT api_tokens_scope_check;
ALTER TABLE api_tokens ADD CONSTRAINT api_tokens_scope_check CHECK (scope IN ('read', 'widget'));
