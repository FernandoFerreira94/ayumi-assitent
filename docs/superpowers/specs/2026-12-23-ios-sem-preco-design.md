# App do iPhone sem preço nem assinatura

**Por quê:** a Apple limita vender assinatura no app sem o pagamento dela (diretrizes 3.1.1 e 3.1.3). "Meu plano" mostra preço e assina pelo Mercado Pago, o que pode levar à recusa. Aprovado pelo Fernando em 23/12: esconder só no app do iPhone e deixar a assinatura no site.

## O que muda (só no app da loja em iPhone e iPad)
- **Meu plano:** mostra o plano da conta, a situação e o que ele inclui. Sem preço, período, "Assinar", "Escolher plano", "Ajustar", "Mudar para anual", Mercado Pago ou link para pagar fora.
- Continuam: cancelar assinatura, exportar dados, apagar conta, ver agenda e a troca grátis Individual/Empresa quando não há cobrança (`off` ou `courtesy`).
- **Vagas da equipe, conta encerrada, faixas do topo, Meu perfil, Recursos e aviso de lançamento:** sem preço e sem convite para assinar.
- Avisos no celular sobre teste e cobrança ficam neutros para todos, porque o servidor não separa o aparelho.

## O que não muda
- Navegador, PWA e app Android: iguais. Preços que a profissional cobra das clientes: iguais.
- E-mails de cobrança e o site: iguais; é por ali que se assina.
- Nenhuma migration, dependência ou variável nova.

## Caminhos avaliados
1. **Esconder no iPhone (escolhido):** simples e sem comissão; quem só usa o iPhone assina pelo site.
2. Compra pela Apple: vende no app, mas exige integração nova e comissão.
3. Pagamento externo pelas regras do Brasil: mantém o Mercado Pago, com comissão e telas exigidas pela Apple.
