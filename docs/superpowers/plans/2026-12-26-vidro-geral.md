# Vidro geral: plano

**Spec:** ../specs/2026-12-26-vidro-geral-design.md · **Execução:** nesta sessão, direto (aprovação dada pelo usuário em 25 e 26/12).

- [x] 1. `ui/Botao` (+ `BotaoLink` para telas do servidor), `avisoDesde()` em `feedback/toast`, CSS `.botao-vidro`. Teste: sem a chave é o mesmo
  `<button>`; com a chave, `.spin`/"…" junta a gota, aviso de sucesso mostra o visto, aviso de erro não.
- [x] 2. Trocar os `btn-tint`/`btn-glass` do app por `Botao` (fora: listas, chips, páginas públicas) e o `SubmitButton`.
- [x] 3. `ui/CampoBusca` nos campos de buscar por nome.
- [x] 4. `ui/CampoHora`; vidro em `CampoDia`, `DateField`, `DateRangeField`; faixa de dias e horários do Novo agendamento.
- [x] 5. `ui/Cartao` no Painel.
- [x] 6. `GlassFab` na barra + folhas globais de cliente e bloqueio.
- [x] 7. Prancha do menu lateral com 3 variações.
- [x] 7b. Menu do computador = "Painel único" (escolha 26/12 7h29) e cards do menu do celular = "Vidro claro" (7h37): `nav/MenuVidro`,
  `.sidenav-vidro`, `.menu-card`. Pedido dele: todos os botões do menu com o mesmo tamanho e canto, fechado ou aberto.
- [x] 7c. `ui/Gaveta` (X e animação de fechar em toda folha) e `ui/CampoLista`.
- [x] 8. Fichas, testes no celular e no computador, PR.

**Riscos a testar:** botão desabilitado; envio barrado por campo vazio (não pode ficar girando); texto longo em celular estreito;
folha aberta dentro de folha; profissional sem acesso a bloqueio de outros; menos transparência e sem WebGL2.

## 2ª parte (peças que ele pediu de novo em 26/12; antes estavam em "Fora")

9, 11 e 12 ficaram prontas a tempo e vão com a 1ª publicação.

- [x] 9. Button Group: lupa, sino e instalar numa peça só no topo.
- [x] 10. Gallery: arrastar o Painel de lado mostra a gota com o nome da próxima tela e, solta depois do limite, abre.
- [x] 11. Control Tile nas Mensagens automáticas, com as cores de ícone de hoje.
- [x] 12. Knob na comissão (o campo de digitar fica ao lado); Level em "Contei" do estoque (até 30 un.); Magnifier no comprovante.
- [x] 13. Photo Card no perfil da Equipe; Pin Pad no código do link do cliente (colar e preenchimento automático continuam).
- [x] 14. Navbar no topo do site no celular, só com `?vidro=1`.
- [x] 15. Rating e Like: plano próprio em `2026-12-26-nota-e-curtir.md`.
