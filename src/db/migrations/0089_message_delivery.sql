-- 0089 · Situação real de cada mensagem enviada (03/12), como os tiques do WhatsApp: a Evolution avisa pelo evento
-- messages.update quando o WhatsApp recebeu (1 tique), quando chegou no celular do cliente (2 tiques) e quando foi
-- lida (azul). Só colunas novas; mensagens antigas ficam com null (a tela mostra "Enviada", como antes).
ALTER TABLE messages
  ADD COLUMN delivery text CHECK (delivery IN ('pending', 'sent', 'delivered', 'read', 'failed')),
  ADD COLUMN delivery_at timestamptz;
