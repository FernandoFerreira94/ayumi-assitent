/**
 * O que ainda não tem ficha no guia, com o motivo. Chave = rota do app ("/vagas") ou id do catálogo da busca.
 * O teste `suporte-ia-guia-cobertura` falha se uma tela ou item da busca não estiver numa ficha nem aqui.
 */
export const SEM_FICHA: Readonly<Record<string, string>> = {
  "/ajustes/agenda-automatica": "a IA ainda não responde e a conta só é liberada pela Bubbly; o passo a passo entra quando for à venda",
  "/meu-caixa": "tela só da recepção no plano Empresa; a dona não abre e o assistente não atende recepção",
  "/meus-servicos": "tela só da profissional (a dona não abre); a lista é pessoal e não tem passo que o assistente precise guiar",
};
