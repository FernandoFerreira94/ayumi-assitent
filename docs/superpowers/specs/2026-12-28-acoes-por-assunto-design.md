# Ações por assunto

**Pedido (28/12):** organizar as ações, porque algumas pertencem a uma página e estão em outra.
**Por quê:** a pessoa procura a ação onde usa. Hoje a mesma configuração muda em duas telas e a tela não avisa.
**Regra:** cada ação se muda em um lugar só, na página do assunto dela. As outras telas mostram e levam até lá.
Mapa completo e prancha: `/mnt/project-files/mapa-de-acoes/`.

## Abordagens
- **A, por assunto (escolhida pelo Fernando em 28/12):** menos páginas e nada repetido; muda lugares já conhecidos.
- **B, tudo em Ajustes:** fácil de explicar, mas a lista cresce e fica longe do uso.
- **C, só o repetido:** mais rápida, mas Recursos e Meu perfil continuam misturados.

A opção A troca quatro decisões antigas: Pix/Mercado Pago dentro do Agendamento online (25/12), endereço em Meu perfil (23/11), cartão do plano em Meu perfil (16/12) e Recursos como página (04/12).

## Etapas (um PR cada, sem migration)

### 1. Tirar o repetido e corrigir os erros
- **Agendamento online:** "Como você recebe" vira uma linha só de leitura (o meio em uso, ou o que falta) que abre `/pagamentos?aba=configurar&de=link`. Com `de=link`, o voltar de Pagamentos retorna ao Agendamento online, também depois de conectar o Mercado Pago. Ficam no link: cobrar nada ou o sinal, e "Cliente pode pagar tudo". O valor do sinal aparece, sem editar.
- **Pagamentos › Configurar:** saem "Validade dos pacotes" e o atalho "Pacotes e promoções". Chave Pix, Mercado Pago, cartão e sinal ficam só aqui.
- **Pacotes:** ganha "Validade dos pacotes" (mesma folha), só para o responsável. A profissional que vende os próprios pacotes não vê.
- **Erro 1:** o link "Pagar a equipe" do Financeiro abre `/pagamentos?aba=equipe`.
- **Erro 2:** Expediente edita a agenda ligada ao login; sem agenda ligada, a primeira da equipe, como hoje. Com duas pessoas ou mais, o título diz de quem é o horário e há o atalho "Horários da equipe". Tela, resumo em Ajustes e gravação usam a mesma pessoa.
- **Erro 3:** "Localização" no menu abre sempre a localização do aparelho e o ✓ depende só dela.

### 2. Regras da equipe
- **Equipe** ganha a linha "Regras da equipe", com o resumo ("Comissão ligada · fecha todo mês"). Abre uma folha com comissão automática, fechamento da equipe (com a comissão ligada) e "Profissional vê todos os clientes".
- Só o responsável vê, e só no plano Empresa ou com duas pessoas ativas. Os valores já gravados não mudam.
- **Recursos** sai do menu. `/recursos` e `/ajustes/recursos` levam a `/equipe?regras=1`, que abre a folha; sem as regras à vista, abre só a Equipe.
- O calendário do estabelecimento fica só em Calendários. Atalhos, plano e "em breve" somem.
- O passo "Recursos" de "Monte sua equipe" vira "Regras da equipe" e é marcado ao abrir a folha. Tour, guia do suporte e textos "Ligue a comissão em Recursos" acompanham.

### 3. Pessoa separada do estabelecimento
- Linha nova **Estabelecimento** na aba Conta de Ajustes, só para o responsável. Abre `/ajustes/estabelecimento`: nome, telefone comercial, segmentos e endereço.
- **Meu perfil** fica com nome, e-mail, senha, mascote, baixar os dados e excluir a conta. Sai o cartão do plano.
- O salvar se divide em dois: um não apaga os campos do outro.
- `/perfil#endereco` e `/ajustes/endereco` levam ao endereço novo.
- **Ajuda e suporte** entra no menu do celular, grupo Conta.

### 4. Receber em um lugar só
- **Pagamentos** ganha a aba "A receber", entre Movimentos e Configurar: quem falta pagar no mês, com a folha de pagamento que já existe. No computador, Movimentos e A receber dividem a coluna da esquerda e Configurar segue à direita.
- No topo, "A receber" substitui "Aguardando". Os pedidos de link em aberto continuam no filtro de Movimentos.
- **Financeiro** mantém "Entrou no caixa", "A receber" e "Adiantado e sinais" só como números. "A receber" abre a aba nova no mesmo mês. A lista de adiantados sai: esses pagamentos já aparecem em Movimentos, no mês em que o dinheiro entrou.

## Não muda
Banco, permissões, valores gravados, regras de cobrança e o link que o cliente vê. Dinheiro da equipe em Gestão, Financeiro e Pagamentos continua: só Pagamentos tem ação.

## Ordem com o que está em andamento
- Etapas 2 e 3 partem do PR 593 (Ajustes em abas) já na main.
- Etapa 4 espera a venda de produtos com QR e a pizza do Financeiro, que mexem nas mesmas telas.

## Como conferir
Cada etapa: testes das telas tocadas, endereços antigos, papéis (responsável, gerente, profissional, recepção), plano Individual e Empresa, celular e computador. Atualizar as fichas em `docs/modulos/`.

## Fica com quem executa
Nomes de componentes, divisão em arquivos e textos pequenos, seguindo `docs/regras-ui.md`.
