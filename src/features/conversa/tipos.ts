import type { MascotMood } from "@/components/brand/Mascot";
import type { Objeto } from "@/components/brand/Receitas";

/** Tudo o que a conversa entende. Lista fechada: o que não está aqui vira "fora". */
export const INTENCOES = [
  "agenda_dia",
  "proximo",
  "horarios_livres",
  "agendar",
  "remarcar",
  "cancelar",
  "ganhos",
  "despesa",
  "cliente",
  "novo_cliente",
  "pendencias",
  "sumidos",
  "aniversariantes",
  "abrir_tela",
  "desfazer",
  "ajuda",
  "saudacao",
  "agradecimento",
  "nao",
  "papo",
  "fora",
] as const;
export type Intencao = (typeof INTENCOES)[number];
export type Periodo = "dia" | "semana" | "mes";

export type Campos = {
  cliente?: string;
  /** Ids dos serviços do salão. */
  servicos?: string[];
  /** YYYY-MM-DD */
  dia?: string;
  /** HH:MM */
  hora?: string;
  turno?: "manha" | "tarde" | "noite";
  /** Centavos. */
  valor?: number;
  descricao?: string;
  periodo?: Periodo;
  /** Endereço da tela. */
  tela?: string;
  telefone?: string;
};
export type Falta = "cliente" | "servico" | "dia" | "hora" | "valor" | "descricao";

export type Leitura = {
  intencao: Intencao;
  campos: Campos;
  certeza: "alta" | "baixa";
  fonte: "codigo" | "ia";
  /** Comentário curto da IA, já conferido. */
  reacao?: string;
};

/** O que a conversa lembra de uma fala para a outra. Vai e volta com o aparelho; o servidor confere tudo de novo. */
export type Memoria = { intencao?: Intencao; campos: Campos; clienteId?: string; falta?: Falta; ultimaFala?: string };

export type Cartao =
  | { k: "agenda"; dia: string; itens: ItemAgenda[]; mais: number }
  /** `manda` é o que vai para a conversa quando a pessoa toca no horário. */
  | { k: "livres"; dia: string; itens: { hora: string; manda: string }[] }
  | { k: "valor"; rotulo: string; centavos: number; linhas: { rotulo: string; centavos: number }[]; href?: string }
  | { k: "clientes"; itens: { id: string; nome: string; detalhe: string }[]; ao: "abrir" | "escolher" }
  | {
      k: "agendar";
      clienteId: string;
      cliente: string;
      servicos: { id: string; nome: string }[];
      dia: string;
      hora: string;
      centavos: number;
      minutos: number;
      /** Tem WhatsApp e aceita mensagem: ao confirmar, recebe a mensagem do agendamento. */
      avisa: boolean;
      profissionalId?: string;
      profissional?: string;
    }
  | { k: "despesa"; centavos: number; descricao: string; dia: string; categoria: { id: string; nome: string } }
  | { k: "novo_cliente"; nome: string; telefone: string }
  | { k: "horario"; id: string; cliente: string; quando: string; servico: string; href: string; acao: "remarcar" | "cancelar" }
  | { k: "pendencias"; itens: { titulo: string; n: number; href: string }[] }
  | { k: "desfazer"; titulo: string; quando: string }
  | { k: "abrir"; titulo: string; href: string };
export type ItemAgenda = { id: string; hora: string; cliente: string; servico: string; href: string; aviso?: string };

export type Cara = { mood: MascotMood; objeto?: Objeto; fala?: string };
export type Resposta = { falas: string[]; cartao?: Cartao; cara: Cara; sugestoes: string[]; memoria: Memoria };
