# Meu perfil com cartão de visita

**Pedido (28/12):** Meu perfil ficou vazio depois que os dados do estabelecimento foram para Ajustes. Trazer esses dados de volta e dizer o que mais colocar.
**Por quê:** a página precisa mostrar quem é a pessoa e o estabelecimento, e servir para algo no dia a dia.
**Prancha:** `/mnt/project-files/meu-perfil/prancha-meu-perfil-final.html` (as três variações: `prancha-meu-perfil.html`).

## Abordagens
- **A, cartão de visita:** dados como o cliente vê, com Compartilhar; edita em Ajustes.
- **B, ficha:** mascote como foto e tudo em lista; é a mais longa.
- **C, duas abas:** edita no perfil; desfaz parte da mudança de 28/12.
- **Escolhida pelo Fernando:** topo da B (mascote com lápis, nome e o estabelecimento embaixo) com o cartão e as linhas de ícone colorido da A.

## Tela, de cima para baixo
1. **Topo:** mascote (104px) com lápis, que abre a folha "Mascote e cores". Nome da pessoa e, embaixo, nome do estabelecimento.
2. **Cartão de visita:** segmentos como título; telefone, endereço, Instagram e horário. **Compartilhar** manda o link de agendamento. **Editar** abre `/ajustes/estabelecimento`; o voltar retorna ao perfil.
3. **Linhas:** Seu nome (folha), E-mail e senha (folha), Baixar meus dados.
4. **Sair da conta** (com confirmação) e **Excluir minha conta**.

A folha do mascote passa a levar o nível de intimidade e "Mais formal", que hoje ficam no cartão. No computador e no tablet, topo em cima e duas colunas: cartão à esquerda, linhas à direita.

## Regras
- Os dados do estabelecimento se editam só em Ajustes › Estabelecimento.
- **Compartilhar** aparece só com o agendamento online ligado e a conta ativa. Manda só o link, nunca o endereço completo, porque muita gente atende em casa.
- **Dado vazio:** o responsável vê "Adicionar telefone", "Adicionar endereço" ou "Adicionar Instagram"; os demais não veem a linha.
- **Responsável** vê tudo. **Gerente, recepção e profissional** veem topo, cartão sem Editar, senha e Sair; não editam nome, não baixam dados nem excluem a conta. A profissional mantém o cartão de compartilhar clientes que já existe.
- **Instagram do estabelecimento:** campo novo em Ajustes › Estabelecimento. A página pública já o mostra, mas hoje nenhuma tela grava. A coluna existe.

## Fora
Foto ou logo (segunda etapa), "Seus números", data de nascimento e profissão. Sem migration e sem dependência nova.
