import type { MascotMood } from "@/components/brand/Mascot";
import type { Objeto } from "@/components/brand/Receitas";
import type { Role } from "@/features/team/permissions";

/** A cara do mascote ao chegar, a pergunta escrita no campo e as sugestões que aparecem ao escrever. */
export type Tela = { mood: MascotMood; objeto?: Objeto; fala?: string; campo: string; dicas: string[] };

/** `$` no começo: sugestão sobre o dinheiro do salão, que só o responsável recebe. */
const DIA = ["Como está meu dia?", "Quem é o próximo?", "$Quanto entrou hoje?", "Tem horário livre amanhã?"];
const AGENDA = ["Tem horário livre hoje?", "E amanhã?", "Quem não confirmou?", "Marcar um horário"];

const TELAS: Record<string, Tela> = {
  "/conversa": { mood: "happy", campo: "Fale com a Bubbly", dicas: DIA },
  "/agenda": { mood: "happy", campo: "Como está meu dia?", dicas: DIA },
  "/calendario": { mood: "focused", objeto: "caderno", campo: "Tem horário livre?", dicas: AGENDA },
  "/clientes": {
    mood: "amor",
    campo: "Busque um cliente",
    dicas: ["Quem faz aniversário?", "Quem está sumido?", "Cadastrar um cliente"],
  },
  "/financeiro": {
    mood: "estrela",
    objeto: "moeda",
    campo: "$Quanto entrou?",
    dicas: ["$Quanto entrou este mês?", "$Quanto entrou hoje?", "$Lançar uma despesa"],
  },
  "/meu-caixa": { mood: "estrela", objeto: "moeda", campo: "Fale com a Bubbly", dicas: AGENDA },
  "/pendencias": { mood: "curioso", campo: "O que falta resolver?", dicas: ["O que está pendente?", "Quem não confirmou?"] },
  "/agendamentos": { mood: "focused", objeto: "caderno", campo: "Quem vem hoje?", dicas: AGENDA },
  "/vagas": { mood: "curioso", objeto: "lupa", campo: "Tem horário livre?", dicas: AGENDA },
  "/perfil": { mood: "amor", fala: "Oi!", campo: "Fale com a Bubbly", dicas: DIA },
};

const PADRAO: Tela = { mood: "neutral", campo: "Fale com a Bubbly", dicas: DIA };

/** A tela (ou a mais próxima acima dela) com o que o papel pode perguntar. */
export function telaDe(path: string, papel: Role): Tela {
  const t = TELAS[path] ?? TELAS[`/${path.split("/")[1]}`] ?? PADRAO;
  const pode = (s: string) => papel === "owner" || !s.startsWith("$");
  const limpa = (s: string) => s.replace(/^\$/, "");
  return { ...t, campo: pode(t.campo) ? limpa(t.campo) : PADRAO.campo, dicas: t.dicas.filter(pode).map(limpa) };
}
