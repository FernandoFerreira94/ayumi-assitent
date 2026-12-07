/** Catálogo único de erros: código → texto em português para a usuária. */
export const ERROR_MESSAGES = {
  SLOT_TAKEN: "Esse horário acabou de ser ocupado. Escolha outro.",
  HAS_APPOINTMENTS: "Há agendamentos nesse período. Cancele ou reagende antes de bloquear.",
  PHONE_EXISTS: "Este número já é de outro cliente.",
  GOOGLE_EXPIRED: "O acesso ao Google expirou. Reconecte para sincronizar.",
  WHATSAPP_UNAVAILABLE: "Não conseguimos falar com o WhatsApp agora. Tente de novo em instantes.",
  WHATSAPP_INVALID_NUMBER: "O WhatsApp não aceitou este número. Confira o telefone do cliente.",
  NO_PHONE: "Este cliente não tem WhatsApp cadastrado. Adicione o telefone na ficha dele.",
  WHATSAPP_OFFLINE: "O WhatsApp está desconectado. Reconecte para enviar mensagens.",
  NAME_TAKEN: "Já existe um com esse nome aqui. Escolha outro.",
  EXPENSE_CATEGORY_LIMIT: "Você já criou 20 categorias. Exclua uma que não usa antes de criar outra.",
  CATEGORY_NOT_EMPTY: "Mova ou exclua os serviços antes de excluir a categoria.",
  IMAGE_TOO_LARGE: "A imagem é grande demais. Tente uma foto menor.",
  FILE_TOO_LARGE: "O arquivo passou de 2 MB. Contatos com foto pesam mais.",
  NOT_ALLOWED: "Esta conta não tem acesso.",
  FORBIDDEN: "Você não tem permissão para fazer isso. Peça ao responsável ou ao gerente do estabelecimento.",
  INVITE_INVALID: "Esse convite não é válido. Peça um novo link ao responsável ou ao gerente do estabelecimento.",
  INVITE_EXPIRED: "Esse convite expirou. Peça um novo link ao responsável ou ao gerente do estabelecimento.",
  INVITE_USED: "Esse convite já foi usado. Peça um novo link ao responsável ou ao gerente do estabelecimento.",
  INVITE_EMAIL: "Esse convite é para outro e-mail. Entre com a conta do e-mail convidado.",
  INVITE_HAS_SALON: "Esta conta já faz parte de um estabelecimento. Para entrar nesta equipe, use outra conta.",
  HAS_FUTURE_APPOINTMENTS: "Esse profissional tem atendimentos futuros. Passe para outro profissional ou cancele antes de desativar.",
  LAST_PROFESSIONAL: "O estabelecimento precisa de pelo menos um profissional ativo.",
  PROFESSIONAL_HAS_LOGIN: "Esse profissional já tem acesso ao app.",
  VALIDATION: "Confira os campos destacados.",
  NO_SHOW_TOO_EARLY: "Só dá para marcar falta depois do horário do atendimento.",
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
  NEEDS_MERCADO_PAGO: "Para o dinheiro cair na conta de quem atende, é preciso conectar o Mercado Pago (em breve).",
  ALREADY_CLOSED: "Esse período já foi fechado. Atualize a tela para ver o fechamento.",
  NOT_YET: "Esse período ainda não terminou. Feche depois do último dia ou escolha fechar antes.",
  NETWORK: "Sem conexão. Verifique a internet e tente de novo.",
  UNKNOWN: "Algo deu errado do nosso lado. Tente de novo em instantes.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; code: ErrorCode; field?: string };

export const ok = <T = void>(data?: T): ActionResult<T> => ({ ok: true, data: data as T });
export const fail = (code: ErrorCode, field?: string): ActionResult<never> => ({ ok: false, code, field });

export const messageFor = (code: ErrorCode | undefined): string =>
  ERROR_MESSAGES[code ?? "UNKNOWN"] ?? ERROR_MESSAGES.UNKNOWN;
