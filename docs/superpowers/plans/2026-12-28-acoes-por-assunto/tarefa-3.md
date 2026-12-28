# Tarefa 3: Estabelecimento separado de Meu perfil

**Files**
- Create: `src/app/(app)/ajustes/estabelecimento/page.tsx`, `src/features/salon/{EstablishmentForm,PersonForm}.tsx`; Delete: `src/features/salon/SalonForm.tsx`
- Modify: `src/features/salon/{actions,schema}.ts`, `src/app/(app)/perfil/page.tsx`, `src/features/settings/{sections.ts,summary.tsx}`, `src/features/team/access.ts`, `next.config.ts`, `src/features/reminders/MessagesCenter.tsx`, `src/components/nav/{AppMenu,SideNavProfile}.tsx`, `src/features/search/catalog.ts`, `src/features/suporte-ia/guia/`
- Test: `tests/db/salon-split-save.test.ts`, `tests/unit/{salon-profile,settings-summary,settings-sections,team-access,app-menu}.*`, e2e `endereco`, `ajustes`, `shell`

**Interfaces**
- `savePerson(prev, form)`: só `ownerName` (`personInput = salonInput.pick({ ownerName: true })`).
- `saveEstablishment(prev, form)`: `name`, `businessPhone`, `segments` (`establishmentInput = salonInput.omit({ ownerName: true })`). As duas exigem `salon.settings` e conta gravável, como `saveSalon`, que sai.
- `SECTIONS.estabelecimento = { href: "/ajustes/estabelecimento", title: "Estabelecimento", icon: "home", tint: "orange" }`, 1ª linha da aba Conta. Estado: "<nome> · <rua>, <número>", ou "<nome> · sem endereço".

- [ ] **1. Salvar dividido.** `salon-split-save.test.ts`: `savePerson` muda `owner_name` e mantém nome, telefone e segmentos; `saveEstablishment` mantém `owner_name`; gerente recebe `FORBIDDEN` nas duas.
- [ ] **2. Tela Estabelecimento.** `requireTenantFor("/ajustes/estabelecimento")`; formulário e `AddressCard` na seção `#endereco`; telefone sugerido do WhatsApp como hoje. Entra nas listas escondidas de gerente, recepção e profissional; testar em `team-access`.
- [ ] **3. Linha em Ajustes.** `settings-summary`: responsável vê com e sem endereço; gerente não vê.
- [ ] **4. Meu perfil.** Sem cartão do plano, sem dados do estabelecimento. `ProfilePlanCard` sai se ninguém usar.
- [ ] **5. Endereços antigos.** `next.config.ts`: `/ajustes/endereco` → `/ajustes/estabelecimento#endereco`. `/perfil#endereco` (âncora não chega ao servidor): em Meu perfil, um componente cliente troca a rota quando `location.hash === "#endereco"`, como `LegacyHashRedirect`. Mensagens passa a apontar direto.
- [ ] **6. Ajuda no menu do celular.** Grupo Conta, "Ajuda e suporte" → `/ajustes/suporte`, para todos os papéis, com o número de respostas novas se `menu-data` já o entregar. Só no `AppMenu`: no menu lateral ela já está no cartão do avatar. Com ela na tela, Ajustes não acende.
- [ ] **7. Fechar.** Dica do menu do avatar sem "estabelecimento" e "endereço"; busca com "Estabelecimento"; fichas; suíte; e2e; commit e PR.
