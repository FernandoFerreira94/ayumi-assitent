/** Catálogo único de erros: código → texto em português para a usuária. */
export const ERROR_MESSAGES = {
  SLOT_TAKEN: "Esse horário acabou de ser ocupado. Escolha outro.",
  SLOT_RESERVED: "Esse horário está reservado para outro cliente, aguardando pagamento.",
  RESERVATION_PAID: "O cliente acabou de pagar. O horário continua com ele.",
  HAS_APPOINTMENTS: "Há agendamentos nesse período. Cancele ou reagende antes de bloquear.",
  PHONE_EXISTS: "Este número já é de outro cliente.",
  GOOGLE_EXPIRED: "O acesso ao Google expirou. Reconecte para sincronizar.",
  WHATSAPP_UNAVAILABLE: "Não conseguimos falar com o WhatsApp agora. Tente de novo em instantes.",
  WHATSAPP_INVALID_NUMBER: "O WhatsApp não aceitou este número. Confira o telefone do cliente.",
  NO_PHONE: "Este cliente não tem WhatsApp cadastrado. Adicione o telefone na ficha dele.",
  WHATSAPP_OFFLINE: "O WhatsApp está desconectado. Reconecte para enviar mensagens.",
  WINDOW_CLOSED: "Faz mais de 24h que este cliente não escreve. Envie pelo app do WhatsApp.",
  TEMPLATE_NOT_READY: "A Meta ainda não aprovou este aviso. Ele começa a sair quando for aprovado.",
  CLIENT_OPTED_OUT: "Este cliente pediu para não receber mensagens automáticas (respondeu SAIR).",
  APPOINTMENT_CLOSED: "Este horário já passou ou não está mais em aberto.",
  MESSAGE_JUST_SENT: "Essa mensagem acabou de sair agora. Abra de novo para ver.",
  NAME_TAKEN: "Já existe um com esse nome aqui. Escolha outro.",
  EXPENSE_CATEGORY_LIMIT: "Você já criou 20 categorias. Exclua uma que não usa antes de criar outra.",
  CATEGORY_NOT_EMPTY: "Mova ou exclua os serviços antes de excluir a categoria.",
  IMAGE_TOO_LARGE: "A imagem é grande demais. Tente uma foto menor.",
  FILE_TOO_LARGE: "O arquivo passou de 2 MB. Contatos com foto pesam mais.",
  NOT_ALLOWED: "Esta conta não tem acesso.",
  VALIDATION: "Confira os campos destacados.",
  NO_SHOW_TOO_EARLY: "Só dá para marcar falta depois do horário do atendimento.",
  DONE_TOO_EARLY: "Só dá para concluir depois que o atendimento começa.",
  PAY_LINK_OFF: "Este estabelecimento recebe o sinal pelo Pix próprio. Use Cobrar sinal em Mensagens.",
  PAY_LINK_CLOSED: "Esse horário não aceita mais link de pagamento (já passou, foi cancelado ou o sinal já está pago).",
  PACKAGE_LINK_CLOSED: "Esse horário está fora do expediente do salão.",
  PACKAGE_LINK_TOO_SOON: "Escolha um horário daqui a pelo menos 15 minutos.",
  PACKAGE_ALREADY_PAID: "Esse pacote já foi pago.",
  PACKAGE_LINK_NOT_SENT: "O link não saiu pelo WhatsApp. Confira a conexão do WhatsApp e toque em Reenviar link.",
  PACKAGE_NOT_PENDING: "Esse pacote não está mais aguardando pagamento.",
  PAY_NO_WAY:
    "Não deu para gerar a cobrança e não há chave Pix para mandar no lugar. Cadastre a chave Pix em Pagamentos e tente de novo.",
  NOT_FOUND: "Não encontramos esse item. Ele pode ter sido apagado.",
  CITY_NOT_FOUND: "Não encontramos essa cidade. Confira o nome e a UF.",
  CEP_NOT_FOUND: "Não achamos esse CEP. Confira os números ou preencha o endereço à mão.",
  CEP_FAILED: "A busca de CEP não respondeu agora. Preencha o endereço à mão ou tente de novo.",
  PUSH_NOT_CONFIGURED: "Os avisos no celular ainda não estão configurados no servidor.",
  PUSH_NO_DEVICE: "Nenhum aparelho com aviso ligado. Ligue a Notificação em Ajustes > Notificações primeiro.",
  PUSH_FAILED: "O aviso não chegou ao aparelho. Desative e ative os avisos de novo e tente outra vez.",
  ICLOUD_LINK_INVALID:
    "Esse não é um link de Calendário Público do iCloud. Copie de novo pelo botão Compartilhar Link.",
  ICLOUD_NOT_FOUND: "O iCloud não achou esse calendário. Confira se o Calendário Público continua ligado no iPhone.",
  ICLOUD_FAILED: "Não conseguimos ler o calendário do iPhone agora. Tente de novo em instantes.",
  ICLOUD_TOO_BIG: "Esse calendário tem eventos demais. Use um calendário só para a agenda do estabelecimento.",
  ICLOUD_LIMIT: "Você já ligou 10 calendários do iPhone. Tire um antes de ligar outro.",
  API_TOKEN_LIMIT: "Você já tem 3 chaves ligadas. Desligue uma antes de criar outra.",
  CLIPBOARD: "Não deu para copiar. Segure o texto e escolha Copiar.",
  SUPPORT_RATE_LIMITED: "Você mandou muitas mensagens seguidas. Espere um pouco que a gente já responde.",
  RATE_LIMITED: "Você enviou muitas mensagens hoje. Tente de novo amanhã.",
  ADMIN_STEP_UP_INVALID: "Código inválido. Confira o app autenticador e tente de novo.",
  ADMIN_STEP_UP_LOCKED: "Muitas tentativas. Espere 15 minutos para tentar de novo.",
  ADMIN_PASSWORD_REQUIRED: "Digite a senha da sua conta para continuar.",
  RESET_LINK_INVALID: "Este link de nova senha expirou ou já foi usado. Peça um novo na tela de entrar.",
  ADMIN_STEP_UP_BUSY: "Outra tentativa ainda está em andamento. Tente de novo em instantes.",
  PROMO_NOT_STARTED: "Essa promoção ainda não começou.",
  PROMO_ENDED: "Essa promoção já terminou.",
  PROMO_PAUSED: "Essa promoção está pausada. Retome em Ajustes > Pagamentos.",
  PROMO_SOLD_OUT: "Essa promoção esgotou: já chegou no limite de clientes.",
  PROMO_ALREADY_BOUGHT: "Esse cliente já comprou essa promoção (é 1 por cliente).",
  PACKAGE_LOCKED: "Agendado pelo pacote: o cliente e o serviço ficam como estão.",
  CLIENT_LOCKED_DONE: "Atendimento concluído: o cliente fica como está.",
  BILLING_UNAVAILABLE: "A assinatura não está disponível agora. Tente de novo em instantes.",
  BILLING_COURTESY: "Sua conta está em cortesia: não há nada para assinar.",
  BILLING_ALREADY_ACTIVE: "Você já tem uma assinatura ativa. Veja os detalhes em Ajustes > Plano.",
  BILLING_PLAN_UNAVAILABLE: "Esse plano ainda não está disponível para assinar.",
  BILLING_OFFER_USED: "Você já usou essa oferta.",
  BILLING_SEATS_EXCEED: "Sua equipe tem mais gente do que essa faixa comporta. Escolha uma faixa maior.",
  ACCOUNT_READ_ONLY: "Sua conta está só para consulta. Reative o plano para voltar a agendar.",
  NOT_BIRTHDAY: "Este cliente não faz aniversário hoje, então não dá para dar o presente agora.",
  EXPIRED: "Este link venceu. Peça um novo ao estabelecimento.",
  LINK_RATE_LIMITED: "Muitas tentativas seguidas. Espere um pouco e tente de novo.",
  WAITLIST_DUPLICATE: "Este cliente já está na lista de espera para esse serviço.",
  WHATSAPP_REQUIRED: "Conecte o WhatsApp para ligar: o código vai por ele.",
  WHATSAPP_OFF: "Agendamento online indisponível no momento. Chame o estabelecimento no WhatsApp.",
  CODE_RATE_LIMITED: "Muitos códigos pedidos. Espere um pouco e tente de novo.",
  CODE_INVALID: "Código incorreto ou vencido. Peça um novo código.",
  TICKET_INVALID: "A confirmação do telefone venceu. Peça um novo código.",
  NEEDS_WHATSAPP: "Esse serviço pede sinal. Chame o estabelecimento no WhatsApp para agendar.",
  PUBLIC_LIMIT: "Você já tem horários marcados pelo link. Fale com o estabelecimento para marcar mais.",
  SLUG_TAKEN: "Esse endereço já está em uso.",
  SLUG_RESERVED: "Esse nome não pode ser usado como endereço.",
  NETWORK:"Sem conexão. Verifique a internet e tente de novo.",
  UNKNOWN: "Algo deu errado do nosso lado. Tente de novo em instantes.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export type ActionResult<T = void> =
  | { ok: true; data: T }
  /** `reservedId`: com SLOT_RESERVED, a reserva que a dona pode cancelar para usar o horário. */
  | { ok: false; code: ErrorCode; field?: string; reservedId?: string };

export const ok = <T = void>(data?: T): ActionResult<T> => ({ ok: true, data: data as T });
export const fail = (code: ErrorCode, field?: string): ActionResult<never> => ({ ok: false, code, field });

/** Horário preso só por uma reserva: a tela pergunta se mantém ou cancela e repete com `replace`. */
export const failReserved = (reservedId: string, field = "time"): ActionResult<never> => ({
  ok: false,
  code: "SLOT_RESERVED",
  field,
  reservedId,
});

export const messageFor = (code: ErrorCode | undefined): string =>
  ERROR_MESSAGES[code ?? "UNKNOWN"] ?? ERROR_MESSAGES.UNKNOWN;
