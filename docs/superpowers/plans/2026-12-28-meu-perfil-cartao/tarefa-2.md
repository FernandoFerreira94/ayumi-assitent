# Tarefa 2: página Meu perfil

**Files**
- Create em `src/features/salon/`: `profile-card.ts` (puro), `profile-card-server.ts`, `ProfileHeader.tsx`, `VisitCard.tsx`, `ProfileRows.tsx`; `src/lib/share-link.ts`
- Modify: `src/app/(app)/perfil/page.tsx`, `src/features/salon/{MascotPicker,ExportDataButton}.tsx`, `src/features/public-booking/public.ts` (exportar `salonWeek`), `src/features/public-booking/online/LinkCard.tsx`, `src/app/globals.css`, `src/features/ajuda-acoes/catalogo/`, `src/features/suporte-ia/guia/{ajustes,comecar}.ts`, `src/features/search/catalog.ts`, `docs/modulos/perfil-ajustes.md`
- Delete: `src/features/salon/{PersonForm,AccountEmail}.tsx`, se ninguém mais usar
- Test: `tests/unit/{profile-card,visit-card,profile-rows,mascot-picker,account-email}.*`, `tests/db/profile-card.test.ts`, e2e `trocar-senha`, `ajustes`, `vidro-ajustes`, `endereco`

**Interfaces**
```ts
// profile-card.ts
export function segmentsLine(ids: readonly Segment[]): string;
export type ProfileCard = { ownerName: string | null; name: string; segments: Segment[]; phone: string | null; address: string | null; instagram: string | null; hours: { days: string; time: string }[]; slug: string | null };
// profile-card-server.ts: telefone já mascarado, instagram sem @, slug null quando não pode compartilhar
export function loadProfileCard(tenantId: string): Promise<ProfileCard>;
// share-link.ts: extraído de LinkCard; copia quando não há navigator.share; fechar a folha não é erro
export function shareLink(title: string, url: string): Promise<void>;
// componentes
ProfileHeader({ name, studio }: { name: string; studio: string })
VisitCard({ card, canEdit }: { card: ProfileCard; canEdit: boolean })
ProfileRows({ email, hasPassword, ownerName, owner }: { email: string; hasPassword: boolean; ownerName: string; owner: boolean })
MascotPicker({ size?: number }) // gatilho: mascote com lápis, aria-label "Trocar mascote e cores"
```

- [ ] **1. `segmentsLine`, teste e código.** Corta o rótulo em `" ("` ou `" / "`; do 2º em diante, inicial minúscula; até 3 nomes, depois "e mais N".
```ts
expect(segmentsLine([])).toBe("");
expect(segmentsLine(["nail_designer"])).toBe("Nail designer");
expect(segmentsLine(["nail_designer", "designer_sobrancelhas"])).toBe("Nail designer e designer de sobrancelhas");
expect(segmentsLine(["cabeleireiro", "colorista", "maquiador", "barbeiro", "depilacao"])).toBe("Cabeleireiro(a), colorista, maquiador(a) e mais 2");
```
- [ ] **2. `loadProfileCard`, teste de banco e código.** `slug` só com `public_booking_on`, `read_only_since` nulo e `closed_at` nulo: um caso para cada um que falta, todos esperando `null`. Horário por `hoursLines(await salonWeek(tx))`. Conferir também telefone mascarado e que outro estabelecimento não aparece.
- [ ] **3. `VisitCard`, teste e código.** Casos: completo com `canEdit` mostra Compartilhar e link "Editar" para `/ajustes/estabelecimento`; dados vazios com `canEdit` mostram "Adicionar telefone", "Adicionar endereço" (com `#endereco`) e "Adicionar Instagram"; sem `canEdit` nada disso aparece; `slug: null` esconde Compartilhar e o botão vira "Editar dados"; cartão sem nenhum dado e sem `canEdit` não é desenhado. Compartilhar chama `shareLink(card.name, origin + "/s/" + slug)`.
- [ ] **4. Mascote.** O cartão some e o gatilho vira o mascote com lápis; `Bond` (nível e "Mais formal") vai para o fim da folha. Adaptar `mascot-picker.test.tsx`: abrir a folha antes de cada verificação, com as mesmas asserções.
- [ ] **5. `ProfileRows`, teste e código.** Responsável: "Seu nome" (folha com campo e "Salvar nome", via `savePerson`, aviso "Nome salvo"), "E-mail e senha" (abre `PasswordSheet`; `aria-label` "Trocar senha" ou "Criar senha", para o e2e atual seguir valendo) e "Baixar meus dados" (`ExportDataButton variant="solta"`). Demais: só a senha. No fim, "Sair da conta" abre `SignOutDialog`. O teste de `account-email` passa a valer aqui: e-mail visível, sem campo de e-mail.
- [ ] **6. Página.** Uma montagem só para todos os papéis: `ProfileHeader`, `VisitCard`, `ProfileRows`, `ShareCard` (regra atual) e `DeleteAccountSheet` (`salon.delete`). Nome do responsável = `ownerName ?? userName`; dos demais = `userName`. `PageShell wide`; a partir de 768px, duas colunas. Mantém `AddressHashRedirect`.
- [ ] **7. Textos em volta.** Ajuda ao segurar (Compartilhar, Editar, Seu nome, mascote), guia do suporte (nome, senha, mascote, baixar dados, Instagram), busca ("cartão de visita", "compartilhar link", "sair", "instagram") e ficha do módulo.
- [ ] **8. E2e.** Em `ajustes.spec.ts`: responsável abre o perfil, toca em Editar, muda o telefone, volta e vê o telefone novo; gerente não vê Editar nem Excluir. Em 320px com nome, e-mail e endereço longos, `scrollWidth <= innerWidth`. Ajustar `vidro-ajustes.spec.ts:211`.
- [ ] **9. Fechar.** Suíte, capturas em 390, 820 e 1440 comparadas com a prancha, `graphify update .`, commit e PR.
