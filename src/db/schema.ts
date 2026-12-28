import { sql } from "drizzle-orm";
import type { ChangeAuthor } from "./author";
import type { SaleMethod, SaleStatus } from "@/features/sales/rules";
import type { InviteChannel } from "@/features/team/invite";
import type { OfferStage } from "@/features/waitlist/answer-rules";
import {
  type AnyPgColumn,
  bigint,
  customType,
  index,
  jsonb,
  smallint,
  primaryKey,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  boolean,
  check,
  date,
  foreignKey,
  doublePrecision,
  numeric,
} from "drizzle-orm/pg-core";

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  whatsappInstance: text("whatsapp_instance").unique(),
  /**
   * Caminho de envio do WhatsApp (0131): evolution = QR code, meta = API oficial (conta em whatsapp_meta_accounts),
   * gupshup = API oficial paga pela Bubbly, com saldo (0160; ainda sem adaptador)
   */
  whatsappProvider: text("whatsapp_provider").$type<"evolution" | "meta" | "gupshup">().notNull().default("evolution"),
  /** Linha pronta do endereço do estúdio (formatAddress): convite .ics, Google e {endereco}/{mapa}. null = sem endereço */
  address: text("address"),
  /** Endereço do estúdio em campos (0054), editado em Ajustes > Endereço. CEP só com os 8 dígitos. */
  addressCep: text("address_cep"),
  addressStreet: text("address_street"),
  addressNumber: text("address_number"),
  addressComplement: text("address_complement"),
  addressDistrict: text("address_district"),
  addressCity: text("address_city"),
  addressState: text("address_state"),
  instagram: text("instagram"),
  /** Um dos BUSINESS_TYPES de features/salon/schema */
  businessType: text("business_type"),
  /** Nome da pessoa dona do salão (menu e saudação dos avisos do dia) */
  ownerName: text("owner_name"),
  /** Sem uso e fora da tela desde a 0029 (LGPD: não pedir dado sem uso). Mantidas para não perder o histórico. */
  birthDate: date("birth_date"),
  profession: text("profession"),
  /** Telefone comercial do salão em E.164 (+55...); null = ainda não salvo (a tela sugere o do WhatsApp) */
  businessPhone: text("business_phone"),
  /** Segmentos de atuação, um ou mais dos SEGMENTS de features/salon/schema */
  segments: text("segments")
    .array()
    .notNull()
    .default(sql`'{}'`),
  /** Texto do 1º aviso; null = o padrão do app */
  reminderTemplate: text("reminder_template"),
  /** Texto do 2º aviso; null = o padrão do app */
  secondReminderTemplate: text("second_reminder_template"),
  /** Texto da mensagem de agendamento confirmado; null = o padrão do app */
  bookingTemplate: text("booking_template"),
  /** {nome} nas mensagens: false = só o primeiro nome, true = o nome inteiro do contato */
  clientNameFull: boolean("client_name_full").notNull().default(false),
  /** Horas antes do horário em que sai o lembrete (1 a 72) */
  reminderHours: integer("reminder_hours").notNull().default(24),
  /** 1º aviso do WhatsApp ligado (padrão); desligado, só vale o 2º aviso */
  firstReminder: boolean("first_reminder").notNull().default(true),
  /** Avisar a cliente no WhatsApp quando a dona remarca (padrão ligado) */
  rescheduleNotice: boolean("reschedule_notice").notNull().default(true),
  /** A cliente escolheu um dos horários oferecidos: remarcar sozinho (padrão) ou só avisar a profissional */
  rescheduleOfferAuto: boolean("reschedule_offer_auto").notNull().default(true),
  /** Linha "Sessão 3 de 6 do seu pacote" nas mensagens de WhatsApp (Ajustes > Mensagens). */
  packageLine: boolean("package_line").notNull().default(true),
  /** Texto do aviso de remarcação; null = o padrão do app */
  rescheduleTemplate: text("reschedule_template"),
  /** Texto do aviso de cancelamento; null = o padrão do app */
  cancelTemplate: text("cancel_template"),
  /** Mensagem ao agendar ligada (Ajustes > Mensagens, padrão ligado) */
  bookingNotice: boolean("booking_notice").notNull().default(true),
  /** Aviso de cancelamento ligado; desligado, o "Avisar a cliente" do cancelar não manda nada */
  cancelNotice: boolean("cancel_notice").notNull().default(true),
  /** Resposta automática quando a cliente confirma, pede para remarcar ou cancelar (padrão ligado) */
  replyNotice: boolean("reply_notice").notNull().default(true),
  /** Textos das respostas a 1 (Confirmado), 2 (Reagendar) e 3 (Cancelar); null = o padrão do app */
  replyConfirmTemplate: text("reply_confirm_template"),
  replyRescheduleTemplate: text("reply_reschedule_template"),
  replyCancelTemplate: text("reply_cancel_template"),
  /** Aviso de sinal pendente no lugar do 1º/2º aviso (Ajustes > Mensagens, padrão ligado) */
  depositDueNotice: boolean("deposit_due_notice").notNull().default(true),
  /** Texto do aviso de sinal pendente; null = o padrão do app */
  depositDueTemplate: text("deposit_due_template"),
  /** Presente de aniversário (0111): % de desconto no próximo serviço (5 a 50); null = oferta desligada */
  birthdayOfferPct: smallint("birthday_offer_pct"),
  /** Quantos dias o presente vale depois do parabéns (7 a 90) */
  birthdayOfferDays: smallint("birthday_offer_days").notNull().default(30),
  /** Parabéns automático às 9h (0111; envio pelo job das 9h, birthday-run.ts) */
  birthdayAutoSend: boolean("birthday_auto_send").notNull().default(false),
  /** Pede o aniversário pelo link na 1ª mensagem de agendamento (0114; padrão desligado) */
  profileLinkOn: boolean("profile_link_on").notNull().default(false),
  /** Aviso automático do saldo do pacote às 10h (0117; padrão desligado) */
  packageNudgeOn: boolean("package_nudge_on").notNull().default(false),
  /** Endereço curto do agendamento online (/s/<nome>, 0130); único no app. null = ainda sem endereço */
  publicSlug: text("public_slug").unique(),
  /** Chave "Receber agendamentos pelo link" (0130; padrão desligada) */
  publicBookingOn: boolean("public_booking_on").notNull().default(false),
  /** true = agendamento feito pelo link espera o ok da dona; false = vale na hora (0130) */
  publicNeedsOk: boolean("public_needs_ok").notNull().default(false),
  /** Dias à frente com horários no link (0132): 7, 14 ou 30 */
  publicWindowDays: smallint("public_window_days").$type<7 | 14 | 30>().notNull().default(14),
  /** O link oferece "pagar tudo agora" (0132); só vale com agendamento na hora */
  publicPayFull: boolean("public_pay_full").notNull().default(false),
  /** Convite automático da fila quando abre horário (0132) */
  publicWaitlistOn: boolean("public_waitlist_on").notNull().default(true),
  /** Sinal geral (0166): todo serviço do link pede sinal quando há como receber */
  publicDeposit: boolean("public_deposit").notNull().default(false),
  /** Meta de ganhos do mês em centavos (0115); null = sem meta */
  monthlyGoalCents: integer("monthly_goal_cents"),
  /** SHA-256 do token do link de calendário assinado (Calendário do iPhone); null = link desligado */
  calendarTokenHash: text("calendar_token_hash").unique(),
  /** No link do calendário, título sem o nome da cliente (só o serviço) */
  calendarHideNames: boolean("calendar_hide_names").notNull().default(false),
  /** Última leitura do link pelo calendário (iPhone); null = link novo ainda não assinado */
  calendarFetchedAt: timestamp("calendar_fetched_at", { withTimezone: true }),
  /** Antigo link único do iCloud. Sem uso desde a 0061: os links ficam em icloud_calendars. */
  icloudCalendarUrl: text("icloud_calendar_url"),
  /** Última leitura do Google Agenda que deu certo (linha de status em Ajustes) */
  googleSyncedAt: timestamp("google_synced_at", { withTimezone: true }),
  /** Eventos que vieram na última leitura do Google */
  googleEventCount: integer("google_event_count"),
  /** null = ok; "reconnect" = entrar de novo no Google; "failed" = outra falha */
  googleSyncError: text("google_sync_error").$type<"reconnect" | "failed">(),
  /** Horas antes do horário do segundo aviso (para quem não respondeu); null = só um aviso */
  secondReminderHours: integer("second_reminder_hours").default(3),
  /** Antigo interruptor de valor. Sem uso: o valor agora é a chave {valor} no texto de agendamento */
  messageIncludePrice: boolean("message_include_price").notNull().default(false),
  /** Respostas automáticas por IA às mensagens da cliente (sempre ligadas desde a 0022) */
  aiEnabled: boolean("ai_enabled").notNull().default(true),
  /** Regras da profissional para a IA (até 1000 caracteres) */
  aiRules: text("ai_rules"),
  /** Cidade e UF do salão: feriados locais e clima dos avisos do dia */
  city: text("city"),
  state: text("state"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  /** "device" = localização do celular (sempre atualizada), "manual" = cidade digitada; null = sem localização */
  goodMorning: boolean("good_morning").notNull().default(true),
  locationSource: text("location_source").$type<"device" | "manual">(),
  /** Carteira da cliente (0049): sinal sugerido em % do total ao escolher "Sinal" */
  depositPct: smallint("deposit_pct").notNull().default(30),
  /** Antecedência mínima (h) para o cancelamento virar crédito; menos que isso o sinal pode ficar para o salão */
  cancelNoticeHours: smallint("cancel_notice_hours").notNull().default(24),
  /** Cancelou em cima da hora: o sinal fica para o salão */
  lateCancelKeepsDeposit: boolean("late_cancel_keeps_deposit").notNull().default(true),
  /** Faltou: o sinal fica para o salão */
  noShowKeepsDeposit: boolean("no_show_keeps_deposit").notNull().default(true),
  /** Faltou: a sessão do pacote é consumida */
  noShowUsesSession: boolean("no_show_uses_session").notNull().default(true),
  /** Validade padrão (dias) de pacote vendido; crédito em dinheiro não vence */
  packageValidDays: smallint("package_valid_days").notNull().default(90),
  /** Chave Pix para a mensagem pedir o sinal; null = não pede */
  pixKey: text("pix_key"),
  /** Plano (0079), sem trava até a cobrança: vira "empresa" sozinho com a 2ª profissional ativa */
  plan: text("plan").$type<"individual" | "empresa">().notNull().default("individual"),
  /** Plano de antes da troca (0180, `PlanKey`), até a responsável ver o aviso; null = nada a avisar */
  planBefore: text("plan_before"),
  /** Adicional Agenda automática (0079), ligado à mão no /admin até a cobrança */
  addonAgendaAutomatica: boolean("addon_agenda_automatica").notNull().default(false),
  /** Até quando o adicional vale (0174); null = sem prazo */
  addonAgendaAte: timestamp("addon_agenda_ate", { withTimezone: true }),
  /** Como o sinal é cobrado (0084): "pix_key" = chave Pix + comprovante (hoje); "mercadopago" = página de pagamento */
  depositMode: text("deposit_mode").$type<"pix_key" | "mercadopago">().notNull().default("pix_key"),
  /** Página de pagamento aceita cartão (taxa maior que Pix) */
  acceptCard: boolean("accept_card").notNull().default(true),
  /** Taxa da maquininha em pontos-base (399 = 3,99%), 0 a 2000 (0116); 0 = sem taxa */
  cardFeeBps: integer("card_fee_bps").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Pós-cancelamento (0124): início do "só consulta" (fim do período pago); null = conta normal */
  readOnlySince: timestamp("read_only_since", { withTimezone: true }),
  /** Quando os dados de operação são apagados (read_only_since + 90 dias) */
  purgeAt: timestamp("purge_at", { withTimezone: true }),
  /** Quando o e-mail de 7 dias antes foi enviado (uma vez) */
  purgeWarnedAt: timestamp("purge_warned_at", { withTimezone: true }),
  /** Quando a limpeza rodou: a conta fica "encerrada" até "Começar de novo" */
  closedAt: timestamp("closed_at", { withTimezone: true }),
  /** Feriados (nacionais, do estado e da cidade) viram folga sozinhos (0178); ela abre dia a dia */
  holidaysOff: boolean("holidays_off").notNull().default(true),
  /** Fim do teste grátis (0145, 0151): max(cadastro + 7 dias, 07/01/2027 23:59:59.999 SP) */
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true })
    .notNull()
    .default(sql`greatest(now() + interval '7 days', timestamptz '2027-01-08 02:59:59.999+00')`),
  /** Aviso de 3 dias antes do fim do teste (uma vez) */
  trialWarnedAt: timestamp("trial_warned_at", { withTimezone: true }),
  /** Aviso do último dia do teste (uma vez) */
  trialLastDayAt: timestamp("trial_last_day_at", { withTimezone: true }),
  /** Conta de teste da cobrança (0135): vê as telas de plano com a chave desligada e nunca entra na limpeza */
  billingTest: boolean("billing_test").notNull().default(false),
  /** Desde quando o histórico dos horários é gravado (0162): antes disso a tela diz "Sem registro" */
  historySince: timestamp("history_since", { withTimezone: true }).notNull().defaultNow(),
},
(t) => [
  // Espelho dos CHECKs da 0111 (nomes padrão do Postgres)
  check("tenants_birthday_offer_pct_check", sql`${t.birthdayOfferPct} is null or ${t.birthdayOfferPct} between 5 and 50`),
  check("tenants_monthly_goal_cents_check", sql`${t.monthlyGoalCents} is null or (${t.monthlyGoalCents} > 0 and ${t.monthlyGoalCents} < 100000000)`),
  check("tenants_card_fee_bps_check", sql`${t.cardFeeBps} between 0 and 2000`),
  check("tenants_birthday_offer_days_check", sql`${t.birthdayOfferDays} between 7 and 90`),
]);

/** Recursos que a dona liga e desliga em Ajustes > Recursos (0079). Sem linha = padrões (`salon/features.ts`). */
export const tenantFeatures = pgTable("tenant_features", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  commissionEnabled: boolean("commission_enabled").notNull().default(false),
  professionalSeesAllClients: boolean("professional_sees_all_clients").notNull().default(false),
  /** Calendário do salão (0081): o Google e o link do iPhone da dona recebem os atendimentos de todas */
  ownerCalendarAll: boolean("owner_calendar_all").notNull().default(true),
  /** Passo a passo da equipe (0082): abriu Recursos, dispensou. `works_with_team` ficou sem uso (a pergunta saiu do primeiro acesso) */
  worksWithTeam: boolean("works_with_team").notNull().default(false),
  featuresSeenAt: timestamp("features_seen_at", { withTimezone: true }),
  teamSetupDismissedAt: timestamp("team_setup_dismissed_at", { withTimezone: true }),
  /** Fechamento da equipe (0100): período e dia de partida (null = mês civil / semana de segunda) */
  payrollPeriod: text("payroll_period")
    .$type<"weekly" | "biweekly" | "semimonthly" | "monthly">()
    .notNull()
    .default("monthly"),
  payrollAnchor: date("payroll_anchor"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Quem atende no salão (pode não ter login). Os campos de calendário foram copiados de `tenants` na 0073. */
export const professionals = pgTable(
  "professionals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    color: text("color"),
    active: boolean("active").notNull().default(true),
    position: integer("position").notNull().default(0),
    /** SHA-256 do token do link de calendário assinado; null = link desligado */
    calendarTokenHash: text("calendar_token_hash").unique(),
    calendarHideNames: boolean("calendar_hide_names").notNull().default(false),
    /** Link público do calendário do iCloud, só leitura. Nunca logar. Sem uso: o iCloud mora em `icloud_calendars` (0061). */
    icloudCalendarUrl: text("icloud_calendar_url"),
    /** Última leitura do link .ics por um calendário (o iPhone assinou); 0076 */
    calendarFetchedAt: timestamp("calendar_fetched_at", { withTimezone: true }),
    /** Vínculo (0080): funcionária, parceira ou aluguel de espaço. Regras em `features/team/terms.ts` */
    bond: text("bond").$type<"employee" | "partner" | "rent">().notNull().default("employee"),
    commissionPct: numeric("commission_pct", { precision: 5, scale: 2, mode: "number" }),
    salonPct: numeric("salon_pct", { precision: 5, scale: 2, mode: "number" }),
    /** Salário (só informativo no relatório), em centavos */
    salaryCents: integer("salary_cents"),
    rentCents: integer("rent_cents"),
    rentPeriod: text("rent_period").$type<"day" | "week" | "month">(),
    /** Onde cai o dinheiro do cliente (0140): vem do vínculo (aluguel = profissional, os outros = salão) */
    payoutTo: text("payout_to").$type<"salon" | "professional">().notNull().default("salon"),
    /** Última vez que a dona salvou o vínculo (passo a passo do salão Empresa) */
    termsSavedAt: timestamp("terms_saved_at", { withTimezone: true }),
    /** 0138: pode criar os próprios pacotes e promoções (null = segue o vínculo) */
    canOwnOffers: boolean("can_own_offers"),
    /** Como a dona paga a profissional (0100) e o detalhe (chave Pix etc.), até 200 caracteres */
    payoutMethod: text("payout_method").$type<"pix" | "cash" | "transfer" | "other">(),
    payoutDetails: text("payout_details"),
    /** De quanto em quanto tempo ela é paga (0140); null = padrão do salão */
    payrollPeriod: text("payroll_period").$type<"weekly" | "biweekly" | "semimonthly" | "monthly">(),
    /** Cadastro completo e primeiro acesso (0143) */
    fullName: text("full_name"),
    birthDate: date("birth_date"),
    /** @ sem a arroba */
    instagram: text("instagram"),
    phoneE164: text("phone_e164"),
    email: text("email"),
    profession: text("profession"),
    /** Foto 256×256 (≤200 KB), servida por /api/equipe/foto/[id] */
    photo: customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" })("photo"),
    photoUpdatedAt: timestamp("photo_updated_at", { withTimezone: true }),
    payoutHolder: text("payout_holder"),
    pixKeyType: text("pix_key_type").$type<"phone" | "cpf" | "email" | "random">(),
    /** Primeiro acesso concluído; null = profissional com login ainda cai em /boas-vindas */
    setupDoneAt: timestamp("setup_done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("professionals_tenant_active_position").on(t.tenantId, t.active, t.position)],
);

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** WhatsApp em E.164; null = cliente sem telefone (ex.: marca pelo Instagram), não recebe mensagem */
    phoneE164: text("phone_e164"),
    /** @ do Instagram sem a arroba (opcional) */
    instagram: text("instagram"),
    /** Aniversário (0100): dia e mês, sem ano; os dois juntos ou nenhum (CHECK no banco) */
    birthDay: smallint("birth_day"),
    birthMonth: smallint("birth_month"),
    notes: text("notes"),
    email: text("email"),
    /** Excluída com histórico: nome "Cliente removida", telefone `anon:<id>`, sem contato (LGPD) */
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
    /** Respondeu SAIR: não recebe mensagem automática (VOLTAR limpa) */
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    /** Autorizou receber novidades (0120, plano Empresa): data e origem juntas ou nenhuma. SAIR apaga. */
    promoConsentAt: timestamp("promo_consent_at", { withTimezone: true }),
    promoConsentSource: text("promo_consent_source").$type<"owner" | "link">(),
    /** De onde a profissional trouxe o contato (0142); nulo = cadastrado pelo salão */
    broughtFrom: text("brought_from").$type<"device" | "google" | "file">(),
    /** Profissional que cadastrou (0079): entra no recorte "clientes da profissional". Dona e gerente: null */
    createdByProfessionalId: uuid("created_by_professional_id").references(() => professionals.id, {
      onDelete: "set null",
    }),
    /** Vínculo com o contato do Google (0127): resourceName da People API e o último nome/telefone vistos lá */
    googleContactId: text("google_contact_id"),
    googleName: text("google_name"),
    googlePhone: text("google_phone"),
    /** Aceitou receber mensagem pela API oficial do WhatsApp (0131); null = ainda sem consentimento registrado */
    waOptinAt: timestamp("wa_optin_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.tenantId, t.phoneE164)],
);

/** Conta do WhatsApp oficial (Meta) do salão (0131). access_token e register_pin ficam cifrados (token-crypto do Google). */
export const whatsappMetaAccounts = pgTable("whatsapp_meta_accounts", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  wabaId: text("waba_id"),
  phoneNumberId: text("phone_number_id").notNull().unique(),
  displayPhone: text("display_phone"),
  accessToken: text("access_token").notNull(),
  registerPin: text("register_pin"),
  quality: text("quality"),
  connectedAt: timestamp("connected_at", { withTimezone: true }),
  templatesSyncedAt: timestamp("templates_synced_at", { withTimezone: true }),
  /** Preenchido quando a Meta encerra o acesso (evento da conta); nada sai até reconectar. */
  disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
  disconnectReason: text("disconnect_reason"),
  appSyncedAt: timestamp("app_synced_at", { withTimezone: true }),
  templatesNotifiedAt: timestamp("templates_notified_at", { withTimezone: true }),
  verifiedName: text("verified_name"),
});

/** Estado de cada modelo do catálogo na conta da Meta do salão (`key` é o `TemplateKey`). */
export const whatsappMetaTemplates = pgTable(
  "whatsapp_meta_templates",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    status: text("status").notNull(),
    category: text("category"),
    rejectedReason: text("rejected_reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.key] })],
);

/** Conta do salão na Gupshup (0167). webhook_secret e app_token ficam cifrados (token-crypto do Google). */
export const whatsappGupshupAccounts = pgTable("whatsapp_gupshup_accounts", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  appId: text("app_id").notNull().unique(),
  wabaId: text("waba_id"),
  phoneNumberId: text("phone_number_id").notNull().unique(),
  displayPhone: text("display_phone"),
  verifiedName: text("verified_name"),
  quality: text("quality"),
  webhookSecret: text("webhook_secret").notNull(),
  /** Token do app, válido por 24h; nulo até o primeiro uso (`gupshup-token.ts`). */
  appToken: text("app_token"),
  appTokenExpiresAt: timestamp("app_token_expires_at", { withTimezone: true }),
  connectedAt: timestamp("connected_at", { withTimezone: true }),
  disconnectedAt: timestamp("disconnected_at", { withTimezone: true }),
  disconnectReason: text("disconnect_reason"),
  templatesSyncedAt: timestamp("templates_synced_at", { withTimezone: true }),
  templatesNotifiedAt: timestamp("templates_notified_at", { withTimezone: true }),
  appSyncedAt: timestamp("app_synced_at", { withTimezone: true }),
});

/** Traduz o `wamid` da Meta para o id da Gupshup (`gs_id`), que é o que as mensagens e o saldo guardam (0167). */
export const whatsappGupshupIds = pgTable(
  "whatsapp_gupshup_ids",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    wamid: text("wamid").notNull(),
    gsId: text("gs_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.wamid] }), index("whatsapp_gupshup_ids_created").on(t.createdAt)],
);

export const serviceCategories = pgTable("service_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
});

export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id").references(() => serviceCategories.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  durationMin: integer("duration_min").notNull(),
  priceCents: integer("price_cents").notNull(),
  /** false = excluído (arquivado: o histórico ainda aponta para ele) */
  active: boolean("active").notNull().default(true),
  position: integer("position").notNull().default(0),
  color: text("color").notNull().default("lav"),
  bufferMin: integer("buffer_min").notNull().default(0),
  priceFrom: boolean("price_from").notNull().default(false),
  /** false = pausado: some do novo agendamento, os marcados continuam */
  bookable: boolean("bookable").notNull().default(true),
  showInSlots: boolean("show_in_slots").notNull().default(true),
  notes: text("notes"),
  /** Retorno aproximado em dias (ex.: unha 15); null = serviço sem retorno */
  returnDays: integer("return_days"),
  /** false = não aparece no link de agendamento online (0130) */
  publicVisible: boolean("public_visible").notNull().default(true),
  /** true = exige sinal: o agendamento online não marca, manda chamar no WhatsApp (0130) */
  depositRequired: boolean("deposit_required").notNull().default(false),
  /** true = "Todas" fazem (0137); false = só as ligadas em `serviceProfessionals` */
  assignAll: boolean("assign_all").notNull().default(true),
  /** Serviço próprio de quem aluga o espaço (0137); null = do estabelecimento */
  ownerProfessionalId: uuid("owner_professional_id").references(() => professionals.id, { onDelete: "restrict" }),
});

/** Quem faz cada serviço e o preço/tempo dela (0137). Regra em `features/services/by-professional.ts` */
export const serviceProfessionals = pgTable(
  "service_professionals",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id")
      .notNull()
      .references(() => professionals.id, { onDelete: "cascade" }),
    /** null = igual ao serviço; 0 = cortesia */
    priceCents: integer("price_cents"),
    durationMin: integer("duration_min"),
  },
  (t) => [
    primaryKey({ columns: [t.serviceId, t.professionalId] }),
    index("service_professionals_pro").on(t.tenantId, t.professionalId),
  ],
);

export const appointmentStatus = pgEnum("appointment_status", [
  "pending_confirmation",
  "confirmed",
  "cancelled",
  "done",
  "no_show",
  "reschedule_requested",
]);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /**
     * Quem atende. Se vier null, a trigger da 0074 preenche com a primeira profissional do salão.
     * O default null só deixa o insert omitir a coluna; o NOT NULL vale depois da trigger.
     */
    professionalId: uuid("professional_id")
      .notNull()
      .default(sql`null`)
      .references(() => professionals.id),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    bufferMin: integer("buffer_min").notNull().default(0),
    /** ends_at + intervalo; quem calcula é o trigger do banco (o default aqui só deixa o insert omitir) */
    blockedUntil: timestamp("blocked_until", { withTimezone: true }).notNull().defaultNow(),
    priceCents: integer("price_cents").notNull(),
    status: appointmentStatus("status").notNull().default("pending_confirmation"),
    googleEventId: text("google_event_id"),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    /** Quando a IA passou a conversa para a profissional (só uma vez por agendamento) */
    aiHandoffAt: timestamp("ai_handoff_at", { withTimezone: true }),
    /** Quando a cliente respondeu ao lembrete; só a primeira resposta muda o status */
    replyAt: timestamp("reply_at", { withTimezone: true }),
    /** Quando perguntamos "cancelar ou remarcar?"; enquanto vale, 1/2 respondem a essa pergunta */
    cancelAskedAt: timestamp("cancel_asked_at", { withTimezone: true }),
    /** Pedido de remarcar/cancelar feito pela cliente no link público (não há mensagem); null = não veio do link */
    linkRequestAt: timestamp("link_request_at", { withTimezone: true }),
    /** Reforço único de confirmação já enviado */
    nudgeSentAt: timestamp("nudge_sent_at", { withTimezone: true }),
    /** Quando a dona foi avisada de que a cliente não respondeu aos avisos (uma vez por agendamento) */
    noReplyAt: timestamp("no_reply_at", { withTimezone: true }),
    /** Resposta automática guardada porque a cliente escreveu entre 21h e 6h; sai às 6h */
    pendingReply: text("pending_reply"),
    /** Dia que a cliente pediu ao remarcar pelo WhatsApp (YYYY-MM-DD); zera quando o horário muda */
    reschedulePrefDate: date("reschedule_pref_date"),
    /** Horário pedido (HH:MM), se ela disse */
    reschedulePrefTime: text("reschedule_pref_time"),
    /** Período pedido sem horário exato: manha, tarde ou noite */
    reschedulePrefPeriod: text("reschedule_pref_period").$type<"manha" | "tarde" | "noite">(),
    /** Quando o pedido de dia/horário chegou */
    reschedulePrefAt: timestamp("reschedule_pref_at", { withTimezone: true }),
    /** Aviso de remarcação pendente: pode sair a partir deste instante (o arraste espera o Desfazer); null = nada a avisar */
    rescheduleNoticeAt: timestamp("reschedule_notice_at", { withTimezone: true }),
    /** Aviso de cancelamento pendente: sai a partir daqui (depois do Desfazer); null = nada a mandar */
    cancelNoticeAt: timestamp("cancel_notice_at", { withTimezone: true }),
    /** Aviso de sinal recebido pendente: sai (e confirma o horário) a partir daqui, depois do Desfazer */
    depositNoticeAt: timestamp("deposit_notice_at", { withTimezone: true }),
    /** Mensagem de agendamento que falhou por instabilidade: o worker tenta de novo a partir daqui */
    bookingRetryAt: timestamp("booking_retry_at", { withTimezone: true }),
    /** Quando a mensagem de agendamento saiu (automática ou pelo botão do cartão); null = não saiu */
    bookingSentAt: timestamp("booking_sent_at", { withTimezone: true }),
    /** Instruções de pagamento a entregar (migration 0113): nopay | code | resend | failed; null = nada pendente */
    payInstructionsState: text("pay_instructions_state").$type<"nopay" | "code" | "resend" | "failed">(),
    payInstructionsRetryAt: timestamp("pay_instructions_retry_at", { withTimezone: true }),
    payInstructionsTries: smallint("pay_instructions_tries").notNull().default(0),
    payInstructionsNotifiedAt: timestamp("pay_instructions_notified_at", { withTimezone: true }),
    /** Horário que a cliente conhece (da última mensagem); igual ao atual = não há o que avisar */
    notifiedStartsAt: timestamp("notified_starts_at", { withTimezone: true }),
    /** Desconto do agendamento: "pct" (value = %) ou "brl" (value = centavos). price_cents já vem descontado. */
    discountKind: text("discount_kind").$type<"pct" | "brl">(),
    discountValue: integer("discount_value"),
    discountCents: integer("discount_cents").notNull().default(0),
    /** Extra do agendamento em centavos (migration 0068); já somado em price_cents. 0 = sem extra */
    extraCents: integer("extra_cents").notNull().default(0),
    /** Descrição opcional do extra (até 60 caracteres); vazio mostra "Valor adicional" */
    extraLabel: text("extra_label"),
    /** Observação livre (ex.: motivo do desconto), até 300 caracteres */
    notes: text("notes"),
    /** Data prevista do retorno, gravada ao concluir (menor retorno entre os serviços); null = sem retorno */
    returnDueOn: date("return_due_on"),
    /** "Não precisa": a dona dispensou o retorno deste atendimento */
    returnSkippedAt: timestamp("return_skipped_at", { withTimezone: true }),
    /** Quando a dona marcou que a cliente pagou (antes do começo = pago adiantado); null = não marcado */
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** Forma de pagamento (opcional, só com paid_at) */
    paymentMethod: text("payment_method").$type<"pix" | "dinheiro" | "cartao">(),
    /** Login que registrou o pagamento, base do "Meu caixa" (migration 0139) */
    paidBy: text("paid_by"),
    /** Pacote da cliente usado neste atendimento (migration 0051) */
    clientPackageId: uuid("client_package_id"),
    /** Horário fixo que gerou este atendimento (migration 0136) */
    fixedSlotId: uuid("fixed_slot_id"),
    /** Data da série que ele cumpre; não muda ao remarcar só este */
    fixedDate: date("fixed_date", { mode: "string" }),
    /** Promoção de desconto usada neste atendimento (migration 0054) */
    promotionId: uuid("promotion_id"),
    /** Presente de aniversário aplicado neste atendimento (migration 0111) */
    birthdayGiftId: uuid("birthday_gift_id"),
    /** Sinal pedido à cliente ao agendar, em centavos (migration 0055); só vira caixa ao marcar recebido */
    depositRequestedCents: integer("deposit_requested_cents"),
    /** Quando o link de pagamento sai sozinho para a cliente (migration 0093); null = sem agendamento */
    depositLinkAt: timestamp("deposit_link_at", { withTimezone: true }),
    /** Quando esse link agendado saiu; null = ainda não saiu */
    depositLinkSentAt: timestamp("deposit_link_sent_at", { withTimezone: true }),
    /** Concluído sozinho pelo sistema depois do fim (migration 0064); a dona trocar o status zera */
    autoDoneAt: timestamp("auto_done_at", { withTimezone: true }),
    /** De onde veio (0130): "public" = o próprio cliente marcou pelo link; null = a dona pelo app. Alimenta o sino. */
    bookedVia: text("booked_via").$type<"public" | "ai">(),
    /** Pedido de remarcar ou cancelar feito pela IA (0174) */
    aiRequestAt: timestamp("ai_request_at", { withTimezone: true }),
    /** "Espera meu ok" (0130): o agendamento do link ainda não foi aprovado pela dona; nada automático sai para a cliente */
    awaitingOwner: boolean("awaiting_owner").notNull().default(false),
    /** Reserva do link aguardando pagamento até esta hora (0132); null = nada reservado */
    publicHoldUntil: timestamp("public_hold_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("appointments_tenant_start").on(t.tenantId, t.startsAt),
    index("appointments_professional_start").on(t.professionalId, t.startsAt),
    unique("appointments_fixed_slot_start").on(t.fixedSlotId, t.startsAt),
    unique("appointments_fixed_slot_date").on(t.fixedSlotId, t.fixedDate),
    index("appointments_birthday_gift").on(t.birthdayGiftId).where(sql`${t.birthdayGiftId} is not null`),
    // Presente do mesmo estabelecimento (0111): FK composta para o UNIQUE (tenant_id, id)
    foreignKey({
      name: "appointments_birthday_gift_fk",
      columns: [t.tenantId, t.birthdayGiftId],
      foreignColumns: [birthdayGifts.tenantId, birthdayGifts.id],
    }),
  ],
);

/** Serviços do atendimento, na ordem escolhida, com valor e duração do momento do agendamento. */
export const appointmentServices = pgTable(
  "appointment_services",
  {
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    position: smallint("position").notNull(),
    priceCents: integer("price_cents").notNull(),
    durationMin: integer("duration_min").notNull(),
  },
  (t) => [primaryKey({ columns: [t.appointmentId, t.position] })],
);

export const blocks = pgTable("blocks", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  /** null = vale para o salão todo (ex.: feriado, evento importado) */
  professionalId: uuid("professional_id").references(() => professionals.id, { onDelete: "cascade" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  reason: text("reason"),
  /**
   * "app" = bloqueio criado aqui; "google"/"icloud" = evento importado (somente leitura); "holiday" = folga de
   * feriado (external_uid = a data; aberto para atendimento = converted_at preenchido)
   */
  source: text("source").notNull().default("app"),
  googleEventId: text("google_event_id"),
  /** UID do evento do iCloud (com o início, nas repetições). */
  externalUid: text("external_uid"),
  /** Evento de fora que virou atendimento: escondido e não ocupa mais o horário. */
  convertedAt: timestamp("converted_at", { withTimezone: true }),
  /** Calendário do iCloud de onde veio (cada calendário só refaz os seus). */
  icloudCalendarId: uuid("icloud_calendar_id").references(() => icloudCalendars.id, { onDelete: "cascade" }),
});

/** Calendários do iCloud lidos pelo link público (um por calendário: Pessoal, Trabalho…). Link nunca vai para a tela. */
export const icloudCalendars = pgTable(
  "icloud_calendars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** Nome lido do próprio calendário (X-WR-CALNAME) */
    name: text("name"),
    eventCount: integer("event_count").notNull().default(0),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    /** null = ok; senão o tipo do erro da última leitura */
    syncError: text("sync_error").$type<"not_found" | "failed" | "too_big" | "not_calendar">(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("icloud_calendars_tenant_id_url_key").on(t.tenantId, t.url)],
);

export const workingHours = pgTable(
  "working_hours",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id")
      .notNull()
      .references(() => professionals.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    opens: text("opens").notNull(),
    closes: text("closes").notNull(),
    /** Pausa fixa do dia (HH:MM); as duas nulas = sem pausa. */
    breakStart: text("break_start"),
    breakEnd: text("break_end"),
  },
  (t) => [primaryKey({ columns: [t.professionalId, t.weekday] })],
);

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Conversa com a cliente pelo WhatsApp: o que o app mandou e o que chegou pelo webhook. */
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
    /** "out" | "in" */
    direction: text("direction").notNull(),
    /** MessageKind de features/messaging/store */
    kind: text("kind").notNull(),
    body: text("body").notNull(),
    /** Intent de features/messaging/replies (confirmar, remarcar ou cancelar, na resposta ao lembrete) */
    intent: text("intent"),
    /** Id da mensagem no WhatsApp: barra o webhook repetido e o eco do próprio envio */
    externalId: text("external_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** Só nas enviadas: pending (WhatsApp ainda não recebeu), sent, delivered, read, failed. null = antes de 0089 */
    delivery: text("delivery"),
    deliveryAt: timestamp("delivery_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.tenantId, t.externalId), index("messages_client_created").on(t.clientId, t.createdAt)],
);

/** Possível resposta a uma pergunta do sistema que ele não entendeu (migration 0057). Só o painel do dono lê. */
export const unclearReplies = pgTable(
  "unclear_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
    question: text("question").notNull().$type<"reminder" | "ambiguous">(),
    body: text("body").notNull(),
    aiIntent: text("ai_intent"),
    aiConfidence: real("ai_confidence"),
    decision: text("decision").notNull().$type<"alerted" | "silent" | "guess" | "ambiguous">(),
    label: text("label").$type<"confirm" | "cancel" | "reschedule" | "late" | "question" | "other">(),
    labeledAt: timestamp("labeled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("unclear_replies_created").on(t.createdAt), index("unclear_replies_client").on(t.clientId)],
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Dia do gasto (YYYY-MM-DD, calendário do estúdio) */
    spentOn: date("spent_on", { mode: "string" }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    /** Id padrão de EXPENSE_CATEGORIES (features/finance/expenses) ou uuid de expense_categories */
    category: text("category").notNull(),
    note: text("note"),
    /** Lançado por uma despesa fixa (null = lançado à mão) */
    recurringId: uuid("recurring_id").references(() => recurringExpenses.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("expenses_tenant_spent").on(t.tenantId, t.spentOn)],
);

/** Categoria de gasto criada pela dona (features/finance/categories). As 6 padrão ficam no código. */
export const expenseCategories = pgTable("expense_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  tint: text("tint").notNull().default("blue"),
  icon: text("icon").notNull().default("sparkles"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Despesa fixa: vira um gasto do mês sozinha (features/finance/recurring). */
export const recurringExpenses = pgTable(
  "recurring_expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    amountCents: integer("amount_cents").notNull(),
    category: text("category").notNull(),
    /** 1–31; em mês mais curto vale o último dia */
    dueDay: smallint("due_day").notNull(),
    status: text("status").notNull().default("active").$type<"active" | "paused" | "ended">(),
    /** 1º dia do último mês já lançado (YYYY-MM-01) */
    lastMonth: date("last_month", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("recurring_expenses_tenant_status").on(t.tenantId, t.status)],
);

/** Listas de vagas salvas (Vagas > Personalizada): nome + filtros, para reutilizar. */
export const slotLists = pgTable(
  "slot_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id")
      .notNull()
      .references(() => professionals.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** CustomConfig de features/hours/custom-slots (validada com zod ao ler e ao gravar) */
    config: jsonb("config").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.professionalId, t.name)],
);

/** Avisos do dia no celular da profissional: um por tipo e dia (o worker não repete). */
export const ownerNotices = pgTable(
  "owner_notices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().$type<"day_off" | "morning" | "day_end" | "week" | "holiday" | "good_morning" | "holiday_off">(),
    day: date("day", { mode: "string" }).notNull(),
    variant: smallint("variant").notNull().default(0),
    title: text("title").notNull(),
    body: text("body").notNull(),
    detail: text("detail"),
    /** Aviso de feriado (holiday_off): quando ela respondeu; some do sino */
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.tenantId, t.kind, t.day)],
);

/**
 * Chaves pessoais da API (Siri e Atalhos do iPhone). Só o hash fica aqui; `last4` identifica na tela.
 * Só leitura: `read` (Atalhos), `widget` (Android) e `siri` (app do iPhone). Desligada = `revoked_at` preenchido.
 */
export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id"),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  scope: text("scope").notNull().default("read").$type<"read" | "widget" | "siri">(),
  last4: text("last4").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  /** Preenchido = código de pareamento ainda não trocado (não vale como chave). */
  pairingExpiresAt: timestamp("pairing_expires_at", { withTimezone: true }),
});

/**
 * Extrato da carteira da cliente (0049): só inserção. Correção = linha do mesmo tipo com valor negativo e
 * `reversesId`. Regras de saldo em features/wallet/rules.ts.
 */
export const clientLedger = pgTable(
  "client_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    appointmentId: uuid("appointment_id"),
    kind: text("kind")
      .notNull()
      .$type<
        | "payment"
        | "refund"
        | "credit_in"
        | "credit_use"
        | "retained"
        | "expire"
        | "session_grant"
        | "session_reserve"
        | "session_use"
        | "session_return"
      >(),
    amountCents: integer("amount_cents").notNull().default(0),
    sessions: integer("sessions").notNull().default(0),
    method: text("method").$type<"pix" | "dinheiro" | "cartao">(),
    reason: text("reason"),
    reversesId: uuid("reverses_id"),
    /** Id do pagamento no provedor (0085): "mp:<id>" ou "mp:<id>:refund"; único = webhook repetido não duplica */
    externalId: text("external_id"),
    /** Taxa do cartão gravada no pagamento (0116); a anulação copia o valor negativo */
    feeCents: integer("fee_cents").notNull().default(0),
    clientPackageId: uuid("client_package_id"),
    /** Venda de produtos que gerou o lançamento da parte do serviço (0177) */
    saleId: uuid("sale_id"),
    /** Quem ficou com o dinheiro (0140): "professional" só em atendimento de quem aluga */
    payee: text("payee").$type<"salon" | "professional">().notNull().default("salon"),
    createdBy: text("created_by"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("client_ledger_client").on(t.tenantId, t.clientId, t.occurredAt),
    index("client_ledger_author")
      .on(t.tenantId, t.createdBy, t.createdAt.desc())
      .where(sql`${t.kind} = 'payment'`),
  ],
);

/** Venda de produtos (0177), avulsa ou junto do que falta de um atendimento. Regras em features/sales. */
export const productSales = pgTable("product_sales", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  clientId: uuid("client_id"),
  appointmentId: uuid("appointment_id"),
  status: text("status").notNull().$type<SaleStatus>(),
  method: text("method").notNull().$type<SaleMethod>(),
  productsCents: integer("products_cents").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  serviceCents: integer("service_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull(),
  feeCents: integer("fee_cents").notNull().default(0),
  requestKey: uuid("request_key").notNull(),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
});

export const productSaleItems = pgTable("product_sale_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  saleId: uuid("sale_id").notNull(),
  productId: uuid("product_id").notNull(),
  name: text("name").notNull(),
  qty: integer("qty").notNull(),
  unitCents: integer("unit_cents").notNull(),
  unitCostCents: integer("unit_cost_cents"),
});

/** Produto do salão (0092): revenda, uso no salão ou os dois. Estoque = soma de `stockMoves.qty`. */
export const products = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category"),
  /** Revenda exige preço (o banco confere); uso no salão não */
  useKind: text("use_kind").notNull().default("sale").$type<"sale" | "internal" | "both">(),
  priceCents: integer("price_cents"),
  costCents: integer("cost_cents"),
  minStock: integer("min_stock"),
  active: boolean("active").notNull().default(true),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  position: integer("position").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Extrato de estoque (0092): só inserção. `qty` é a variação (nunca zero). Correção = nova linha com `reversesId`.
 */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull(),
    kind: text("kind").notNull().$type<"purchase" | "sale" | "internal_use" | "loss" | "count" | "return">(),
    qty: integer("qty").notNull(),
    unitCostCents: integer("unit_cost_cents"),
    /** Linha da conta que vendeu (Parte 2) */
    tabLineRef: text("tab_line_ref"),
    /** Compra lançada como gasto; vira null se o gasto for apagado */
    expenseId: uuid("expense_id"),
    reversesId: uuid("reverses_id"),
    reason: text("reason"),
    createdBy: text("created_by"),
    /** Horário que gerou a baixa (0112); null = movimento avulso */
    appointmentId: uuid("appointment_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stock_moves_product").on(t.tenantId, t.productId, t.occurredAt),
    index("stock_moves_appointment")
      .on(t.tenantId, t.appointmentId)
      .where(sql`${t.appointmentId} is not null`),
    index("stock_moves_expense").on(t.tenantId, t.expenseId).where(sql`${t.expenseId} is not null`),
    index("stock_moves_created_by").on(t.createdBy).where(sql`${t.createdBy} is not null`),
  ],
);

/**
 * Produto usado/vendido num horário (0112). `client` = cobrado; `salon` = só baixa de estoque.
 * Sem DELETE: desfazer = state 'cancelled'.
 */
export const appointmentProducts = pgTable(
  "appointment_products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id").notNull(),
    productId: uuid("product_id").notNull(),
    qty: integer("qty").notNull(),
    kind: text("kind").notNull().$type<"client" | "salon">(),
    origin: text("origin").notNull().$type<"manual" | "recipe">(),
    state: text("state").notNull().default("pending").$type<"pending" | "debited" | "charged" | "cancelled">(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("appointment_products_product").on(t.tenantId, t.productId)],
);

/** Receita do serviço (0112): sugestão que pré-marca a folha de concluir. */
export const serviceProducts = pgTable(
  "service_products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id").notNull(),
    productId: uuid("product_id").notNull(),
    qty: integer("qty").notNull(),
    kind: text("kind").notNull().default("salon").$type<"client" | "salon">(),
  },
  (t) => [unique("service_products_uq").on(t.tenantId, t.serviceId, t.productId)],
);

/** Ficha técnica da cliente (0121): versões só de inserção do mapa de cílios e da fórmula de cor. */
export const clientFichas = pgTable(
  "client_fichas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    kind: text("kind").notNull().$type<"lash" | "color">(),
    /** Formato por tipo validado com zod no código */
    data: jsonb("data").notNull().$type<unknown>(),
    appointmentId: uuid("appointment_id"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("client_fichas_latest").on(t.tenantId, t.clientId, t.kind, t.createdAt.desc())],
);

/** Modelos de pacote do salão (0051): "Pague X, leve Y" e "Pacote de sessões". */
export const packageTemplates = pgTable("package_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().$type<"pay_x" | "sessions">(),
  name: text("name").notNull(),
  serviceId: uuid("service_id").notNull(),
  sessionsPaid: smallint("sessions_paid"),
  sessionsTotal: smallint("sessions_total").notNull(),
  priceCents: integer("price_cents").notNull(),
  validDays: smallint("valid_days"),
  /** 0052: período de venda e "as N primeiras clientes" (null = sem) */
  startsOn: date("starts_on", { mode: "string" }),
  endsOn: date("ends_on", { mode: "string" }),
  maxClients: smallint("max_clients"),
  /** 0052: serviços em que a sessão vale (inclui serviceId, o de referência do preço) */
  serviceIds: uuid("service_ids").array().notNull(),
  active: boolean("active").notNull().default(true),
  /** 0054: venda pausada (continua na lista) */
  paused: boolean("paused").notNull().default(false),
  /** 0138: só com estas profissionais (null = salão todo) e quem criou (null = a dona) */
  professionalIds: uuid("professional_ids").array(),
  createdByProfessionalId: uuid("created_by_professional_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Promoção de desconto no agendamento (0054): % ou R$ nos serviços, período e "as N primeiras" opcionais. */
export const promotions = pgTable("promotions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name"),
  discountKind: text("discount_kind").notNull().$type<"pct" | "brl">(),
  discountValue: integer("discount_value").notNull(),
  serviceIds: uuid("service_ids").array().notNull(),
  startsOn: date("starts_on", { mode: "string" }),
  endsOn: date("ends_on", { mode: "string" }),
  maxClients: smallint("max_clients"),
  paused: boolean("paused").notNull().default(false),
  /** 0138: só com estas profissionais (null = salão todo) e quem criou (null = a dona) */
  professionalIds: uuid("professional_ids").array(),
  createdByProfessionalId: uuid("created_by_professional_id"),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  /** excluída pela dona depois de usada: some da lista e para de valer; a linha fica para o histórico (0062) */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Presente de aniversário (0111): 1 por cliente por ano; `appointmentId` = horário que usa o presente agora. */
export const birthdayGifts = pgTable(
  "birthday_gifts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    year: smallint("year").notNull(),
    pct: smallint("pct").notNull(),
    validUntil: date("valid_until", { mode: "string" }).notNull(),
    // AnyPgColumn: appointments aponta de volta (FK composta do presente), então o tipo não pode se auto-referenciar
    appointmentId: uuid("appointment_id").references((): AnyPgColumn => appointments.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Nomes e regras iguais aos da 0111 (constraints sem nome no SQL ganham o nome padrão do Postgres)
    unique("birthday_gifts_tenant_id_id_key").on(t.tenantId, t.id),
    unique("birthday_gifts_tenant_id_client_id_year_key").on(t.tenantId, t.clientId, t.year),
    index("birthday_gifts_appointment")
      .on(t.appointmentId)
      .where(sql`${t.appointmentId} is not null`),
    check("birthday_gifts_year_check", sql`${t.year} between 2000 and 2200`),
    check("birthday_gifts_pct_check", sql`${t.pct} between 5 and 50`),
  ],
);

/** Parabéns automático (0112): 1 linha por cliente por ano, reservada antes do envio (idempotência do job das 9h). */
export const birthdaySends = pgTable(
  "birthday_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    year: smallint("year").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    /** sending (reservado) | sent | failed (vira aviso no sino) */
    status: text("status").notNull().default("sending"),
  },
  (t) => [unique("birthday_sends_client_year").on(t.tenantId, t.clientId, t.year)],
);

/** Aviso automático do saldo do pacote (0117): 1 linha por pacote, tipo e dia, reservada antes do envio (idempotência do job das 10h). */
export const packageNudges = pgTable(
  "package_nudges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientPackageId: uuid("client_package_id").notNull(),
    /** idle (parado há 30+ dias) | expiring (vence em até 15 dias) */
    kind: text("kind").notNull(),
    sentOn: date("sent_on").notNull(),
    /** sending (reservado) | sent | failed */
    status: text("status").notNull().default("sending"),
  },
  (t) => [unique("package_nudges_once").on(t.clientPackageId, t.kind, t.sentOn)],
);

/** Link público "complete seu cadastro" (0113): só o SHA-256 do token fica guardado; vale 60 dias. */
export const clientProfileLinks = pgTable("client_profile_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Freio por IP da página pública do link (0113): 1 linha por (hash do IP, hora), sem tenant. */
export const profileLinkAttempts = pgTable(
  "profile_link_attempts",
  {
    ipHash: text("ip_hash").notNull(),
    hourStart: timestamp("hour_start", { withTimezone: true }).notNull(),
    tries: integer("tries").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.ipHash, t.hourStart] })],
);

/** Código de confirmação do agendamento online (0130): só hashes; vale 10 min e 5 tentativas; o ticket (15 min) libera o agendamento. */
export const publicBookingCodes = pgTable("public_booking_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  phoneE164: text("phone_e164").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  tries: smallint("tries").notNull().default(0),
  usedAt: timestamp("used_at", { withTimezone: true }),
  ticketHash: text("ticket_hash").unique(),
  ticketExpiresAt: timestamp("ticket_expires_at", { withTimezone: true }),
  ticketUsedAt: timestamp("ticket_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Convite para entrar no salão (profissional ou gerente). Só o hash do token fica aqui; vale 7 dias. */
export const teamInvites = pgTable(
  "team_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    role: text("role").notNull().$type<"admin" | "professional" | "reception">(),
    professionalId: uuid("professional_id").references(() => professionals.id, { onDelete: "cascade" }),
    /** Preenchido: só a conta com este e-mail aceita. */
    email: text("email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdBy: text("created_by"),
    /** Envio do convite pelo WhatsApp do salão (0143) */
    externalId: text("external_id"),
    delivery: text("delivery").$type<"pending" | "sent" | "delivered" | "read" | "failed">(),
    deliveryAt: timestamp("delivery_at", { withTimezone: true }),
    /** Convite por código (0154): contato, canal e estado do código de 6 dígitos (só o hash) */
    phoneE164: text("phone_e164"),
    channel: text("channel").$type<InviteChannel>(),
    codeHash: text("code_hash"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    codeSentAt: timestamp("code_sent_at", { withTimezone: true }),
    codeSends: integer("code_sends").notNull().default(0),
    codeAttempts: integer("code_attempts").notNull().default(0),
    codeVerifiedBy: text("code_verified_by"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("team_invites_tenant").on(t.tenantId, t.createdAt)],
);

/**
 * Contas Google que receberam o evento de um atendimento (0081): a da profissional e, no calendário do salão, a
 * da dona. O evento da profissional também fica em `appointments.google_event_id`. RLS via o atendimento.
 */
export const googleEventLinks = pgTable(
  "google_event_links",
  {
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    accountUserId: text("account_user_id").notNull(),
    eventId: text("event_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appointmentId, t.accountUserId] })],
);

/** Nota que o cliente dá ao atendimento pelo link (0169): uma por agendamento, 1 a 5. */
export const appointmentRatings = pgTable("appointment_ratings", {
  appointmentId: uuid("appointment_id")
    .primaryKey()
    .references(() => appointments.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  stars: smallint("stars").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** "Lembrar neste celular" (0132): hash do token do cookie por estabelecimento e telefone. */
export const publicBookingDevices = pgTable(
  "public_booking_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    phoneE164: text("phone_e164").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("public_booking_devices_phone").on(t.tenantId, t.phoneE164)],
);

/** Freio por hora do código (0130): 1 linha por (hash do telefone ou do IP, hora), sem tenant. */
export const publicBookingAttempts = pgTable(
  "public_booking_attempts",
  {
    keyHash: text("key_hash").notNull(),
    hour: timestamp("hour", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.keyHash, t.hour] })],
);

/** Pacote vendido para uma cliente (0051): cópia do modelo; as sessões estão no extrato. */
export const clientPackages = pgTable(
  "client_packages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    templateId: uuid("template_id"),
    name: text("name").notNull(),
    serviceId: uuid("service_id").notNull(),
    serviceIds: uuid("service_ids").array().notNull(),
    sessionsTotal: smallint("sessions_total").notNull(),
    priceCents: integer("price_cents").notNull(),
    soldOn: date("sold_on", { mode: "string" }).notNull(),
    expiresOn: date("expires_on", { mode: "string" }),
    /** 0138: cópia do escopo do modelo na venda */
    professionalIds: uuid("professional_ids").array(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Venda por link (0128): valor ainda a receber; não nulo = link não pago */
    awaitingCents: integer("awaiting_cents"),
    /** Quando enviar o link de pagamento */
    linkAt: timestamp("link_at", { withTimezone: true }),
    linkSentAt: timestamp("link_sent_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** Venda com sinal (0133): restante a receber depois do sinal; nulo = sem restante */
    balanceCents: integer("balance_cents"),
    /** Quando enviar o link do restante */
    balanceLinkAt: timestamp("balance_link_at", { withTimezone: true }),
    balanceLinkSentAt: timestamp("balance_link_sent_at", { withTimezone: true }),
  },
  (t) => [
    index("client_packages_link_due_idx")
      .on(t.linkAt)
      .where(sql`${t.linkAt} is not null and ${t.cancelledAt} is null`),
    index("client_packages_balance_due_idx")
      .on(t.balanceLinkAt)
      .where(sql`${t.balanceLinkAt} is not null and ${t.cancelledAt} is null`),
  ],
);

/** Conta Mercado Pago do estabelecimento (0084). Tokens cifrados; professional_id reservado ao plano Empresa. */
export const paymentAccounts = pgTable("payment_accounts", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  professionalId: uuid("professional_id"),
  provider: text("provider").$type<"mercadopago">().notNull().default("mercadopago"),
  mpUserId: text("mp_user_id").notNull().unique(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  publicKey: text("public_key"),
  liveMode: boolean("live_mode").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  status: text("status").$type<"active" | "revoked">().notNull().default("active"),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ChargeKind = "deposit" | "balance" | "package" | "package_balance" | "sale";
export type ChargeStatus = "open" | "paid" | "expired" | "mismatch" | "refunded" | "cancelled";

/** Cobrança de sinal pelo Mercado Pago (0085). O link da cliente guarda só o hash do token. */
export const paymentsOnline = pgTable(
  "payments_online",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Nulo quando a cobrança é de um pacote (0128); exatamente um de appointmentId/clientPackageId */
    appointmentId: uuid("appointment_id"),
    clientPackageId: uuid("client_package_id").references(() => clientPackages.id),
    /** Nulo só na cobrança de venda (0177): o cliente fica na venda */
    clientId: uuid("client_id"),
    /** Venda de produtos cobrada por QR (0177) */
    saleId: uuid("sale_id"),
    amountCents: integer("amount_cents").notNull(),
    /** 'deposit' = sinal; 'balance' = restante enviado pelo botão "Enviar link do restante" (0091); 'package' = venda de pacote por link (0128); 'package_balance' = restante do pacote (0133) */
    kind: text("kind").$type<ChargeKind>().notNull().default("deposit"),
    status: text("status").$type<ChargeStatus>().notNull().default("open"),
    method: text("method").$type<"pix" | "cartao">(),
    linkTokenHash: text("link_token_hash").notNull().unique(),
    mpPaymentId: text("mp_payment_id").unique(),
    pixQr: text("pix_qr"),
    pixQrBase64: text("pix_qr_base64"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** Venceu sem pagamento e gerou o aviso único "ainda não recebi o sinal" (0086) */
    warnedAt: timestamp("warned_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("payments_online_target_chk", sql`num_nonnulls(${t.appointmentId}, ${t.clientPackageId}, ${t.saleId}) = 1`),
    index("payments_online_package")
      .on(t.clientPackageId)
      .where(sql`${t.clientPackageId} is not null`),
  ],
);

/** Avisos do Mercado Pago já tratados (0085); só o dono do banco usa. */
export const paymentEvents = pgTable("payment_events", {
  id: text("id").primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
});

export type BillingSubStatus = "pending" | "active" | "past_due" | "canceled" | "expired";
export type BillingPayStatus = "approved" | "pending" | "rejected" | "refunded" | "charged_back" | "cancelled";

/** Mudança agendada para a próxima cobrança (descer faixa ou desligar a Agenda automática). */
export type PendingPlanChange = {
  planId: "individual" | "empresa_2_3" | "empresa_4_6" | "empresa_7_10";
  interval: "month" | "year";
  autoAgenda: boolean;
  amountCents: number;
  requestedAt: string;
  /** Proposta ao cancelar: valor cheio do plano atual enquanto o desconto vale */
  offer?: { fullCents: number };
};

/** Assinatura do estabelecimento na Bubbly (0122). Escrita só pelo dono do banco; app_user só lê. */
export const billingSubscriptions = pgTable("billing_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  planId: text("plan_id").$type<"individual" | "empresa_2_3" | "empresa_4_6" | "empresa_7_10">().notNull(),
  interval: text("interval").$type<"month" | "year">().notNull(),
  /** 'card' renova sozinho; 'pix' é cobrança avulsa por período */
  paymentMethod: text("payment_method").$type<"card" | "pix">().notNull().default("card"),
  status: text("status").$type<BillingSubStatus>().notNull(),
  amountCents: integer("amount_cents").notNull(),
  mpPreapprovalId: text("mp_preapproval_id").unique(),
  replacesId: uuid("replaces_id").references((): AnyPgColumn => billingSubscriptions.id),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  nextPaymentAt: timestamp("next_payment_at", { withTimezone: true }),
  canceledAt: timestamp("canceled_at", { withTimezone: true }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  autoAgenda: boolean("auto_agenda").notNull().default(false),
  pendingChange: jsonb("pending_change").$type<PendingPlanChange | null>(),
  /** Motivo escolhido ao cancelar (0124): caro, pouco_movimento, nao_consegui_usar, outro_sistema, outro */
  cancelReason: text("cancel_reason"),
  /** Marcou "Receber novidades da Bubbly" ao cancelar (0124) */
  marketingOptIn: boolean("marketing_opt_in").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Pagamento de assinatura no Mercado Pago (0122). O status avança; o valor não muda (trigger). */
export const billingPayments = pgTable("billing_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  subscriptionId: uuid("subscription_id")
    .notNull()
    .references(() => billingSubscriptions.id, { onDelete: "cascade" }),
  mpPaymentId: text("mp_payment_id").notNull().unique(),
  amountCents: integer("amount_cents").notNull(),
  paymentMethod: text("payment_method").$type<"card" | "pix">().notNull().default("card"),
  status: text("status").$type<BillingPayStatus>().notNull(),
  statusDetail: text("status_detail"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Conta do Mercado Pago que recebe as assinaturas (0150). Linha única, só o servidor lê; tokens cifrados. */
export const billingReceiver = pgTable("billing_receiver", {
  id: boolean("id").primaryKey().default(true),
  mpUserId: text("mp_user_id").notNull(),
  displayName: text("display_name"),
  accountHint: text("account_hint").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  liveMode: boolean("live_mode").notNull(),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  lastError: text("last_error"),
  lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
});

/** Cortesia por período (0124): usa tudo sem pagar e a cobrança volta no fim. Uma `cancel_offer` por assinatura. */
export const billingCourtesyGrants = pgTable("billing_courtesy_grants", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  subscriptionId: uuid("subscription_id").references(() => billingSubscriptions.id, { onDelete: "cascade" }),
  days: integer("days").notNull(),
  source: text("source").$type<"cancel_offer" | "admin">().notNull(),
  reason: text("reason"),
  grantedBy: text("granted_by"),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type BillingPackStatus = "pending" | "approved" | "rejected" | "refunded" | "cancelled";

/** Pacote de mensagens avulso (0123): compra única, vale até o fim do ciclo seguinte. Escrita só pelo dono do banco. */
export const billingMessagePacks = pgTable("billing_message_packs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  packId: text("pack_id").$type<"msgs_500" | "msgs_1000">().notNull(),
  messages: integer("messages").notNull(),
  amountCents: integer("amount_cents").notNull(),
  mpPaymentId: text("mp_payment_id").unique(),
  status: text("status").$type<BillingPackStatus>().notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Forma escolhida e link do Mercado Pago (0163): o clique repetido reusa a compra pendente */
  method: text("method").$type<"pix" | "card">(),
  checkoutUrl: text("checkout_url"),
});

/** Uso do WhatsApp pago pela Bubbly (0160): reserva antes do envio, acerto depois. Escrita só pelo dono do banco. */
export const waUsage = pgTable(
  "wa_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"notice" | "marketing">().notNull(),
    units: integer("units").notNull(),
    /** Franquia do plano na hora do envio */
    franchise: integer("franchise").notNull(),
    status: text("status").$type<"reserved" | "sent" | "released">().notNull(),
    externalId: text("external_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("wa_usage_tenant_created").on(t.tenantId, t.createdAt),
    index("wa_usage_tenant_external").on(t.tenantId, t.externalId).where(sql`external_id IS NOT NULL`),
  ],
);

/** Avisos de uso já enviados (0163), um por mês, nível e limite; sem policy nem grant, só o dono do banco usa. */
export const waUsageAlerts = pgTable(
  "wa_usage_alerts",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    level: text("level").$type<"warn" | "stop">().notNull(),
    usageLimit: integer("usage_limit").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.month, t.level, t.usageLimit] })],
);

/** Avisos de cobrança do Mercado Pago já tratados (0122); sem policy nem grant, só o dono do banco usa. */
export const billingEvents = pgTable("billing_events", {
  id: text("id").primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
});

/**
 * O que falta fazer no Mercado Pago depois da conta excluída (0181): cancelar a assinatura ou devolver um pagamento.
 * Sem `tenant_id` e sem policy nem grant: o estabelecimento já não existe e só o dono do banco usa.
 */
export const billingExitTasks = pgTable("billing_exit_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  mpPreapprovalId: text("mp_preapproval_id").unique(),
  refundSince: timestamp("refund_since", { withTimezone: true }),
  mpPaymentId: text("mp_payment_id").unique(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  doneAt: timestamp("done_at", { withTimezone: true }),
});

/** bytea do Postgres como Buffer (comprovante do sinal). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export type DepositProofStatus = "confirmed" | "short" | "unreadable" | "accepted" | "diff_requested" | "dismissed";

/** Comprovante do sinal mandado pela cliente no WhatsApp (0087). Lido pela IA; a profissional decide o que não bateu. */
export const depositProofs = pgTable(
  "deposit_proofs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    mime: text("mime"),
    image: bytea("image"),
    status: text("status").notNull().$type<DepositProofStatus>(),
    reason: text("reason"),
    amountCents: integer("amount_cents"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    txnId: text("txn_id"),
    aiConfidence: real("ai_confidence"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("deposit_proofs_appointment").on(t.appointmentId),
    index("deposit_proofs_client").on(t.clientId),
    index("deposit_proofs_created").on(t.createdAt),
  ],
);

/** Fechamento de um período (0100). Desde a 0140 é por profissional; os antigos, do salão inteiro, ficam com null. */
export const payrollClosings = pgTable(
  "payroll_closings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").references(() => professionals.id),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
    /** Id do login que fechou */
    closedBy: text("closed_by").notNull(),
    status: text("status").$type<"open" | "settled">().notNull().default("open"),
  },
  (t) => [
    uniqueIndex("payroll_closings_tenant_pro_start")
      .on(t.tenantId, t.professionalId, t.periodStart)
      .where(sql`professional_id IS NOT NULL`),
    uniqueIndex("payroll_closings_tenant_start_legacy")
      .on(t.tenantId, t.periodStart)
      .where(sql`professional_id IS NULL`),
  ],
);

/** Uma profissional dentro de um fechamento (0100): o que entrou, a parte dela e o total a pagar/receber. */
export const payrollLines = pgTable(
  "payroll_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    closingId: uuid("closing_id")
      .notNull()
      .references(() => payrollClosings.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id")
      .notNull()
      .references(() => professionals.id),
    bond: text("bond").notNull(),
    appointments: integer("appointments").notNull(),
    receivedCents: integer("received_cents").notNull(),
    shareCents: integer("share_cents").notNull(),
    rentCents: integer("rent_cents").notNull(),
    salaryCents: integer("salary_cents"),
    adjustCents: integer("adjust_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    direction: text("direction").$type<"pay" | "receive">().notNull(),
    detail: jsonb("detail").notNull(),
    status: text("status").$type<"due" | "paid">().notNull().default("due"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paidBy: text("paid_by"),
    paidMethod: text("paid_method"),
    note: text("note"),
  },
  (t) => [
    unique("payroll_lines_closing_professional").on(t.closingId, t.professionalId),
    index("payroll_lines_tenant_professional").on(t.tenantId, t.professionalId),
  ],
);

/** Ajuste avulso (bônus, desconto) ou correção de fechamento anterior (0100). closing_id null = ainda sem fechamento. */
export const payrollAdjustments = pgTable("payroll_adjustments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  professionalId: uuid("professional_id")
    .notNull()
    .references(() => professionals.id),
  closingId: uuid("closing_id").references(() => payrollClosings.id),
  amountCents: integer("amount_cents").notNull(),
  reason: text("reason").notNull(),
  source: text("source").$type<"manual" | "correction">().notNull(),
  originClosingId: uuid("origin_closing_id"),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Comprovante do pagamento à profissional (0100): imagem até 2 MB no banco, segue o RLS do salão. */
export const payrollReceipts = pgTable(
  "payroll_receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    lineId: uuid("line_id")
      .notNull()
      .references(() => payrollLines.id, { onDelete: "cascade" }),
    mime: text("mime").$type<"image/jpeg" | "image/png" | "image/webp">().notNull(),
    bytes: bytea("bytes").notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payroll_receipts_line").on(t.lineId)],
);

/** Divulgação (0120): uma promoção da dona. A lista de quem recebe fica em `promotion_recipients`. */
export const broadcasts = pgTable("broadcasts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  /** Texto-modelo com {nome}; o rodapé SAIR entra na hora de montar cada mensagem */
  body: text("body").notNull(),
  status: text("status").$type<"sending" | "done" | "cancelled">().notNull().default("sending"),
  total: integer("total").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const broadcastRecipients = pgTable("broadcast_recipients", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  broadcastId: uuid("broadcast_id").notNull(),
  clientId: uuid("client_id")
    .notNull()
    .references(() => clients.id, { onDelete: "cascade" }),
  /** Ordem de envio: quem mais usa o salão primeiro */
  position: integer("position").notNull(),
  status: text("status")
    .$type<"pending" | "sent" | "failed" | "skipped" | "cancelled">()
    .notNull()
    .default("pending"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
});

/** Lista de espera (0125): cliente que quer vaga quando nenhum horário serve. Vale 30 dias; `service_ids` fica ordenado. */
export const waitlistEntries = pgTable(
  "waitlist_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    serviceIds: uuid("service_ids").array().notNull(),
    /** 0-6 (0 = domingo); vazio = qualquer dia */
    weekdays: smallint("weekdays")
      .array()
      .notNull()
      .default(sql`'{}'`),
    /** manha | tarde | noite; vazio = qualquer turno */
    shifts: text("shifts")
      .array()
      .notNull()
      .default(sql`'{}'`),
    status: text("status").notNull().default("waiting").$type<"waiting" | "booked" | "removed" | "expired">(),
    source: text("source").notNull().default("owner").$type<"owner" | "public">(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    appointmentId: uuid("appointment_id"),
    /** Último convite por WhatsApp (0132) */
    invitedAt: timestamp("invited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("waitlist_entries_status").on(t.tenantId, t.status, t.expiresAt),
    index("waitlist_entries_client").on(t.tenantId, t.clientId),
    uniqueIndex("waitlist_entries_one_waiting")
      .on(t.tenantId, t.clientId, t.serviceIds)
      .where(sql`${t.status} = 'waiting'`),
  ],
);

/** Horário já avisado para uma entrada da lista (0126): o UNIQUE (entry_id, slot_start) impede avisar duas vezes. */
export const waitlistOffers = pgTable(
  "waitlist_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => waitlistEntries.id, { onDelete: "cascade" }),
    slotStart: timestamp("slot_start", { withTimezone: true }).notNull(),
    notifiedAt: timestamp("notified_at", { withTimezone: true }).notNull().defaultNow(),
    /** Etapa da conversa: 'notified' = aviso antigo (só push); ver features/waitlist/answer-rules */
    stage: text("stage").$type<OfferStage>().notNull().default("notified"),
    questionAt: timestamp("question_at", { withTimezone: true }),
    questionExternalId: text("question_external_id"),
    depositCents: integer("deposit_cents"),
    /** Serviços ofertados; nulo nas linhas antigas */
    serviceIds: uuid("service_ids").array(),
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
  },
  (t) => [
    unique("waitlist_offers_entry_slot").on(t.entryId, t.slotStart),
    index("waitlist_offers_open").on(t.tenantId, t.stage, t.questionAt),
  ],
);

export type RescheduleOfferStatus = "open" | "accepted" | "chosen" | "declined" | "expired" | "replaced";

/** Oferta de horários para remarcar (0155): a cliente responde com o número de um deles. */
export const rescheduleOffers = pgTable(
  "reschedule_offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    /** [{ startsAt, endsAt }] em ISO, na ordem em que foram numerados na mensagem */
    slots: jsonb("slots").$type<{ startsAt: string; endsAt: string }[]>().notNull(),
    status: text("status").$type<RescheduleOfferStatus>().notNull().default("open"),
    chosenIndex: integer("chosen_index"),
    questionAt: timestamp("question_at", { withTimezone: true }).notNull().defaultNow(),
    questionExternalId: text("question_external_id"),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reschedule_offers_appointment").on(t.tenantId, t.appointmentId),
    index("reschedule_offers_open").on(t.status, t.questionAt),
  ],
);

/**
 * Histórico do horário (0162). Quem grava é a trigger de `appointments`; o autor vem do `withTenant`.
 * O app só lê e marca `notifiedAt` (não reescreve nem apaga: sai junto com o horário).
 */
export const appointmentEvents = pgTable(
  "appointment_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    kind: text("kind")
      .$type<
        | "created"
        | "moved"
        | "professional_changed"
        | "confirmed"
        | "cancelled"
        | "reopened"
        | "approved"
        | "refused"
        | "done"
        | "no_show"
        | "resumed"
      >()
      .notNull(),
    authorKind: text("author_kind").$type<ChangeAuthor["kind"]>().notNull(),
    authorUserId: text("author_user_id"),
    /** Nome na hora da mudança: continua no histórico se a pessoa sair da equipe */
    authorName: text("author_name"),
    /** Os `from*` são nulos na criação */
    fromStartsAt: timestamp("from_starts_at", { withTimezone: true }),
    toStartsAt: timestamp("to_starts_at", { withTimezone: true }).notNull(),
    fromProfessionalId: uuid("from_professional_id").references(() => professionals.id, { onDelete: "set null" }),
    toProfessionalId: uuid("to_professional_id").references(() => professionals.id, { onDelete: "set null" }),
    fromStatus: text("from_status").$type<(typeof appointmentStatus.enumValues)[number]>(),
    toStatus: text("to_status").$type<(typeof appointmentStatus.enumValues)[number]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Quando o aviso desta mudança foi tratado; só vale para as feitas pela equipe */
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
  },
  (t) => [
    index("appointment_events_appointment").on(t.appointmentId, t.id),
    index("appointment_events_tenant_created").on(t.tenantId, t.createdAt),
    index("appointment_events_to_notify")
      .on(t.createdAt)
      .where(sql`${t.notifiedAt} is null and ${t.authorKind} = 'staff'`),
    index("appointment_events_author")
      .on(t.tenantId, t.authorUserId, t.createdAt.desc())
      .where(sql`${t.authorKind} = 'staff'`),
  ],
);

/** Compartilhamento dos contatos de cada profissional com o salão (0142). */
export const contactShares = pgTable(
  "contact_shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id")
      .notNull()
      .references(() => professionals.id, { onDelete: "cascade" }),
    status: text("status").notNull().$type<"requested" | "shared" | "declined" | "stopped">(),
    requestedAt: timestamp("requested_at", { withTimezone: true }),
    requestedBy: text("requested_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    importedCount: integer("imported_count").notNull().default(0),
    lastImportAt: timestamp("last_import_at", { withTimezone: true }),
  },
  (t) => [unique().on(t.tenantId, t.professionalId)],
);

/** Horário fixo (0136): regra que o robô diário mantém marcada; 1 ativo por pacote. */
export const fixedSlots = pgTable(
  "fixed_slots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    clientPackageId: uuid("client_package_id"),
    serviceIds: uuid("service_ids").array().notNull(),
    /** 0 = domingo */
    weekday: smallint("weekday").notNull(),
    /** HH:MM no fuso do estúdio */
    time: text("time").notNull(),
    everyWeeks: smallint("every_weeks").$type<1 | 2 | 4>().notNull(),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    /** Quando a dona foi avisada de que o pacote acabou (uma vez) */
    renewNotifiedAt: timestamp("renew_notified_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("fixed_slots_tenant").on(t.tenantId).where(sql`${t.endedAt} is null`),
    uniqueIndex("fixed_slots_one_per_package").on(t.clientPackageId).where(sql`${t.endedAt} is null`),
  ],
);

/** Data do horário fixo que o robô não marcou; o UNIQUE impede avisar duas vezes. */
export const fixedSlotMisses = pgTable(
  "fixed_slot_misses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fixedSlotId: uuid("fixed_slot_id")
      .notNull()
      .references(() => fixedSlots.id, { onDelete: "cascade" }),
    onDate: date("on_date", { mode: "string" }).notNull(),
    reason: text("reason").$type<"busy" | "blocked" | "closed">().notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [unique("fixed_slot_misses_slot_date").on(t.fixedSlotId, t.onDate)],
);

/** Boas-vindas já reservadas/enviadas por estabelecimento e canal (0152). Só o servidor acessa. */
export const welcomeDeliveries = pgTable(
  "welcome_deliveries",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    channel: text("channel").$type<"email" | "whatsapp">().notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.channel] })],
);

/** Agenda automática (0174): configuração da dona. */
export const aiAgentConfig = pgTable("ai_agent_config", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  guestsOn: boolean("guests_on").notNull().default(false),
  tone: text("tone").$type<import("@/features/agenda-ia/voice").Tone>().notNull().default("acolhedora"),
  emoji: text("emoji").$type<import("@/features/agenda-ia/voice").Emoji>().notNull().default("poucos"),
  rulesOn: boolean("rules_on").notNull().default(true),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiAgentLevels = pgTable(
  "ai_agent_levels",
  {
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    professionalId: uuid("professional_id").notNull().references(() => professionals.id, { onDelete: "cascade" }),
    book: text("book").$type<"auto" | "ask" | "off">().notNull().default("auto"),
    reschedule: text("reschedule").$type<"auto" | "ask" | "off">().notNull().default("auto"),
    cancel: text("cancel").$type<"auto" | "ask" | "off">().notNull().default("ask"),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.professionalId] })],
);

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    phone: text("phone").notNull(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "cascade" }),
    state: text("state").$type<"ai" | "human">().notNull().default("ai"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    replies: integer("replies").notNull().default(0),
    replyDueAt: timestamp("reply_due_at", { withTimezone: true }),
    lastInAt: timestamp("last_in_at", { withTimezone: true }),
    ownerWroteAt: timestamp("owner_wrote_at", { withTimezone: true }),
    proposal: jsonb("proposal"),
    proposalAt: timestamp("proposal_at", { withTimezone: true }),
    misses: integer("misses").notNull().default(0),
    audios: integer("audios").notNull().default(0),
    fallbackSent: boolean("fallback_sent").notNull().default(false),
    handoffReason: text("handoff_reason"),
    notifyAt: timestamp("notify_at", { withTimezone: true }),
    /** Quando a pessoa devolveu a conversa para a IA */
    givenBackAt: timestamp("given_back_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("ai_conversations_tenant_phone").on(t.tenantId, t.phone)],
);

export const aiGuestMessages = pgTable("ai_guest_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").notNull(),
  direction: text("direction").$type<"in" | "out">().notNull(),
  body: text("body").notNull(),
  externalId: text("external_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiRuns = pgTable("ai_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id"),
  output: text("output").notNull(),
  tools: text("tools").array().notNull().default([]),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  costMicros: integer("cost_micros").notNull().default(0),
  latencyMs: integer("latency_ms").notNull().default(0),
  model: text("model").notNull(),
  promptVersion: text("prompt_version").notNull(),
  isTest: boolean("is_test").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiUsage = pgTable(
  "ai_usage",
  {
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    month: date("month", { mode: "string" }).notNull(),
    conversations: integer("conversations").notNull().default(0),
    warnedAt: timestamp("warned_at", { withTimezone: true }),
    cappedAt: timestamp("capped_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.month] })],
);
