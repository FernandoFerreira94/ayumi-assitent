import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { icloudCalendars, tenants } from "@/db/schema";
import { agentSettingsStatus } from "@/features/agenda-ia/view";
import { checkoutOpenFor } from "@/features/billing/tenant-flag";
import { planStatusLine, storePlanBadge } from "@/features/billing/ui/status-line";
import { loadPlanView } from "@/features/billing/view";
import { calendarSettings } from "@/features/calendar-feed/server";
import { getHours } from "@/features/hours/core";
import { loadPublicSettings } from "@/features/public-booking/settings";
import { getReminderSettings, type ReminderSettings } from "@/features/reminders/core";
import { shellStatus } from "@/features/shell/status";
import { unreadTickets } from "@/features/chamados/core";
import { getWalletSettings, type WalletSettings } from "@/features/wallet/core";
import { canOpenPath } from "@/features/team/access";
import type { Role } from "@/features/team/permissions";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { type Badge, calendarsLine, whatsappLine } from "./connection-status";
import { type AbaAjustes, hoursSummary, SECTIONS, type SectionKey } from "./sections";
import { ptAjustes } from "@/i18n/menu-pt";
import type { Traduz } from "@/i18n/entrada-pt";
import { getTranslations } from "next-intl/server";

/**
 * Linha de Ajustes. `badge` é o selo de estado das conexões (verde/âmbar/cinza); `todo`, o selo amarelo das outras
 * linhas. `push` marca a Notificação: o estado é do aparelho, então quem desenha resolve no cliente
 * (`notificationsLine`) com a localização que veio daqui.
 */
export type SettingsLine = {
  section: SectionKey;
  status: string;
  todo?: string;
  badge?: Badge;
  push?: { locationOn: boolean };
};
export type SettingsGroupData = { aba: AbaAjustes; title: string; lines: SettingsLine[] };

/** O que a lista de Ajustes precisa saber para resumir cada linha (lido do banco por `loadSettingsSummary`). */
export type SettingsFacts = {
  whatsapp: Parameters<typeof whatsappLine>[0];
  google: boolean;
  iphone: boolean;
  locationOn: boolean;
  week: ReadonlyArray<unknown>;
  reminders: Pick<ReminderSettings, "first" | "hours" | "secondHours">;
  wallet: Pick<WalletSettings, "depositPct" | "cancelNoticeHours">;
  replies: number;
  /** Linha Estabelecimento: nome e endereço salvos */
  salon: { name: string; street: string | null; number: string | null };
  /** Agendamento online (link público): ligado e o endereço */
  online: { on: boolean; slug: string | null };
  /** Linha da Agenda automática; null = não aparece */
  agentStatus?: string | null;
  /** Plano só existe com a cobrança ligada: desligada, null e a linha some */
  plan: Awaited<ReturnType<typeof loadPlanView>> | null;
  /** App da loja no iPhone: a linha Plano diz só a situação, sem convite a assinar. */
  iosStore?: boolean;
};

/**
 * Grupos da lista de Ajustes (só configurar; a Equipe mora em `/equipe`). Função pura.
 * A profissional não vê as linhas das telas que não abre (`canOpenPath`); grupo vazio some.
 */
export function settingsGroups(f: SettingsFacts, role: Role, t: Traduz = ptAjustes): SettingsGroupData[] {
  const avisos = [
    f.reminders.first ? t("linha.aviso1", { horas: f.reminders.hours }) : null,
    f.reminders.secondHours ? t("linha.aviso2", { horas: f.reminders.secondHours }) : null,
  ].filter(Boolean);
  const plano: SettingsLine[] =
    f.plan && f.plan.state !== "off"
      ? [
          {
            section: "plano",
            status: f.iosStore ? storePlanBadge(f.plan).text : planStatusLine(f.plan),
            todo: f.plan.state === "past_due" ? t("linha.recusada") : undefined,
          },
        ]
      : [];
  const groups: Omit<SettingsGroupData, "title">[] = [
    {
      aba: "conexoes",
      lines: [
        { section: "whatsapp", ...whatsappLine(f.whatsapp, t) },
        { section: "calendarios", ...calendarsLine(f.google, f.iphone, t) },
        { section: "notificacoes", status: "", push: { locationOn: f.locationOn } },
      ],
    },
    {
      aba: "atendimento",
      lines: [
        { section: "mensagens", status: avisos.length ? avisos.join(" · ") : t("linha.avisosDesligados") },
        { section: "expediente", status: hoursSummary(f.week, t) },
        { section: "agendamento", status: f.online.on ? t("linha.onlineLigado", { slug: f.online.slug ?? "" }) : t("linha.onlineDesligado") },
        ...(f.agentStatus ? [{ section: "agendaIa" as const, status: f.agentStatus }] : []),
        {
          section: "pagamentos",
          status: t("linha.pagamentos", { sinal: f.wallet.depositPct, horas: f.wallet.cancelNoticeHours }),
        },
      ],
    },
    {
      aba: "conta",
      lines: [
        {
          section: "estabelecimento",
          status: `${f.salon.name} · ${f.salon.street ? [f.salon.street, f.salon.number].filter(Boolean).join(", ") : t("linha.semEndereco")}`,
        },
        ...plano,
        {
          section: "suporte",
          status: t(f.replies ? "linha.suporteNovidade" : "linha.suporte"),
          todo: f.replies ? (f.replies === 1 ? t("linha.umaNova") : t("linha.novas", { n: f.replies })) : undefined,
        },
      ],
    },
  ];
  return groups
    .map((g) => ({ ...g, title: t(`abas.${g.aba}`), lines: g.lines.filter((l) => canOpenPath(role, SECTIONS[l.section].href)) }))
    .filter((g) => g.lines.length > 0);
}

/**
 * Resumo de cada seção de Ajustes ("Conectado", "Seg a Sex"...), em grupos (`settingsGroups`).
 * Usado pela lista de `/ajustes`; `cache` evita consultar duas vezes. O expediente da profissional é o dela.
 */
export const loadSettingsSummary = cache(async (
  tenantId: string,
  professionalId: string | null,
  role: Role = "owner",
  /** Só importa fora da dona: a linha de Ajuda conta os chamados que a pessoa abriu. */
  userId = "",
  iosStore = false,
): Promise<SettingsGroupData[]> => {
  const ownAgenda = professionalId ?? undefined;
  const [{ whatsapp, google }, { week, reminders, replies, wallet, icloud, online }, [salon], link] = await Promise.all([
    shellStatus(tenantId, professionalId),
    withTenant(tenantId, async (tx) => ({
      week: await getHours(tx, ownAgenda),
      reminders: await getReminderSettings(tx),
      replies: (await unreadTickets(tx, { userId, role })).count,
      wallet: await getWalletSettings(tx),
      online: await loadPublicSettings(tx, tenantId),
      icloud: (await tx.select({ id: icloudCalendars.id }).from(icloudCalendars).limit(1)).length > 0,
    })),
    getDb().select({
      locationSource: tenants.locationSource,
      name: tenants.name,
      street: tenants.addressStreet,
      number: tenants.addressNumber,
    }).from(tenants).where(eq(tenants.id, tenantId)),
    // o link do iPhone é da profissional do login (owner/admin sem ligação: a padrão do salão)
    calendarProfessionalId({ tenantId, professionalId }).then((id) => calendarSettings(tenantId, id)),
  ]);
  // Plano só existe com o cadastro do pagamento aberto: fechado, nem consulta nem mostra a linha
  const plan = (await checkoutOpenFor(tenantId)) ? await loadPlanView(tenantId, "") : null;
  const agentStatus = role === "owner" ? await agentSettingsStatus(tenantId) : null;
  return settingsGroups(
    {
      agentStatus,
      whatsapp,
      google,
      iphone: link.feedOn || icloud,
      locationOn: salon?.locationSource === "device",
      week,
      reminders,
      wallet,
      replies,
      salon: { name: salon?.name ?? "", street: salon?.street ?? null, number: salon?.number ?? null },
      online,
      plan,
      iosStore,
    },
    role,
    (await getTranslations("ajustes")) as unknown as Traduz,
  );
});
