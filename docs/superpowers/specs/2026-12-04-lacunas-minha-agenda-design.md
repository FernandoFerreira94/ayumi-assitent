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
| 1 | Aniversário (com coleta automática, parabéns automático e presente de desconto), Meta do mês, Taxa da maquininha, Saldo do pacote (manual e automático), Preço novo nos já agendados | nada |
| 2 | Lista de espera, Link público de agendamento (Individual) | onda 1 não é pré-requisito; link usa Vagas e WhatsApp que já existem |
| 3 | Equipe na main + comissão (com taxa), Produtos | seu ok para juntar main em claude/empresa; decisões do plano de Produtos |
| 4 | Anamnese guardada, Cartão fidelidade | link/página da cliente da onda 2; DPAs LGPD |

Cada item = 1 PR, com prancha aprovada antes da tela, testes e ficha em `docs/modulos/` atualizada.

## 3. Dinâmica de cada item (o que você valida)

### 1.1 Aniversário (revisto 04/12 13h com o Fernando)
- **Cadastro:** campo opcional "Aniversário (dia e mês)" na cliente. Ano não é pedido **[call]**.
- **Coleta automática (3 caminhos):** (a) importar contatos (arquivo vCard, Google, agenda do celular) traz o aniversário que o contato já tem; (b) link "complete seu cadastro" na 1ª mensagem de agendamento de quem ainda não tem aniversário (liga/desliga), página curta com nome e dia/mês; (c) link público (onda 2) pede o aniversário, opcional.
- **Painel:** chip flutuante "🎂 Hoje: Ana, Bia" só quando há aniversário hoje; toque abre a folha com hoje e os próximos 7 dias, cada um com "Parabéns".
- **Ajustes > Mensagens > grupo Aniversário** (lugar único da configuração): chave "Enviar parabéns sozinho às 9h" e chave "Oferecer desconto no próximo serviço" (15% padrão, editável; vale 30 dias, editável).
- **Oferta ligada:** o texto do parabéns já cita o desconto; na folha cada pessoa mostra "Desconto de 15% autorizado por você". Ao agendar essa cliente dentro do prazo, o desconto entra sozinho no Agendar com selo "Presente de aniversário · 15%" e interruptor; não soma com promoção, pacote ou desconto manual; cancelar libera o presente. Um presente por cliente por ano.
- Individual e Empresa; na Empresa só o dono liga/desliga.
- Datas comemorativas para clientes (Natal, Dia das Mães etc.) já existem no aviso da véspera; nada muda.
- Bom dia (push): linha "Hoje é aniversário de Ana e Bia 🎂".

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

### 1.4 Saldo do pacote
- Manual: botão "Enviar saldo" no pacote da ficha e em "Mensagens ao cliente" do cartão; abre a conversa com o texto pronto.
- **Automático** (Ajustes > Mensagens > "Saldo do pacote", desligado por padrão **[call]**): o WhatsApp avisa sozinho quando o cliente está há 30 dias sem usar o pacote e ainda tem sessões, e quando faltam 15 dias para vencer. Texto: "Ana, você ainda tem 3 sessões de Limpeza de pele com a gente, válidas até 12/02. Quer marcar?". No máximo 1 aviso por pacote a cada 30 dias; respeita SAIR; só entre 9h e 20h.

### 1.5 Preço novo e os já agendados
- Ao salvar um serviço com valor diferente, se houver horários futuros que podem mudar: diálogo "Aplicar R$ 90 nos horários já marcados?".
- **Só nos novos:** grava e fecha, sem outra pergunta.
- **Também nos marcados:** mostra a lista com nome, dia e hora de quem muda antes de confirmar, e uma chave "Avisar esses clientes pelo WhatsApp" desligada por padrão **[call: o Fernando não respondeu; avisar cliente de aumento é decisão de cada estabelecimento]**.
- Nunca mexe em horário com sinal, sessão de pacote, promoção ou desconto; a folha diz quantos ficam com o preço antigo.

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
1. Aniversário: botão manual **e** chave de envio automático às 9h (pedido do Fernando, 04/12 10h), mais a oferta de desconto opcional.
2. Link público: 1ª entrega **sem sinal online**; pré-reserva em seguida.
3. Juntar main em claude/empresa **depois das ondas 1 e 2**, só com ok escrito.
4. Anamnese **só depois** de termo e DPAs.
Importar aniversário dos contatos ENTRA na onda 1 (pedido do Fernando: coletar sem digitar).
