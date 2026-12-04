# Desenho: ampliar o leque de serviços do Bubbly (lacunas vs Minha Agenda)

> 04/12/2026. Escolhida a opção A (quatro ondas, um PR por item). Feito com Superpowers: brainstorming (este desenho, para validar) e depois writing-plans (plano de execução por onda).
> Base: `prancha-minha-agenda-x-bubbly.html` (comparação). Marcado **[call]** = decisão minha, você corrige.
> Nada aqui foi codado. Regras do projeto respeitadas: o sistema só informa (nada sai sozinho para a cliente sem ordem da dona), ações em folha/diálogo, prancha HTML antes de cada UI nova, migrations só versionadas e testadas em banco _test, execução em Sonnet.

## 1. Por que

A Minha Agenda atende salão, estética, massagem, personal, tatuagem e clínica com um app de R$ 22,90. O Bubbly hoje é forte em automação (WhatsApp, IA, sinal, carteira), mas falta uma camada de "gestão do relacionamento" e de canal (link público) que esses negócios esperam. Meta: cobrir as lacunas sem perder o que nos diferencia.

**Sucesso:** um estúdio de estética, massagem ou barbearia consegue usar o Bubbly sem sentir falta de nada do concorrente, e a cliente consegue marcar sozinha pelo link.

**Fora de escopo:** disparo em massa de WhatsApp (risco de banimento; Transmissão já descartada), app do cliente, marketplace, nota fiscal, multiunidade, modo offline completo.

**Anti-objetivos (falha mesmo funcionando):** mensagem saindo para cliente sem a dona mandar; dois clientes no mesmo horário; dado de saúde vazando para quem não atende; Ganhos/Financeiro mudando de valor sem aviso.

## 1b. Regra de visual leve (04/12, do Fernando; vale para todas as ondas)

- Mostrar só o que é relevante para a pessoa ler e agir agora; o resto fica um toque abaixo (folha, "Ver todas").
- Componentes flutuantes de vidro, visual clean, muito respiro. Cartão que não tem nada a dizer **não aparece** (sem estado vazio ocupando espaço).
- Tudo em uma tela quando couber sem poluir; nunca empilhar caixas novas: preferir uma linha/chip dentro de um cartão que já existe.
- Praticidade acima de tudo: menos toques, texto curto, número importante grande.
- Registrada em `AGENTS.md` (Regras de UI) e `docs/modulos/marca-ui.md`.

Aplicação nesta onda: aniversário = chip no topo do Painel só quando há alguém; meta = uma barra fina dentro do cartão de Ganhos (não um cartão novo); taxa = uma linha "Líquido" no mesmo cartão; preço novo = uma pergunta curta só quando há horários afetados.

## 2. As quatro ondas

| Onda | Itens | Depende de |
|---|---|---|
| 1, rápida | Aniversário, Meta do mês, Taxa da maquininha, Saldo do pacote por mensagem, Preço novo nos já agendados | nada |
| 2 | Lista de espera, Link público de agendamento (Individual) | onda 1 não é pré-requisito; link usa Vagas e WhatsApp que já existem |
| 3 | Equipe na main + comissão (com taxa), Produtos | seu ok para juntar main em claude/empresa; decisões do plano de Produtos |
| 4 | Anamnese guardada, Cartão fidelidade | link/página da cliente da onda 2; DPAs LGPD |

Cada item = 1 PR, com prancha aprovada antes da tela, testes e ficha em `docs/modulos/` atualizada.

## 3. Dinâmica de cada item (o que você valida)

### 1.1 Aniversário
- **Cadastro:** campo opcional "Aniversário (dia e mês)" na cliente (criar e editar). Ano não é pedido **[call]**, para pedir menos dado.
- **Painel:** chip flutuante "🎂 Hoje: Ana, Bia" no topo, só quando há aniversário hoje; toque abre a folha com hoje e os próximos 7 dias (resolve a queixa dos usuários deles de que o aviso "passa despercebido", sem ocupar a tela nos outros dias).
- **Aviso do dia (push):** o "bom dia" ganha uma linha "Hoje: Ana e Bia fazem aniversário". Liga/desliga em Ajustes > Notificações.
- **Parabéns:** botão na ficha e no cartão abre a conversa com texto pronto e editável; **a dona toca em enviar**. Nada automático **[call, recomendo; o automático só com limite e opt-out, depois]**.
- Cliente sem telefone: sem botão, só o aviso.
- Dado novo: `clients.birth_day`, `birth_month` (nulos).

### 1.2 Meta do mês
- **Definir:** Financeiro > "Meta do mês" > folha com um valor em R$ (máscara de dinheiro).
- **Ver:** barra fina dentro do cartão de Ganhos do Financeiro, valor grande: "R$ 3.240 de R$ 5.000", "faltam R$ 1.760, cerca de 14 atendimentos" (ticket médio do mês, ou dos últimos 90 dias se o mês está no começo). Versão pequena no Painel.
- **Base:** Ganhos (concluídos), igual ao resto do Financeiro, não o caixa **[call]**.
- **Aviso (opcional):** no fim do expediente, uma linha "faltam R$ X para a meta".
- Sem meta: o cartão só convida "Definir meta". Dado novo: `tenants.monthly_goal_cents`.

### 1.3 Taxa da maquininha
- **Ajustes > Pagamentos > "Taxa do cartão":** um campo em % (Pix e dinheiro = 0). Hoje a forma é só "Cartão", então a v1 tem **uma taxa única** **[call]**; separar débito, crédito e parcelado fica para depois.
- **Financeiro:** Ganhos continua bruto. Ganha duas linhas: "Taxas pagas" e "Líquido".
- **Histórico não muda sozinho:** a taxa vigente é gravada em cada pagamento no cartão (`fee_cents`, coluna nova no extrato, que continua só de inserção) **[call, recomendo]**. Trocar a taxa vale só para os próximos.
- Na onda 3 a comissão ganha a opção "calcular sobre o líquido".

### 1.4 Saldo do pacote por mensagem
- Na ficha da cliente > Pacotes e em "Mensagens ao cliente" do cartão: botão "Enviar saldo". Texto pronto: "Ana, seu pacote Limpeza de pele: 3 de 6 sessões usadas, restam 3, vale até 12/02. Próxima: 10/12 às 14h". Editável, envio manual.

### 1.5 Preço novo e os já agendados
- Ao salvar um serviço com valor diferente, se houver horários futuros não concluídos: pergunta "Aplicar R$ 90 nos 7 horários marcados?" com **Só nos novos** (padrão) e **Também nos marcados**.
- Nunca mexe em horário com sinal pago, sessão de pacote ou promoção; a folha diz "2 ficam com o preço antigo porque já têm sinal".

### 2.1 Lista de espera
- **Entrar na lista:** no Agendar, quando não há horário que sirva: "Colocar na lista de espera" (serviço, dias e turnos de preferência). Também pela ficha da cliente. Depois do link público, a própria cliente entra pela página.
- **Quando abre um horário** (cancelou, remarcou, bloqueio removido, expediente ampliado): o sistema compara com a lista e avisa a dona no sino e no push: "Abriu quinta 14h. 2 pessoas querem: Ana, Bia".
- **Chamar:** botão abre mensagem pronta e editável para a primeira da fila (a dona envia). **Agendar:** abre o Agendar já preenchido; ao salvar, a entrada vira "agendada".
- Entrada expira em 30 dias ou ao agendar; a dona pode tirar. Nada sai sozinho **[call; oferta automática só como opção futura]**.
- Dado novo: `waitlist_entries` (cliente, serviços, preferência, status, validade).

### 2.2 Link público de agendamento (Individual primeiro)
É o segmento 4 do plano Empresa, entregue **antes** da Gestão e sem depender da equipe **[call, recomendo]**.
- **Dona:** Ajustes > "Agendamento online": liga/desliga, escolhe o endereço (`app.bubbly.app.br/s/<nome>`), marca quais serviços aparecem e se o agendamento "vale na hora" ou "espera meu ok". Só liga com WhatsApp conectado (o código sai por ele).
- **Cliente:** abre o link, vê estabelecimento e serviços, escolhe serviço e dia/horário livre (mesmos horários das Vagas), informa o telefone, recebe um código no WhatsApp, digita, na 1ª vez informa só o nome, confirma.
- **Resultado:** agendamento nasce confirmado (ou "aguardando seu ok"). A dona recebe push e sino; a cliente recebe a confirmação no WhatsApp com o texto de hoje. Cancelar/remarcar continua pela conversa do WhatsApp.
- **Proteções:** trava no banco contra horário duplicado; limite de códigos por telefone e IP; a página nunca mostra nomes de outras clientes; privacidade do site cita o agendamento público.
- **Sinal online no link** (pré-reserva de 15 min + Mercado Pago, que já existe na página /p/) fica numa entrega 2b logo depois **[call]**. Na 1ª, serviços com sinal obrigatório ficam como "chame no WhatsApp".
- Equipe: "escolher profissional" entra na onda 3.

### 3. Equipe, comissão e produtos (resumo; já desenhados)
- **Equipe e comissão:** seg. 1 já pronto na branch claude/empresa. Falta juntar a main nela (24 conflitos) e só então levar para a main. **Isso só acontece com o seu ok.** Acrescento a taxa da maquininha na base da comissão.
- **Produtos:** segue o plano de 04/12 (estoque, venda, Fechar conta no cartão do horário). Depende das suas decisões pendentes lá.

### 4.1 Anamnese guardada
- Modelos por tipo (estética, massagem, cílios/sobrancelha, tatuagem, geral), editáveis.
- A dona envia o link da ficha pelo WhatsApp (manual); a cliente preenche no celular, aceita o termo e assina com o dedo/nome. Fica no cartão da cliente, com data e PDF para baixar.
- Quem vê: dona e quem atende. Guardada cifrada. Excluir a cliente apaga/anonimiza a ficha junto. Diferencial: a Minha Agenda não guarda a ficha.
- **Risco alto:** dado de saúde é sensível na LGPD. Só entra com termo de consentimento, política de retenção e DPAs resolvidos.

### 4.2 Cartão fidelidade
- Regra simples por estabelecimento: "a cada N atendimentos concluídos, X% (ou R$) de desconto no próximo". Usa o motor de crédito/promoção da Carteira, sem tela de pontos nova.
- Selo "Faltam 2 para o desconto" no cartão do agendamento; linha opcional no WhatsApp de confirmação.

## 4. O que fica para quem constrói
Nomes de colunas, textos de microcopy, ordem dos commits, formato visual das barras de meta.

## 5. Decisões
04/12 9h30: Fernando aprovou a opção A e pediu o plano sem responder às 4 perguntas; seguem as recomendações até ele mudar:
1. Aniversário: parabéns **manual**.
2. Link público: 1ª entrega **sem sinal online**; pré-reserva em seguida.
3. Juntar main em claude/empresa **depois das ondas 1 e 2**, só com ok escrito.
4. Anamnese **só depois** de termo e DPAs.
Importar aniversário do vCard/Google fica fora da onda 1 (YAGNI).
