# Contatos do Google: vínculo e atualização inteligente

Prancha: `Projetos/bubbly/prancha-contatos-google-aviso.html` (Library do projeto).

## Problema
A importação do Google é de uma vez só e casa pelo telefone. Nome editado no celular nunca chega ao Bubbly; telefone trocado vira cliente duplicada na próxima importação.

## Decisão (opção 1, escolhida pelo Fernando em 08/12)
- `clients` ganha `google_contact_id` (resourceName da People API), `google_name` e `google_phone` (último nome e telefone vistos no Google). Migration 0127 (0125/0126 reservadas para a onda 2), só aditiva.
- Checagem ao abrir Clientes, por trás da tela, no máximo 1 vez a cada 10 min por aba (sessionStorage). Google desconectado, sem escopo de contatos, expirado ou fora do ar: silêncio.
- Regras por cliente (nome e telefone são campos independentes):
  - **Vinculada** (`google_contact_id` presente na resposta): se o valor do Google é igual a `google_*`, nada. Se mudou: se o valor no Bubbly ainda é o `google_*` antigo, atualiza sozinho; se o Bubbly já está igual ao novo, só grava o `google_*`; senão, aviso.
  - **Sem vínculo**: casa pelo telefone com um contato que ainda não está ligado a outra cliente. Liga e grava `google_phone`. Nome igual: grava `google_name` em silêncio. Nome diferente: `google_name` fica nulo e aparece no aviso.
  - Telefone novo que já é de outra cliente do estúdio: não troca e não avisa.
  - Contato apagado no Google: nada.
  - Cliente anonimizada: fora da checagem.
- Aviso: "N contatos mudaram no Google". Atualizar grava o valor do Google; Manter só grava `google_*` (o aviso some até nova mudança). "Atualizar todas" em lote.
- Conta em modo leitura (`writableOrReadOnly`): checa mas não grava e não mostra aviso.
- Custo: People API sem cobrança por chamada, só cota por minuto.

## Fora do escopo
Checagem no seletor de cliente da agenda, e-mail e aniversário (aniversário já é preenchido só quando vazio).
