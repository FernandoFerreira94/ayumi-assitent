# Bloqueio por Face ID, digital ou rosto no app da loja

**Pedido (26/12):** confirmar com Face ID ou digital antes de excluir e cancelar, com permissão da pessoa. E, ao tocar no ícone, a Bubbly aparece com a tela de abertura, pede o Face ID e só libera se confirmar.

**Para quê:** proteger agenda, clientes e valores quando outra pessoa pega o celular já desbloqueado. Não protege contra conta invadida, porque quem confirma é o aparelho, não o servidor.

## O que a pessoa vê

**Ajustes > Este aparelho**, só no app da loja, um cartão "Bloqueio do app" (Desligado / Ligado). Ele abre uma folha com dois interruptores, ambos desligados no começo:
1. **Ao abrir o app**
2. **Ao cancelar e excluir**

Ligar ou desligar qualquer um pede a confirmação do celular. Assim quem pegou o aparelho não desliga a proteção.

**Abrir pelo ícone, com o 1 ligado:**

```
┌──────────────┐
│   (roxo da   │
│   abertura)  │   o celular pede Face ID,
│              │   digital ou rosto
│    Bolha     │
│              │   confirmou: o app aparece
│ [Desbloquear]│   cancelou: fica aqui, com o botão
└──────────────┘
```

**Cancelar ou excluir, com o 2 ligado:** a pergunta de hoje continua igual ("Cancelar o horário de Ana às 14h?"). Depois do toque final, o celular pede a confirmação. Desistiu: nada muda.

## Regras
- Se o rosto ou a digital falhar, vale a senha do celular. Ninguém fica trancado para fora.
- Pede ao abrir o app do zero e ao voltar depois de 5 minutos ou mais fora. Ir ao WhatsApp e voltar logo não pede.
- Com o 1 ligado, a lista de apps recentes não mostra a agenda (no Android, a partir do 13).
- Pedem confirmação: cancelar horário; encerrar horário fixo; cancelar venda de pacote; cancelar assinatura; excluir cliente (um ou vários), serviço, produto, despesa, categoria de despesa, lista de horários, pacote ou promoção; desativar profissional; excluir a conta.
- Não pedem: remarcar, faltou, concluir, desfazer, liberar um bloqueio, tirar da fila de espera, cancelar convite. São frequentes ou fáceis de refazer.
- A Bubbly não recebe nem guarda rosto ou digital. Só ouve "confirmou" ou "não confirmou".
- A escolha é do aparelho. Sair da conta ou excluir a conta desliga os dois.
- Celular sem senha: o cartão explica que é preciso criar uma. Se a senha for retirada depois, o bloqueio se desliga sozinho.
- Navegador, app instalado pelo navegador e versões antigas da loja: tudo como hoje, sem o cartão.

## Convivência com a Siri e o widget
- A Siri responde sem abrir o app, então o bloqueio não cala as consultas. Vale a escolha A de 26/12: consultas respondem, o Resumo com valores pede desbloqueio do iPhone.
- "Novo agendamento no Bubbly" abre o app: pede o Face ID primeiro e depois mostra a folha.
- O widget do Android continua mostrando o próximo horário na tela inicial.

## Abordagens
1. **Bloqueio na parte instalada do app (código próprio, pequeno). Escolhida.** A capa entra antes de a agenda carregar e funciona sem internet. Dá mais trabalho, porque são dois códigos, iPhone e Android.
2. **Plugin pronto com a capa feita na página.** Mais rápido, mas a página vem da internet: a agenda poderia aparecer antes da capa. As versões atuais dos dois plugins mais usados também pedem Capacitor 9, e o app está no 8.
3. **Passkey no login.** Protege a conta também no servidor, mas não bloqueia o app já aberto. É outro problema e pode vir depois.

## Fora do escopo
Passkey, entrar na conta com biometria depois de sair dela, confirmação em marcar pago ou remarcar, bloqueio no navegador.

## Seria um fracasso se
A agenda piscasse antes do Face ID, alguém ficasse trancado para fora, o pedido aparecesse em repetição depois de cancelar, ou o bloqueio atrapalhasse a volta do login do Google.

## Entrega
- Um build só, junto com a Siri. O envio 1.0 que está na Apple não é tocado.
- Dependência nova, só no Android: `androidx.biometric:biometric:1.1.0` (oficial do Google, versão estável), porque o sistema só oferece rosto ou digital com a senha de reserva, na mesma tela, a partir do Android 11.
- Sem mudança no banco.

## Decisões minhas, para conferir
Os 5 minutos, a lista do que pede confirmação e os dois interruptores separados.
