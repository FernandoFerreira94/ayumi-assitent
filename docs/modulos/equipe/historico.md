# Equipe · Histórico

Parte da ficha [Equipe](../equipe.md).

## E2e do segmento 1
- `tests/e2e/equipe.spec.ts`: a dona convida uma gerente (ela vê a agenda de todas e não abre `/financeiro` nem `/recursos`; na Equipe, sem vínculo nem valores); a profissional vê só as clientes dela e, com o recurso ligado pela dona, todas; a dona liga a comissão, define a Bia como parceira com 30% e vê "Este mês".

## Textos neutros
- Seguem a main (#302/#305): masculino genérico e sem "a profissional/ela". Vínculos na tela: **Vínculo CLT** (`employee`, linha "CLT · 10%"), **Parceria** (`partner`, "Parceria · estabelecimento 30%"; o subtítulo mantém "Salão-Parceiro", nome da Lei 13.352) e **Aluguel de espaço** (`rent`). Filtro da agenda "Todos / por profissional", convite "Você recebeu um convite!", entrada "Você trabalha só ou com equipe?". Identificadores e enums não mudaram.

## Main atualizada na Empresa
- A `claude/empresa` recebeu a main inteira (até a 0135). Base do merge: `1af0195e` (#361), o último ponto da main que a Empresa já tinha; o `merge-base` do git (`64e88e77`) enganava e faria o git tratar como "apagado pela Empresa" tudo da main entre #365 e #371 (reserva aguardando pagamento, lista de espera etc.).
- Reserva (`claimReservedSlot`/`overlapping`/`findReservedConflict`, `appointments/core.ts`) recebe `professionalId`: só a reserva da mesma profissional segura o horário (a trava `appointments_no_overlap` da 0074 também é por profissional). `bookingSlots` devolve `reserved` e aceita `professionalId`.
- `messages.kind`: as migrations 0120 (`promo`) e 0134 (`waitlist`) trocam o mesmo CHECK; as duas passaram a aceitar os dois valores, porque 0134 já está em produção e a 0120 roda depois dela.
- Ações de escrita da main (`writableOrReadOnly`) ganharam as checagens de papel (`canAs`) onde a Empresa já tinha; o objeto devolvido traz `role` e `professionalId` (mesmo de `requireTenant`).
- Ajustes: `settingsGroups(f, role)` agora recebe também `online` (Agendamento online) e `plan` (assinatura).
- Papel nas ações vindas da main: `billing/*`, `savePublicSettings`, `togglePublicBooking` e `savePackageNudge` = só a dona (`billing.manage` / `salon.settings`); lista de espera = dona, gerente e recepção; aprovar/recusar pedido do link, os mesmos e a profissional nos pedidos da própria agenda (`agenda.edit`). Ações públicas (`/s/[slug]`) não têm login (o salão vem do slug) e as de admin do Bubbly seguem com `requireAdmin`. Receita (`saveRecipeAction`) já checava `canEditRecipe`; fichas ficam liberadas a quem gerencia clientes.
- Desconectar o Google de uma profissional apaga os blocos dela; os vínculos cliente-contato (`clients.google_*`, do salão, sem coluna de profissional) só são esquecidos quando não resta nenhuma conta Google no salão.
