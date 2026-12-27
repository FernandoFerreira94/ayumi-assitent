# Mascotes com personalidade: desenho

26/12/2026. Ideia e prancha aprovadas pelo Fernando. Fonte da prancha: `Projetos/bubbly/mascotes-personalidade-fonte/` (`Rostos.tsx`, `MascotBodies.tsx`, `falas.ts`…); prancha interativa: `Projetos/bubbly/prancha-mascotes-personalidade.html`.

## Por quê

Hoje são 24 mascotes com o mesmo rosto e as mesmas frases: trocar de mascote só troca corpo e cor. Queremos que a pessoa se apegue ao dela (o porquê é leitura nossa, não frase do Fernando).

## O que muda para a pessoa

- **Rosto próprio** em Bolha, Gorila, Mia, Topete e nos novos **Capivara** e **Papagaio**, com um gesto de marca registrada (corações, bate no peito, olha de canto, pisca e brilha, boia na água, conta a fofoca).
- **Voz própria** no Painel e no "Agendado!", com as falas aprovadas na prancha.
- **Intimidade** em 3 níveis, que cresce sozinha: Recém-chegado, Amigo (10 dias de uso), Íntimo (40 dias). Conta dia em que a pessoa abriu o app, não dia corrido. Cada mascote tem a própria amizade: trocar começa do zero, voltar continua de onde parou.
- **"Mais formal"** em Meu perfil segura o mascote no jeito de recém-chegado. Os dias seguem contando.
- Meu perfil mostra o nível atual com aquele mascote.

## Regras

1. **Sério quando precisa:** erro, cobrança, assinatura e aviso continuam com o texto normal. Mensagem à cliente não muda.
2. **Dinheiro:** valores escondidos no olhinho ou pessoa sem acesso aos valores = nenhuma fala de dinheiro com a voz do mascote. As falas mascaradas de hoje continuam.
3. **Nada de informação se perde:** a voz abre, o resumo de hoje (próxima cliente, confirmações, amanhã) vem depois.
4. **Só fala o que é verdade:** "Bom dia" só antes das 12h, só hoje e com 2 ou mais atendimentos (as frases são no plural). "Fim do dia" só com todos concluídos. "Agenda cheia" só com atendimento no dia e nenhum horário livre.
5. **Sem IA por uso:** frases fixas no código.
6. **Mascote sem voz própria** (os outros 20) continua com rosto e frases atuais.
7. Login, ícone, splash e site seguem da Bolha.

## Caminhos considerados

| Caminho | Ganha | Perde |
|---|---|---|
| **Frases fixas no código, por mascote e nível (escolhido)** | Custo zero, revisado antes, testável | Repete; pede mais variações depois |
| IA escreve na hora | Nunca repete | Custo e espera em cada fala, risco de frase ruim |
| IA gera um banco por mês | Varia sozinho | 26 mascotes x 3 níveis para revisar todo mês |

Intimidade: guardada no banco por pessoa e mascote (vale em qualquer aparelho). Só no aparelho seria mais simples, mas zeraria ao trocar de celular.

## Entregas

1. **Desenhos:** rostos dos 6, Capivara e Papagaio no seletor. PR próprio.
2. **Voz e intimidade:** Painel, "Agendado!", Meu perfil. PR próprio.
3. **Segunda prancha** (depois, com aprovação): Coruja, Preguiça, os outros 20 mascotes e mais variações de cada fala.
4. **Avisos no celular** (depois da 3): o aviso sai todo dia, então com uma frase só por nível ficaria repetido. Entra quando houver variações aprovadas.

O plano desta pasta cobre as entregas 1 e 2.

## Fora do escopo

Sons, mascote em 3D, conquistas ou prêmios por amizade, falas nas mensagens às clientes.

## Decisões nossas, para o Fernando corrigir

- 10 e 40 dias (sugeridos na prancha, aprovados com ela).
- Quem já usa o Bubbly também começa em Recém-chegado.
- Avisos do celular ficam para a entrega 4, pelo motivo acima.
- Tocar no mascote no Painel faz o gesto dele.
