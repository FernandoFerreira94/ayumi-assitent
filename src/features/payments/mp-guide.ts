/**
 * Passo a passo para o estabelecimento receber o sinal pelo Mercado Pago (folha em Pagamentos > Configurar).
 * Texto conferido nas páginas do Mercado Pago em 03/12/2026; os nomes dos menus de lá podem mudar.
 * O estado de cada passo vem do servidor: conta conectada (1 e 3) e algum sinal já pago pelo Mercado Pago (4).
 * A chave Pix (2) o Mercado Pago não informa, então fica "Confira no app".
 */

export type MpGuideStepId = "conta" | "pix" | "conectar" | "testar";
export type MpGuideStatus = "done" | "check" | "todo";

export type MpGuideFacts = {
  /** Há conta do Mercado Pago ligada (ativa ou com acesso caído) */
  hasAccount: boolean;
  /** Conta ligada e ativa */
  active: boolean;
  /** Já existe sinal pago pelo Mercado Pago */
  testedPaid: boolean;
};

export type MpGuideStep = {
  id: MpGuideStepId;
  title: string;
  hint: string;
  /** Caminho no app do Mercado Pago, em "trilha" */
  path?: string[];
  items: string[];
  tips: { tone: "good" | "warn"; text: string }[];
};

export const MP_SITE = "https://www.mercadopago.com.br";
export const MP_FEES_URL = "https://www.mercadopago.com.br/ferramentas-para-vender/check-out";

export const MP_GUIDE_STEPS: MpGuideStep[] = [
  {
    id: "conta",
    title: "Criar sua conta",
    hint: "Grátis, pelo app do Mercado Pago",
    items: [
      "Baixe o app **Mercado Pago** (Android ou iPhone).",
      "Toque em **Criar uma conta**. Pode ser no seu CPF ou como Conta Negócio (CNPJ).",
      "Confirme seu e-mail e seu celular.",
      "Valide sua identidade: foto do **RG ou CNH** e uma **selfie** em lugar claro.",
    ],
    tips: [{ tone: "warn", text: "Precisa ter 18 anos ou mais. Já tem conta? Pule este passo." }],
  },
  {
    id: "pix",
    title: "Cadastrar uma chave Pix",
    hint: "Sem ela o Pix do cliente não é gerado",
    path: ["Área Pix", "Gerenciar chaves Pix", "Cadastrar chave"],
    items: [
      "Escolha o tipo: CPF, celular, e-mail ou **chave aleatória**.",
      "Confirme com o código que chega por SMS ou e-mail.",
    ],
    tips: [
      { tone: "good", text: "A chave aleatória não mostra seu CPF nem seu telefone ao cliente." },
      {
        tone: "warn",
        text: "Se a chave já está em outro banco, o app oferece trazer para o Mercado Pago (portabilidade). Ou use outro tipo de chave.",
      },
    ],
  },
  {
    id: "conectar",
    title: "Conectar ao Bubbly",
    hint: "Um toque, sem copiar código",
    items: [
      "Toque em **Conectar Mercado Pago**.",
      "Entre na sua conta e toque em **Autorizar**.",
      "Você volta para cá e o sinal passa a ir por link.",
    ],
    tips: [],
  },
  {
    id: "testar",
    title: "Testar com um sinal pequeno",
    hint: "Para ver chegar na sua conta",
    items: [
      "Em Como receber o sinal, deixe **Mercado Pago** marcado.",
      "Agende um horário para você mesmo, com sinal de **R$ 1**.",
      "Abra o link que chega no WhatsApp e pague por Pix.",
      "O horário confirma sozinho e o valor aparece aqui e no app do Mercado Pago.",
    ],
    tips: [{ tone: "warn", text: "Depois, devolva o valor pelo app do Mercado Pago e cancele o horário." }],
  },
];

export const MP_GUIDE_FAQ: { q: string; a: string }[] = [
  {
    q: "O Pix não aparece para o cliente",
    a: "Quase sempre é a conta sem chave Pix ou sem a identidade validada. Faça o passo 2 e tente de novo.",
  },
  {
    q: "O pagamento ficou “em análise”",
    a: "Acontece com cartão novo ou de débito: o Mercado Pago confere antes de aprovar. Quando aprovar, o horário confirma sozinho. Se recusar, o cliente pode pagar por Pix no mesmo link.",
  },
  {
    q: "Quanto o Mercado Pago cobra?",
    a: "A taxa é do Mercado Pago, não do Bubbly. No site deles, em dezembro de 2026: **Pix 0,99%** e **cartão de crédito 4,98%**, recebendo na hora. Os valores podem mudar: confira no site do Mercado Pago.",
  },
  {
    q: "Quando o dinheiro cai na conta?",
    a: "Pix cai na hora. Cartão segue o prazo escolhido na sua conta do Mercado Pago.",
  },
  {
    q: "O Bubbly vê minha senha ou meu saldo?",
    a: "Não. Você autoriza no site do Mercado Pago, e o Bubbly só cria as cobranças do sinal e confere se foram pagas.",
  },
  {
    q: "Como desconectar?",
    a: "Aqui em Pagamentos, aba Configurar, botão Desconectar. O sinal volta para o Pix próprio e os links já enviados deixam de funcionar.",
  },
];

export function mpGuideStatus(id: MpGuideStepId, f: MpGuideFacts): MpGuideStatus {
  switch (id) {
    case "conta":
      return f.hasAccount ? "done" : "todo";
    case "pix":
      return f.testedPaid ? "done" : f.hasAccount ? "check" : "todo";
    case "conectar":
      return f.active ? "done" : "todo";
    case "testar":
      return f.testedPaid ? "done" : "todo";
  }
}

/** Quantos passos feitos e qual abrir primeiro (o primeiro que não está feito; tudo feito = nenhum). */
export function mpGuideProgress(f: MpGuideFacts): { done: number; total: number; firstOpen: MpGuideStepId | null } {
  const statuses = MP_GUIDE_STEPS.map((s) => ({ id: s.id, st: mpGuideStatus(s.id, f) }));
  const done = statuses.filter((s) => s.st === "done").length;
  const first = statuses.find((s) => s.st !== "done");
  return { done, total: statuses.length, firstOpen: first?.id ?? null };
}
