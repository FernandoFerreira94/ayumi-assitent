-- 0111 · Bolha, o bot de WhatsApp da própria Bubbly (vendas e suporte a quem ainda não é cliente).
-- Só tabelas novas; nada existente muda. Tabelas da plataforma (sem salão): só o servidor (dono do banco)
-- lê e escreve. app_user não recebe GRANT e o RLS fica ligado sem política, então ele não vê nada.
-- Guarda de 90 dias (LGPD): purgeBolha apaga mensagens antigas e contatos que ficaram sem mensagem.

CREATE TABLE bolha_contacts (
  phone text PRIMARY KEY,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  -- PARAR: não manda mais nada até a pessoa voltar a falar
  opted_out_at timestamptz,
  -- ATENDENTE: bot calado até este horário
  human_until timestamptz
);
CREATE INDEX bolha_contacts_last ON bolha_contacts (last_message_at);

CREATE TABLE bolha_messages (
  -- Entrada usa o id do WhatsApp (dedupe de webhook repetido); saída usa "out:<uuid>"
  id text PRIMARY KEY,
  phone text NOT NULL REFERENCES bolha_contacts(phone) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('in', 'out')),
  kind text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bolha_messages_phone ON bolha_messages (phone, created_at DESC, id DESC);
CREATE INDEX bolha_messages_created ON bolha_messages (created_at);
-- Limite diário de respostas da IA
CREATE INDEX bolha_messages_ai ON bolha_messages (created_at) WHERE role = 'out' AND kind = 'ai';

ALTER TABLE bolha_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bolha_messages ENABLE ROW LEVEL SECURITY;
