# Ficha técnica da cliente (mapa de cílios e fórmula de cor) · Design

Data: 07/12/2026 · Base: `origin/main` em `5a59792a` · Prancha aprovada: `Projetos/bubbly/prancha-ficha-tecnica.html`

## O que é

Um bloco novo no cartão da cliente que guarda a "receita" técnica do último atendimento, para a profissional repetir na próxima visita sem depender da memória. Dois tipos na primeira versão:

- **Mapa de cílios** (estúdio com o segmento `lash_designer`)
- **Fórmula de cor** (estúdio com `colorista` ou `cabeleireiro`)

Só aparece quando o estúdio marcou o segmento. Nunca é obrigatório e nunca bloqueia concluir um atendimento.

## Como guardar (decidido na prancha: caminho 1)

Uma tabela única `client_fichas`, só com inserção. Cada "Salvar" cria uma versão nova; a ficha mostra a última. "Repetir" abre o editor já preenchido com a última versão, e salvar cria outra versão. O histórico ("Anteriores (N)") sai de graça.

| Coluna | Tipo | Regra |
|---|---|---|
| id | uuid | PK |
| tenant_id | uuid | FK tenants, cascade |
| client_id | uuid | FK (tenant_id, client_id) → clients, cascade |
| kind | text | `lash` ou `color` |
| data | jsonb | validado no código (zod) por tipo |
| appointment_id | uuid null | FK (tenant_id, appointment_id) → appointments, `ON DELETE SET NULL` (coluna) quando salvo a partir do agendamento |
| created_by | text null | FK "user", set null |
| created_at | timestamptz | now() |

Índice `(tenant_id, client_id, kind, created_at desc)`. RLS `tenant_isolation` igual às outras tabelas. `app_user` tem só SELECT e INSERT (versão não se edita nem se apaga pelo app; cliente excluída leva tudo junto pelo cascade). Migration `0121_client_fichas.sql` (0117 e 0120 já estão em branches abertas).

## Dados de cada tipo

**Mapa de cílios (`lash`)**
- `technique`: `fio_a_fio` | `volume_brasileiro` | `russo` | `hibrido` (rótulos: Fio a fio, Volume brasileiro, Russo, Híbrido)
- `curl`: `C` | `CC` | `D` | `L`
- `thickness`: `0.05` | `0.07` | `0.10` (mostrado com vírgula: 0,07)
- `effect` (opcional): `natural` | `gatinho` | `boneca` | `esquilo`. A prancha mostra "Gatinho" no resumo; a folha ganha uma linha de chips "Efeito" para isso existir.
- `right`: 5 comprimentos em mm, do canto interno ao externo, inteiros de 6 a 16
- `left`: 5 comprimentos ou `null` = "mesmo mapa nos dois olhos" (ligado por padrão)
- `notes` (opcional): até 500 caracteres
- Novo mapa sem histórico começa em `volume_brasileiro`, `D`, `0.07`, comprimentos `[8, 9, 10, 11, 12]`.

**Fórmula de cor (`color`)**
- `base` e `target`: texto curto (até 10), ex.: "6.0" → "7.1"
- `whitePct` (opcional): 0 a 100
- `products`: 1 a 8 itens `{ brand?: string, name: string, amount: number, unit: "g" | "ml" }`; a marca digitada fica salva por produto
- `oxidantVol` (opcional): 10 | 20 | 30 | 40
- `ratio` (opcional): texto curto, ex.: "1 : 1,5"
- `pauseMin` (opcional): 1 a 120
- `notes` (opcional): até 500

## Onde aparece

1. **Cartão da cliente** (`ClientCardContent`, folha no celular e painel no desktop): um bloco de vidro por tipo ativo, logo depois de Pacotes/Histórico e antes do botão Agendar. Com ficha: título + data, resumo em chips, régua dos 5 comprimentos (lash) ou lista da mistura (cor), notas, botões **Repetir** e **Anteriores (N)** (só com N ≥ 2). Sem ficha: só o botão "Criar mapa de cílios" / "Criar fórmula de cor".
2. **Folha "Mapa de cílios"** e **folha "Fórmula de cor"**: editores no padrão das folhas do app (vaul + `AdaptiveSheet`, chips com o selecionado em roxo primário, `Switch` verde). No mapa, tocar numa das 5 partes do olho seleciona a parte; `−` / `+` ajustam o comprimento dela. Desligar "Mesmo mapa nos dois olhos" mostra a chave Olho direito | Olho esquerdo, começando o esquerdo como cópia do direito.
3. **Agendamento aberto na folha** (`AppointmentCard` com `inSheet`): uma linha "Mapa de cílios · Último: 12/11 · Volume brasileiro, D 0,07 ›" (ou "Fórmula de cor · Último: …") que abre o editor com a última versão; salvar ali grava o `appointment_id`. Fora da folha (lista de Pendências) a linha não aparece, para não buscar dados de cada cartão.
4. **Ao concluir**: se o editor foi aberto a partir daquele agendamento e fechado sem salvar, aparece um aviso "Salvar o mapa de hoje?" (ou "Salvar a fórmula de hoje?") com **Salvar** e **Agora não**. O rascunho fica só na memória da aba.
5. **Desktop**: o mesmo bloco no painel ao lado da lista; "Anteriores" abre a lista de versões (data · resumo ›) e tocar numa versão abre o editor só para ver, com "Usar este mapa" (salva como nova versão).

## Fora desta versão

Fotos antes/depois, outros segmentos (sobrancelha, unhas, micropigmentação, barbearia), editar ou apagar uma versão, mapa com mais de 5 partes.

## Erros e estados

- Carregando: o bloco entra no mesmo esqueleto do cartão. Falha ao salvar: toast de erro com "Tentar de novo", a folha continua aberta com o que foi digitado.
- Cliente de outro estúdio, segmento desmarcado ou dados inválidos: a ação devolve `VALIDATION`/`NOT_FOUND` e nada é gravado. Desmarcar o segmento esconde o bloco, mas não apaga as fichas (marcar de novo traz tudo de volta).
