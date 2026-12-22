# Clientes por profissional (plano Empresa) · design

Aprovado pelo Fernando em 13/12/2026 (prancha `/mnt/project-files/empresa-clientes/prancha-clientes-profissional.html`, cópia no PC em `Projetos\bubbly\pranchas\`).

## Por quê
No Empresa a dona precisa saber, na tela Clientes, quem atende cada cliente (fixa com uma, com duas ou nenhuma), filtrar a carteira por profissional e conseguir trazer para o salão os clientes que a profissional já tem fora do Bubbly, sempre com a permissão dela, de forma segura e explicada no primeiro acesso.

## Contexto que manda no desenho
- A profissional é um login **dentro do mesmo estabelecimento**: tudo que ela cadastra, agenda ou importa já é do salão e a dona já vê. Conta com estabelecimento próprio não entra em equipe (`INVITE_HAS_SALON`).
- Quem atende já está em `appointments.professional_id`; mostrar e filtrar não precisam de banco novo.

## Objetivos
1. Linha "quem atende" em cada cliente (lista celular e desktop), a que mais atende primeiro.
2. Bloco "Quem atende" na ficha (contagem de atendimentos concluídos por profissional).
3. Filtro por profissional na lista (avatares), só para dona e gerente, combinável com Todos/Sumidos/Fiéis/Novos e busca não (busca ignora filtros, como hoje).
4. Permissão da profissional para trazer **contatos de fora** (celular, Google dela, arquivo), escolhidos um a um; passo no primeiro acesso; controle em Meu perfil; dona vê o estado e pode pedir (no máximo 1 vez por semana), profissional recebe push + aviso no sino e decide.

## Não-objetivos
- Carteira privada da profissional (opção B, descartada): o que ela cadastra no salão continua do salão.
- Ler a agenda do celular inteira, ou qualquer importação sem escolha.
- Apagar clientes quando ela desliga o compartilhamento.
- Mudar o recorte atual da profissional (`clients/scope.ts`).

## Anti-objetivos (falha mesmo funcionando)
- Contato pessoal entrar no salão sem a profissional marcar (nada pré-marcado).
- Gerente usar o Google da dona para importar (token errado).
- Lista mais pesada/poluída: só uma linha discreta; filtro some com menos de 2 profissionais ativas.
- Salão de uma pessoa (Individual) ver qualquer coisa nova.

## Abordagens
- **A (escolhida):** permissão protege só os contatos de fora; registro do consentimento numa tabela por profissional + origem gravada no cliente. Simples, não muda quem vê o quê; salão segue controlador dos dados (LGPD).
- B: carteira privada até liberar. Descartada: mexe em agenda, financeiro, mensagens e saída da profissional.
- C: só importar sem registro de consentimento. Descartada: não atende "100% seguro" nem dá à dona o estado do pedido.

## Regras decididas
- **Quem atende** de uma cliente = profissionais com atendimento não cancelado (concluído ou futuro) com ela, mais a que a cadastrou (`created_by_professional_id`) se ainda não estiver na lista. Ordem: mais concluídos primeiro; empate = atendimento mais recente primeiro; a cadastradora sem atendimento vai por último.
- Texto: 0 = "Sem profissional ainda"; 1 = "Com Ana"; 2 = "Ana e Bia"; 3+ = "Ana, Bia +1". Nome = primeiro nome de `display_name`.
- Ficha: barra por profissional com "N atend." (concluídos); com 0 concluídos mostra "agendado" (ou "cadastrou" se só cadastrou).
- Filtro `?p=<professionalId>|sem`: cliente entra se a profissional está em "quem atende"; "sem" = lista vazia. Só aparece com recorte nulo (dona/gerente) e 2+ profissionais ativas.
- A profissional não vê a linha nem o bloco (ela só enxerga o que é dela).
- Gerente vê linha, filtro e bloco (contagens, sem dinheiro: regra atual).
- **Compartilhamento**: estados por profissional `none | requested | shared | declined | stopped`. Dona pede (1x por 7 dias, `TOO_SOON`); push + aviso no sino da profissional enquanto `requested`. Profissional: "Escolher contatos" → importa → `shared`; "Recusar"/"Agora não" → `declined`; Meu perfil desliga → `stopped` (clientes trazidos ficam). Toda importação feita pela profissional grava origem no cliente (`brought_from` = device|google|file) e soma no contador do compartilhamento.
- Importação na tela da profissional: nada pré-marcado; "Já é do salão" apagado (já existe `markExisting`).
- Google para a profissional: só com o Google **dela** ligado (token de `calendarProfessionalId` da própria); gerente continua sem.
- Primeiro acesso: passo "Quer trazer seus clientes?" só para login `professional`; "Agora não" não trava.

## Restrições
- Base `claude/empresa`; nada vai para a main antes de validar local. Migration só com liberação do usuário (`New-Item .claude\liberar-migrations` na pasta do worktree). Testes só em banco `_test`, nunca `.env.local`.
- UX Bubbly: diálogo/sheet, sem página nova; fonte ≥16px em campos; toast Sonner; loading/erro/sucesso visíveis; leveza.

## Deixado para quem executa
Detalhes de layout seguindo a prancha e os componentes existentes (`Dot`, chips de `ClientFilters`, `ImportSheet`, `EntryFlow`, `ProfessionalSheet`).
