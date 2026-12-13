import { sql } from "drizzle-orm";
import {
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
  uuid,
  boolean,
  date,
  doublePrecision,
  numeric,
} from "drizzle-orm/pg-core";

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  whatsappInstance: text("whatsapp_instance").unique(),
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
  /** Parabéns automático às 9h (0111; o envio é do job da Task 5) */
  birthdayAutoSend: boolean("birthday_auto_send").notNull().default(false),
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
  /** Adicional Agenda automática (0079), ligado à mão no /admin até a cobrança */
  addonAgendaAutomatica: boolean("addon_agenda_automatica").notNull().default(false),
  /** Como o sinal é cobrado (0084): "pix_key" = chave Pix + comprovante (hoje); "mercadopago" = página de pagamento */
  depositMode: text("deposit_mode").$type<"pix_key" | "mercadopago">().notNull().default("pix_key"),
  /** Página de pagamento aceita cartão (taxa maior que Pix) */
  acceptCard: boolean("accept_card").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Recursos que a dona liga e desliga em Ajustes > Recursos (0079). Sem linha = padrões (`salon/features.ts`). */
export const tenantFeatures = pgTable("tenant_features", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  commissionEnabled: boolean("commission_enabled").notNull().default(false),
  professionalSeesAllClients: boolean("professional_sees_all_clients").notNull().default(false),
  /** Calendário do salão (0081): o Google e o link do iPhone da dona recebem os atendimentos de todas */
  ownerCalendarAll: boolean("owner_calendar_all").notNull().default(true),
  /** Passo a passo da equipe (0082): respondeu "com equipe" no primeiro acesso, abriu Recursos, dispensou */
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
    /** Onde cai o dinheiro: conta do salão (padrão) ou da profissional (precisa do Mercado Pago dela) */
    payoutTo: text("payout_to").$type<"salon" | "professional">().notNull().default("salon"),
    /** Última vez que a dona salvou o vínculo (passo a passo do salão Empresa) */
    termsSavedAt: timestamp("terms_saved_at", { withTimezone: true }),
    /** 0136: pode criar os próprios pacotes e promoções (null = segue o vínculo) */
    canOwnOffers: boolean("can_own_offers"),
    /** Como a dona paga a profissional (0100) e o detalhe (chave Pix etc.), até 200 caracteres */
    payoutMethod: text("payout_method").$type<"pix" | "cash" | "transfer" | "other">(),
    payoutDetails: text("payout_details"),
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
    /** Profissional que cadastrou (0079): entra no recorte "clientes da profissional". Dona e gerente: null */
    createdByProfessionalId: uuid("created_by_professional_id").references(() => professionals.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.tenantId, t.phoneE164)],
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
});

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
    /** Pacote da cliente usado neste atendimento (migration 0051) */
    clientPackageId: uuid("client_package_id"),
    /** Promoção de desconto usada neste atendimento (migration 0054) */
    promotionId: uuid("promotion_id"),
    /** Presente de aniversário aplicado neste atendimento (migration 0111) */
    birthdayGiftId: uuid("birthday_gift_id"),
    /** Sinal pedido à cliente ao agendar, em centavos (migration 0055); só vira caixa ao marcar recebido */
    depositRequestedCents: integer("deposit_requested_cents"),
    /** Concluído sozinho pelo sistema depois do fim (migration 0064); a dona trocar o status zera */
    autoDoneAt: timestamp("auto_done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("appointments_tenant_start").on(t.tenantId, t.startsAt),
    index("appointments_professional_start").on(t.professionalId, t.startsAt),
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
  /** "app" = bloqueio criado aqui; "google"/"icloud" = evento importado (somente leitura) */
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
    kind: text("kind").notNull().$type<"day_off" | "morning" | "day_end" | "week" | "holiday" | "good_morning">(),
    day: date("day", { mode: "string" }).notNull(),
    variant: smallint("variant").notNull().default(0),
    title: text("title").notNull(),
    body: text("body").notNull(),
    detail: text("detail"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.tenantId, t.kind, t.day)],
);

/**
 * Chaves pessoais da API (Siri e Atalhos do iPhone). Só o hash fica aqui; `last4` identifica na tela.
 * Fase 1: escopo `read` (consulta a agenda). Desligada = `revoked_at` preenchido.
 */
export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  userId: text("user_id"),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  scope: text("scope").notNull().default("read").$type<"read">(),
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
    clientPackageId: uuid("client_package_id"),
    createdBy: text("created_by"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("client_ledger_client").on(t.tenantId, t.clientId, t.occurredAt)],
);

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
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stock_moves_product").on(t.tenantId, t.productId, t.occurredAt),
    index("stock_moves_expense").on(t.tenantId, t.expenseId).where(sql`${t.expenseId} is not null`),
    index("stock_moves_created_by").on(t.createdBy).where(sql`${t.createdBy} is not null`),
  ],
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
  /** 0136: só com estas profissionais (null = salão todo) e quem criou (null = a dona) */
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
  /** 0136: só com estas profissionais (null = salão todo) e quem criou (null = a dona) */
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
    appointmentId: uuid("appointment_id").references(() => appointments.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("birthday_gifts_client_year").on(t.tenantId, t.clientId, t.year)],
);

/** Pacote vendido para uma cliente (0051): cópia do modelo; as sessões estão no extrato. */
export const clientPackages = pgTable("client_packages", {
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
  /** 0136: cópia do escopo do modelo na venda */
  professionalIds: uuid("professional_ids").array(),
  createdBy: text("created_by"),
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
    role: text("role").notNull().$type<"admin" | "professional">(),
    professionalId: uuid("professional_id").references(() => professionals.id, { onDelete: "cascade" }),
    /** Preenchido: só a conta com este e-mail aceita. */
    email: text("email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdBy: text("created_by"),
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

export type ChargeKind = "deposit" | "balance";
export type ChargeStatus = "open" | "paid" | "expired" | "mismatch" | "refunded" | "cancelled";

/** Cobrança de sinal pelo Mercado Pago (0085). O link da cliente guarda só o hash do token. */
export const paymentsOnline = pgTable("payments_online", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  appointmentId: uuid("appointment_id").notNull(),
  clientId: uuid("client_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  /** 'deposit' = sinal; 'balance' = restante enviado pelo botão "Enviar link do restante" (0091) */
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
});

/** Avisos do Mercado Pago já tratados (0085); só o dono do banco usa. */
export const paymentEvents = pgTable("payment_events", {
  id: text("id").primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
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

/** Fechamento de um período da equipe (0100). Um por salão e início de período. */
export const payrollClosings = pgTable(
  "payroll_closings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
    /** Id do login que fechou */
    closedBy: text("closed_by").notNull(),
    status: text("status").$type<"open" | "settled">().notNull().default("open"),
  },
  (t) => [unique("payroll_closings_tenant_start").on(t.tenantId, t.periodStart)],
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
