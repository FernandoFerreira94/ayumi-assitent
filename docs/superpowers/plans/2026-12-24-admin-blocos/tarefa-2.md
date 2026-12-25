# Tarefa 2: Suporte

**Files:** Modify `app/admin/suporte/page.tsx`, `features/chamados/ui/AdminTickets.tsx`, `features/suporte-ia/ui/{SupportWhatsAppCard,HumanConversations}.tsx`, `features/support/ui/SupportPhoneForm.tsx`. Test: `tests/unit/{chamados-admin-ui,suporte-ia-card,suporte-ia-human-conversations}.test.tsx`, `tests/e2e/admin.spec.ts`.

**Consome:** `AdminBlock`, `AdminBlockBody`, `adminRow(s)`.

- [ ] Testes: regiões "Chamados" (com a navegação "Situação dos chamados" dentro), "Conexão do WhatsApp" (id `whatsapp-suporte`, situação no cabeçalho) e "Respostas automáticas" (com as duas chaves). Com código de pareamento na tela, ligar "Agente dos chamados" mantém o código.
- [ ] Rodar: falham pelos nomes novos.
- [ ] `SupportWhatsAppCard` devolve dois `AdminBlock` irmãos em fragmento, com o mesmo estado: "Conexão do WhatsApp" (`phone`, `teal`) e "Respostas automáticas" (`sparkles`, `lavender`). O `key` atual da página fica como está.
- [ ] `SupportPhoneForm` vira o bloco "Número mostrado no app" (`eye`, `blue`), rótulo do campo "Número do suporte" e o texto de ajuda atual.
- [ ] `AdminTickets` = bloco "Chamados" (`chat`, `green`) com as três abas em faixa de largura igual e a lista. `HumanConversations` = bloco "Conversas com você" (`user`, `orange`).
- [ ] Página: a partir de `lg`, duas colunas (Chamados e Conversas; Conexão, Respostas e Número). No celular, essa mesma ordem.
- [ ] e2e: trocar `getByLabel("WhatsApp do suporte")` por `getByLabel("Número do suporte")` na tela do admin.
- [ ] Testes passam; commit.
