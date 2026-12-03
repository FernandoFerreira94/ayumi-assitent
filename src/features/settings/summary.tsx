import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { icloudCalendars, tenants } from "@/db/schema";
import { calendarSettings } from "@/features/calendar-feed/server";
import { getHours } from "@/features/hours/core";
import { getReminderSettings } from "@/features/reminders/core";
import { shellStatus } from "@/features/shell/status";
import { unreadSupportReplies } from "@/features/support/core";
import { getWalletSettings } from "@/features/wallet/core";
import { canOpenPath } from "@/features/team/access";
import { listProfessionals } from "@/features/team/core";
import { can, type Role } from "@/features/team/permissions";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { type Badge, calendarsLine, whatsappLine } from "./connection-status";
import { getFeatures } from "@/features/salon/features";
import { featuresLine, hoursSummary, SECTIONS, type SectionKey } from "./sections";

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
export type SettingsGroupData = { title: string; lines: SettingsLine[] };

/**
 * Resumo de cada seção de Ajustes ("Conectado", "Seg a Sex"...), em grupos.
 * Usado pela lista de `/ajustes` e pela coluna lateral das seções no desktop; `cache` evita consultar duas vezes.
 * Por papel: a profissional não vê as linhas das telas que não abre (`canOpenPath`) e o expediente é o dela;
 * Equipe só aparece para quem gerencia a equipe.
 */
export const loadSettingsSummary = cache(async (
  tenantId: string,
  professionalId: string | null,
  role: Role = "owner",
): Promise<SettingsGroupData[]> => {
  const manager = can(role, "team.manage");
  const ownAgenda = role === "professional" ? (professionalId ?? undefined) : undefined;
  const [{ whatsapp, google }, { week, reminders, replies, wallet, icloud, team, features }, [salon], link] = await Promise.all([
    shellStatus(tenantId, professionalId),
    withTenant(tenantId, async (tx) => ({
      week: await getHours(tx, ownAgenda),
      team: manager ? (await listProfessionals(tx)).filter((p) => p.active).length : 0,
      reminders: await getReminderSettings(tx),
      replies: await unreadSupportReplies(tx),
      wallet: await getWalletSettings(tx),
      icloud: (await tx.select({ id: icloudCalendars.id }).from(icloudCalendars).limit(1)).length > 0,
      features: await getFeatures(tx),
    })),
    getDb()
      .select({ locationSource: tenants.locationSource, plan: tenants.plan })
      .from(tenants)
      .where(eq(tenants.id, tenantId)),
    // o link do iPhone é da profissional do login (owner/admin sem ligação: a padrão do salão)
    calendarProfessionalId({ tenantId, professionalId }).then((id) => calendarSettings(tenantId, id)),
  ]);
  const iphone = link.feedOn || icloud;
  const avisos = [
    reminders.first ? `1º aviso ${reminders.hours}h antes` : null,
    reminders.secondHours ? `2º aviso ${reminders.secondHours}h antes` : null,
  ].filter(Boolean);

  const groups: SettingsGroupData[] = [
    {
      title: "Conexões",
      lines: [
        { section: "whatsapp", ...whatsappLine(whatsapp) },
        { section: "calendarios", ...calendarsLine(google, iphone) },
        { section: "notificacoes", status: "", push: { locationOn: salon?.locationSource === "device" } },
      ],
    },
    {
      title: "Clientes e agenda",
      lines: [
        { section: "mensagens", status: avisos.length ? avisos.join(" · ") : "Avisos desligados" },
        { section: "expediente", status: hoursSummary(week) },
        ...(manager
          ? [{ section: "equipe" as const, status: team === 1 ? "1 profissional" : `${team} profissionais` }]
          : []),
        // só a dona abre (`canOpenPath` tira a linha da gerente e da profissional)
        { section: "recursos", status: featuresLine(salon?.plan ?? "individual", features.commissionEnabled) },
        {
          section: "pagamentos",
          status: `Sinal ${wallet.depositPct}% · crédito com ${wallet.cancelNoticeHours}h de antecedência`,
        },
      ],
    },
    {
      title: "Ajuda",
      lines: [
        {
          section: "suporte",
          status: replies ? "O suporte respondeu" : "Fale com a gente e dúvidas comuns",
          todo: replies ? (replies === 1 ? "1 nova" : `${replies} novas`) : undefined,
        },
      ],
    },
  ];
  return groups
    .map((g) => ({ ...g, lines: g.lines.filter((l) => canOpenPath(role, SECTIONS[l.section].href)) }))
    .filter((g) => g.lines.length > 0);
});
