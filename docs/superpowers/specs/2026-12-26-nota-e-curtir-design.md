# Nota do atendimento (Rating) e curtir aviso (Like)

Pedido do usuário (26/12): entrar as peças Rating (prancha 13) e Like (prancha 9), que ficaram de fora porque guardam dado novo.
Ele autorizou seguir sem parar para perguntar; as escolhas abaixo são nossas e dá para mudar depois.

**Limites:** só na conta com a chave (`linkGlass` no link do cliente, `useGlass()` no app). Nas outras nada é lido, gravado nem mostrado.
Sem dependência nova, sem mensagem no WhatsApp, sem aviso no sino.

## Nota do atendimento
- **Onde o cliente dá:** no início do link `/s/<nome>`, quando o celular dele é lembrado, acima de "Suas visitas". Pergunta
  "Como foi o atendimento?", serviço e dia, 5 estrelas do `GlassRating`. Um toque grava.
- **Quando pergunta:** só sobre a última visita concluída, até 30 dias depois dela e uma vez. Depois do toque mostra "Obrigado pela nota!"
  e ainda dá para trocar enquanto a página está aberta; ao voltar, a pergunta não aparece mais.
- **Quem o servidor acredita:** o cookie do aparelho lembrado. Nenhum id de agendamento vai ao navegador: ele manda só o dia que viu,
  e o servidor confere se ainda é o da última visita.
- **Onde o salão vê:** no Histórico do cliente ("Nota 4 de 5" com a estrela) e no cartão do atendimento concluído.
  A profissional vê a dos atendimentos dela, como já é com o resto.
- Sem comentário escrito e sem média pública: texto livre pede moderação e média com poucas notas engana. Fica para quando ele pedir.

## Curtir aviso
- Coração do `GlassLike` nos avisos comuns do Painel (não nos importantes: curtir manutenção não faz sentido). Um por pessoa, dá para desfazer.
- Sem contagem no Painel (com poucos salões, "1" só atrapalha). O total aparece para o dono em Admin > Avisos, ao lado de quantos fecharam.

## Dados (migration 0169)
- `appointment_ratings`: uma linha por agendamento, `stars` de 1 a 5; some com o agendamento e com o estabelecimento.
- `platform_notice_likes`: igual a `platform_notice_dismissals`, com DELETE para desfazer.
- As duas com RLS por estabelecimento. Nenhum dado pessoal novo.

## Alternativas descartadas
- Colunas em `appointments`: a nota mudaria `updated_at` e passaria pelos caminhos de edição e histórico do atendimento.
- Perguntar a nota pelo WhatsApp: gasta mensagem e a regra é que o sistema só informa.
- Guardar a curtida em `platform_notice_dismissals`: fechar e curtir são coisas diferentes, e fechar some com o aviso.
