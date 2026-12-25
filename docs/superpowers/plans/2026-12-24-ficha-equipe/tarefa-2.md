# Tarefa 2: Ficha nova

**Files:**
- Create: `src/features/team/ProfileActions.tsx` (Agendar, WhatsApp e o menu "Mais")
- Modify: `src/features/team/TeamProfile.tsx`, `TeamChart.tsx`, `TeamList.tsx`, `ProClientsBlock.tsx`, `ProfessionalSheet.tsx`, `src/components/ui/Icon.tsx`
- Test: `tests/unit/team-list-overview.test.tsx`

**Interfaces:**
- Consumes (Tarefa 1): `hasTrend`, `showMonth`, `teamLine`, `hoursLine`.
- Produces:
  - `ProfileActions({ t, activeCount, onBook, onDeactivate }: { t: TeamMember; activeCount: number; onBook: () => void; onDeactivate: () => void })`
  - `TeamProfile`: `onBook` passa a ser obrigatório; entram `activeCount: number` e `onClients: () => void`; sai `onChanged`.
  - `TeamChart({ values, color, labels }: { values: number[]; color: string; labels: string[] })`
  - `Sheet` de `TeamList` ganha `{ kind: "clients"; id: string }`.

## Conteúdo, de cima para baixo

1. **Cabeçalho:** `Dot` no tamanho novo `lg` (60 px), nome em `h2` com `truncate`, linha do vínculo e `NowLine`. O selo só aparece para Gerente e Recepção. Dono: "Você · Responsável". Outros: `bondText` sem o trecho do convite. A gerente não vê a linha do vínculo.
2. **Faixa do convite:** só se `t.active && t.access === null`.
   - Pendente: título "Ainda não entrou no app", texto "Convite vale até DD/MM", botão "Reenviar convite".
   - Travado: mesmo título, texto "Convite travado por códigos errados", botão "Reenviar convite".
   - Sem convite: título "Ainda sem acesso ao app", botão "Convidar".
   - O botão chama `onEdit("role")`. A linha "Acesso ao app" do cadastro sai, e o `NowLine` some quando `now.kind === "invite"`.
3. **`ProfileActions`:**
   - Agendar (`btn-tint`, largura toda) para quem está ativo.
   - WhatsApp: link com `handoffUrl(dígitos, "", useIsWide())` de `messaging/AppHandoff`, `target="_blank"` e `rel="noopener noreferrer"`. Só com telefone, pessoa ativa e que não seja o dono.
   - Mais: nunca para o dono. Itens: "Ver na Gestão" (`/gestao`, só com `activeCount >= 2`) e "Desativar <nome>", em vermelho.
   - Desativado: só o botão "Reativar <nome>", que chama `onDeactivate`.
4. **Cartão do mês** (`showMonth`): rótulo "A pagar / A receber / Recebido em <mês>" e valor grande com `MONEY_TONE`. A gerente vê "Em <mês>", sem valor. Números: atendimentos (singular com 1) com ▲/▼ só se `delta` não for null, recebido quando `kind !== "received"`, e ocupação quando não for null.
5. **Barras** (`hasTrend`), dentro do mesmo cartão: `TeamChart` vira 6 barras SVG na cor da pessoa, com opacidade .3 e a última cheia com o número em cima. Cada barra tem `<title>`, e o SVG mantém o `aria-label` atual. Embaixo, `teamLine` com a média do mês atual (`teamMonths.at(-1)`). Essa linha aparece mesmo sem barras.
6. **Cadastro:** `<ul aria-label="Cadastro">` em um cartão só, com divisórias. Cada linha tem ícone branco em quadrado de fundo cheio, título, valor com `truncate` e `chevronRight`. Ordem: Nome e cor, Horários (`hoursLine`), Papel, Vínculo, Como recebe, Clientes. Valor de Nome e cor: "<nome> · <cor>" com o nome da cor em `SERVICE_COLORS`; sem cor, só o nome.
   - Clientes (só com `t.clients`): valor "N atendidos · M trazidos de fora", `aria-label="Abrir Clientes"`, chama `onClients`.

## Menu "Mais"

Lista posicionada abaixo do botão, dentro da ficha. Botão com `aria-haspopup="menu"` e `aria-expanded`; lista com `role="menu"` e `data-pro-menu`; itens com `role="menuitem"`. Ao abrir, o foco vai para o primeiro item. Setas ↑/↓ andam. Esc, Tab ou toque fora fecham; Esc devolve o foco ao botão.

O vaul escuta Esc no documento, então `stopPropagation` não basta. Em `TeamList`, o `Drawer.Content` recebe `onEscapeKeyDown={(e) => { if (document.querySelector("[data-pro-menu]")) e.preventDefault(); }}`. O menu fecha no próprio `keydown`.

## `TeamList` e clientes

- `onBook`: `setOpen(false)` e depois `openNewAppointment({ professionalId: t.id })`, em qualquer largura (mesmo padrão de `hours/WhoSheet.tsx`).
- `onClients`: `show({ kind: "clients", id })`. A folha mostra `ProClientsBlock` e um botão "Voltar" (`quiet`) que chama `done`. `current` passa a cobrir `clients`.
- `ProClientsBlock`: título e `aria-label` "Clientes"; "Ela recebe um aviso e decide" vira "A pessoa recebe um aviso e decide", no toast e no texto.
- `ProfessionalSheet`: remova `hoursSummary` se ficar sem uso; a linha de horários da edição passa a usar `hoursLine`.
- `Icon.tsx`: novo ícone `bars`, `<path d="M5 20v-6M12 20V5M19 20v-9" />`. Use um existente se já houver equivalente.

## Passos

- [ ] **Passo 1: testes que falham**, em `team-list-overview.test.tsx`. Adapte os que conferem "▲ 12%", a posição ("2º da equipe") e o gráfico, e troque o de "Ver na Gestão" pelo menu. Acrescente:

```tsx
const alone = member("p-eu", "Web Code", {
  role: "owner", access: "owner", terms: null, month: month(9500, 0),
  overview: { ...bia.overview!, professionalId: "p-eu", now: { kind: "free", today: 0, freeAt: null },
    done: 1, donePrev: 0, occupancyPct: 1, position: null, months: [0, 0, 0, 0, 0, 1] },
});

it("uma pessoa só e um mês só: sem gráfico, média, Gestão ou Mais", () => {
  list({ team: [alone] });
  const p = profile("Web Code");
  expect(p.getByText("Você · Responsável")).toBeInTheDocument();
  expect(p.getByText("Sem horários hoje")).toBeInTheDocument();
  expect(p.queryByRole("img", { name: /Atendimentos por mês/ })).toBeNull();
  expect(p.queryByText(/equipe/i)).toBeNull();
  expect(p.queryByText("novo")).toBeNull();
  expect(p.queryByRole("button", { name: "Mais" })).toBeNull();
});

it("Mais: Gestão e Desativar; Esc fecha o menu e devolve o foco", () => {
  list();
  const more = profile("Bia").getByRole("button", { name: "Mais" });
  fireEvent.click(more);
  expect(profile("Bia").getByRole("menuitem", { name: "Ver na Gestão" })).toHaveAttribute("href", "/gestao");
  expect(profile("Bia").getByRole("menuitem", { name: "Desativar Bia" })).toBeInTheDocument();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(profile("Bia").queryByRole("menu")).toBeNull();
  expect(more).toHaveFocus();
});

it("WhatsApp só com telefone; sem telefone, Mais continua", () => {
  list({ team: [{ ...bia, phone: "+5511987654321" }, lu] });
  expect(profile("Bia").getByRole("link", { name: "WhatsApp" }).getAttribute("href")).toContain("5511987654321");
  fireEvent.click(row("Lu"));
  expect(profile("Lu").queryByRole("link", { name: "WhatsApp" })).toBeNull();
  expect(profile("Lu").getByRole("button", { name: "Mais" })).toBeInTheDocument();
});

it("desativado: só Reativar", () => {
  list({ openId: "p-gi" });
  const p = profile("Gi");
  expect(p.getByRole("button", { name: "Reativar Gi" })).toBeInTheDocument();
  expect(p.queryByRole("button", { name: "Agendar" })).toBeNull();
  expect(p.queryByRole("link", { name: "WhatsApp" })).toBeNull();
});

it("convite pendente: a faixa leva ao convite", async () => {
  list({ team: [{ ...bia, access: null, role: null, invitedUntil: "2026-12-26T12:00:00Z", inviteId: "i1" }, lu] });
  expect(profile("Bia").getByText("Convite vale até 26/12")).toBeInTheDocument();
  fireEvent.click(profile("Bia").getByRole("button", { name: "Reenviar convite" }));
  expect(await screen.findByRole("region", { name: "Acesso ao app" })).toBeInTheDocument();
});

it("celular: Agendar fecha a ficha e abre com a pessoa", async () => {
  screenIs(false);
  list();
  fireEvent.click(row("Bia"));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Agendar" }));
  expect(openNewAppointment).toHaveBeenCalledWith({ professionalId: "p-bia" });
});

it("Clientes abre em folha, com texto neutro", async () => {
  list({ team: [{ ...bia, clients: { served: 64, imported: 12, status: "none", sharedAt: null } }, lu] });
  fireEvent.click(profile("Bia").getByRole("button", { name: "Abrir Clientes" }));
  const block = within(await screen.findByRole("dialog")).getByRole("region", { name: "Clientes" });
  expect(block).toHaveTextContent("A pessoa recebe um aviso e decide");
});
```

No teste da gerente que já existe, acrescente: a ficha mostra "Em dezembro" e não mostra "Abrir Clientes".

- [ ] **Passo 2:** `pnpm vitest run tests/unit/team-list-overview.test.tsx`. Esperado: os novos falham.
- [ ] **Passo 3:** implementar conforme as seções acima.
- [ ] **Passo 4:** rodar o mesmo arquivo e `pnpm typecheck`. Esperado: tudo passa.
- [ ] **Passo 5:** `git add src tests/unit && git commit -m "feat(equipe): ficha da pessoa com ações, mês em um cartão e cadastro em lista"`
