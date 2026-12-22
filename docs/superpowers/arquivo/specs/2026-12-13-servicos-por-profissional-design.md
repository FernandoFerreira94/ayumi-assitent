# Empresa: Serviços por profissional (design)

Data: 13/12/2026. Aprovado pelo usuário com a prancha
`Projetos\bubbly-auditoria\empresa-servicos\prancha-servicos-profissional.html`
(cópia em `/mnt/project-files/gestao-empresa/servicos/`).

## Por quê
No Empresa cada profissional faz coisas diferentes (duas de sobrancelha, só uma faz cílios) e quem aluga
o espaço cuida dos próprios serviços. O novo agendamento (thread do Calendário) e os pacotes (thread de
Planos) precisam saber quais serviços cada profissional faz, com o preço e o tempo dela.

## Objetivos
- Serviço do estabelecimento com **Quem faz**: `Todas` (padrão) ou `Escolher` (pelo menos uma).
- **Preço e tempo por profissional opcionais**: vazio = do serviço. Lista mostra faixa ("R$ 40 a 55", "30 a 40 min").
- **Aluguel de espaço** (`professionals.bond = 'rent'`): serviços próprios (dono = ela). Ela cria, precifica,
  pausa e edita em **Meus serviços**. Dona e gerente veem (grupo "Da <nome> · aluguel", selo "ela gerencia"), não editam.
- **CLT/Parceria** (`employee`/`partner`): só consultam em Meus serviços os que fazem, com o preço delas.
- Leitura única para as outras threads: `servicesForProfessional(tx, professionalId)`.

## Não objetivos
- Mudar o agendar, o calendário, o link público ou pacotes (threads próprias consomem a leitura).
- Histórico de vínculo; ressincronizar Google; mexer no Financeiro.

## Anti-objetivos
- Salão Individual (1 profissional ativa) ver qualquer coisa nova.
- Serviço existente mudar de comportamento sem a dona mexer.
- Apagar dados (migration só adiciona).

## Regras
- Aluguel nunca entra no "Quem faz" do estabelecimento: calculado na leitura pelo `bond`, então trocar o vínculo
  para Aluguel tira ela sem mexer em dados. Horários marcados não mudam.
- Quem deixa de ser Aluguel mantém os serviços próprios (ela não edita mais). A dona tem "Passar para o
  estabelecimento" (vira serviço do estabelecimento com Quem faz = só ela).
- Profissional desativada sai do Quem faz (leitura filtra `active`).
- Gerente igual à dona sem a receita do mês. Na tela de Serviços a receita dos serviços de Aluguel aparece como "dela".
- Nome único por escopo: estabelecimento entre os do estabelecimento; próprio entre os dela.

## Abordagens consideradas
1. **Escolhida: catálogo único + `owner_professional_id` + tabela de ligação** (`service_professionals` com preço/tempo
   opcionais) e `services.assign_all`. Um catálogo, um conjunto de telas, Individual intocado.
2. Catálogo separado por profissional (cópia dos serviços para cada uma): duplica dados e quebra pacotes/relatórios.
3. Só lista de quem faz, sem preço por profissional: mais simples, mas o usuário quer preço diferente (decidido sim).

## Deixado ao executor
Nomes internos de componentes, textos de erro dentro do catálogo existente, layout fino seguindo a prancha.
