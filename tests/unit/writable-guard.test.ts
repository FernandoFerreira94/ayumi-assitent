import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ERROR_MESSAGES } from "@/lib/errors";

/**
 * Varredura: toda server action que ainda chama `requireTenant()` precisa estar nesta lista, com o motivo.
 * Ação de escrita nova usa `requireWritableTenant()` (conta em "só consulta" não escreve); se esquecer, este teste falha.
 * Chave: "arquivo:função" (relativo a src/features); "arquivo:*" libera o arquivo todo.
 */
const ALLOWED: Record<string, string> = {
  "payments/actions.ts:payoutAction": "só lê por onde o salão recebe (chip de forma de receber)",
  "payments/actions.ts:pixKeyStatusAction": "só lê se quem recebe tem chave Pix (linha sob Receber o resto)",
  // Reativar o plano é feito por estas ações: não podem ser bloqueadas no "só consulta"
  "billing/actions.ts:*": "assinatura e plano: é por elas que a conta volta a funcionar",
  // Cobrança: a compra é recusada pelo direito do plano; a volta do MP precisa confirmar o que já foi pago
  "billing/pack-actions.ts:*": "pacote de mensagens: quem não tem plano ativo é recusado pela própria ação",
  "billing/plan-notice-actions.ts:dismissPlanNoticeAction": "marca o aviso de mudança de plano como visto",
  // Exportar e apagar os próprios dados continuam liberados durante os 90 dias
  "salon/actions.ts:exportMyData": "exportar dados: liberado no só consulta",
  "salon/actions.ts:deleteAccount": "apagar dados agora: liberado no só consulta",
  "salon/actions.ts:loadDeletionPlan": "aviso do plano antes de apagar: só leitura",
  // Suporte e sessão do aparelho
  "chamados/actions.ts:openTicketAction": "falar com o suporte",
  "chamados/actions.ts:writeTicketAction": "falar com o suporte",
  "chamados/actions.ts:confirmTicketAction": "responde ao suporte que deu certo",
  "chamados/actions.ts:markTicketReadAction": "marca novidade do chamado como lida",
  "support/actions.ts:dismissPlatformNotice": "dispensa aviso da plataforma",
  "support/actions.ts:likePlatformNotice": "curte aviso da plataforma",
  "push/actions.ts:subscribePush": "aparelho da pessoa, não dado do estabelecimento",
  "push/actions.ts:subscribeNativePush": "aparelho da pessoa, não dado do estabelecimento",
  "push/actions.ts:unsubscribePush": "aparelho da pessoa, não dado do estabelecimento",
  "widget/actions.ts:linkWidget": "aparelho da pessoa, não dado do estabelecimento",
  "widget/actions.ts:unlinkWidget": "aparelho da pessoa, não dado do estabelecimento",
  "siri/actions.ts:linkSiri": "aparelho da pessoa, não dado do estabelecimento",
  "siri/actions.ts:unlinkSiri": "aparelho da pessoa, não dado do estabelecimento",
  "google/actions.ts:createPassword": "senha do login da própria pessoa",
  "launch/actions.ts:sendLaunchFeedback": "opinião enviada à Bubbly, não opera o estabelecimento",
  "launch/actions.ts:skipLaunchFeedback": "opinião enviada à Bubbly, não opera o estabelecimento",
  "notifications/actions.ts:markClientAvisoRead": "só marca aviso como lido",
  "notifications/actions.ts:markAllAvisosRead": "só marca aviso como lido",
  "notifications/actions.ts:loadAvisoDetail": "leitura (a conta só para consulta vê o card, sem ações)",
  // Leitura (sem escrita de dados do estabelecimento)
  "sales/actions.ts:read": "leitura (opções, resumo e detalhe da venda)",
  "sales/actions.ts:saleStatusAction": "consulta a situação do QR; só grava Pix que o Mercado Pago já recebeu",
  "appointment-history/actions.ts:loadAppointmentHistory": "leitura",
  "appointments/actions.ts:loadBookingOptions": "leitura",
  "appointments/actions.ts:bookingSlots": "leitura",
  "appointments/actions.ts:loadRescheduleOptions": "leitura",
  "appointments/actions.ts:bookingConflict": "leitura",
  "appointments/actions.ts:bookingExtras": "leitura",
  "appointments/actions.ts:bookingProfessionalHint": "leitura",
  "appointments/actions.ts:agendaVersion": "leitura",
  "appointments/actions.ts:refreshAgenda": "leitura",
  "appointments/actions.ts:loadAppointmentDetails": "leitura",
  "appointments/actions.ts:reservedInfo": "leitura",
  "appointments/actions.ts:searchBookingClients": "leitura",
  "appointments/actions.ts:setAgendaFilter": "preferência de tela (cookie), não dado do estabelecimento",
  "calendar/actions.ts:calendarYear": "leitura",
  "calendar-feed/actions.ts:calendarLinkStatus": "leitura",
  "clients/actions.ts:previewDeleteClients": "leitura (prévia)",
  "clients/actions.ts:loadClientCard": "leitura",
  "clients/actions.ts:loadClientHistory": "leitura",
  "clients/birthday-actions.ts:loadBirthdayGift": "leitura",
  "contacts/actions.ts:previewFromFile": "leitura (prévia da importação)",
  "contacts/actions.ts:previewFromGoogle": "leitura (prévia da importação)",
  "contacts/share-actions.ts:loadMyShare": "leitura",
  "contacts/actions.ts:previewFromDevice": "leitura (prévia da importação)",
  "consumption/actions.ts:loadConcludeSheet": "leitura",
  "consumption/actions.ts:loadRecipeAction": "leitura",
  "deposit-proofs/actions.ts:actor": "leitura: recorte da profissional (loadOpenProofs)",
  "loose-requests/actions.ts:loadLooseRequests": "leitura",
  "conversa/actions.ts:quem": "leitura: a conversa responde; gravar é pelas actions dos cartões",
  "conversa/novidades.ts:carregarNovidades": "leitura",
  "duet/gaveta-dados.ts:carregarGaveta": "leitura",
  "fichas/actions.ts:loadFichaVersions": "leitura",
  "fichas/actions.ts:loadFichaHint": "leitura",
  "fixed-slots/actions.ts:previewFixedAction": "leitura (prévia das datas)",
  "fixed-slots/actions.ts:freeTimesAction": "leitura (horários livres)",
  "fixed-slots/actions.ts:loadClientFixedSlot": "leitura",
  "finance/actions.ts:getCategoryUsage": "leitura",
  "finance/actions.ts:listCategories": "leitura",
  "hours/custom-actions.ts:computeCustomSlots": "leitura (cálculo)",
  "messaging/actions.ts:loadConversation": "leitura",
  "search/actions.ts:searchDataAction": "leitura",
  "messaging/actions.ts:loadChatClient": "leitura",
  "messaging/actions.ts:loadAppointmentMessagesAction": "leitura",
  "owner-notices/actions.ts:loadNotice": "leitura",
  "payments/charge-actions.ts:balanceOfferAction": "leitura",
  "payments/charge-actions.ts:scheduledLinkAction": "leitura",
  "payroll/actions.ts:payPixCode": "leitura: monta o copia e cola de um pagamento já fechado",
  "payroll/actions.ts:rentPixCode": "leitura: monta o copia e cola do aluguel já fechado",
  "wallet/actions.ts:packageLinkShortcutsAction": "leitura",
  "products/actions.ts:productHistoryAction": "leitura",
  "recent-actions/actions.ts:loadRecent": "leitura (a conta só para consulta vê a lista, sem ações)",
  "returns/actions.ts:loadReturnSuggestions": "leitura",
  "salon/address-actions.ts:lookupCep": "consulta de CEP, não escreve",
  "wallet/actions.ts:loadPackageTemplates": "leitura",
  "wallet/actions.ts:loadPromotions": "leitura",
  "wallet/actions.ts:loadRunningPromotions": "leitura",
  "wallet/actions.ts:loadClientPackages": "leitura",
  "whatsapp/actions.ts:whatsappStatus": "leitura",
};

const ROOT = join(process.cwd(), "src/features");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

/** "arquivo:função" de cada chamada a `requireTenant(` dentro de arquivos "use server". */
function requireTenantCalls(): string[] {
  const found: string[] = [];
  for (const file of walk(ROOT)) {
    const src = readFileSync(file, "utf8");
    if (!/^\s*["']use server["']/.test(src.slice(0, 200))) continue;
    const rel = relative(ROOT, file).replaceAll("\\", "/");
    let fn = "";
    for (const line of src.split("\n")) {
      const decl = line.match(/^(?:export )?(?:async )?function (\w+)/) ?? line.match(/^export const (\w+)/);
      if (decl) fn = decl[1];
      if (/\brequireTenant\(\)/.test(line)) found.push(`${rel}:${fn}`);
    }
  }
  return found;
}

const isAllowed = (key: string) => key in ALLOWED || `${key.split(":")[0]}:*` in ALLOWED;

describe("guarda de escrita (só consulta)", () => {
  const calls = requireTenantCalls();

  it("nenhuma action de escrita chama requireTenant() fora da lista permitida", () => {
    expect(calls.filter((k) => !isAllowed(k))).toEqual([]);
  });

  it("a lista não guarda itens que não existem mais", () => {
    const stale = Object.keys(ALLOWED).filter((k) => !calls.some((c) => c === k || `${c.split(":")[0]}:*` === k));
    expect(stale).toEqual([]);
  });

  it("toda entrada da lista tem motivo", () => {
    expect(Object.values(ALLOWED).every((r) => r.trim().length > 0)).toBe(true);
  });

  it("o catálogo de erros tem ACCOUNT_READ_ONLY com o texto do plano", () => {
    expect(ERROR_MESSAGES.ACCOUNT_READ_ONLY).toBe(
      "Sua conta está só para consulta. Veja os detalhes em Meu plano.",
    );
  });
});
