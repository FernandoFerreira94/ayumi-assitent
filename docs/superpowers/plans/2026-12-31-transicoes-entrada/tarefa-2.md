# Tarefa 2: login e cadastro no palco

**Files:** modificar `src/app/login/LoginForm.tsx`, `src/app/login/page.tsx` (só o que for preciso para o rodapé), `src/features/auth/emails.ts:125`, `src/app/globals.css` (tirar `.login-view` se ninguém mais usar); criar `src/app/login/SocialButtons.tsx` (Apple, Google e os logos, hoje dentro do `LoginForm`; manter `GoogleG` exportado, o convite usa). Testes: `tests/unit/login-apple-button.test.tsx`, `login-form-callback.test.tsx`, `tests/e2e/auth.spec.ts`, `android-loja.spec.ts`, `splash.spec.ts`, `equipe.spec.ts`.

**Consumes:** `Palco` e `Cena` da tarefa 1. **Não muda:** nenhuma chamada do `authClient`, `callbackURL`, `authErrorText`, 2FA, lembrar e-mail, convite.

| `view` | Pose | Título | Texto |
|---|---|---|---|
| start | cena | Oi, eu sou a Bolha. (barbearia: Oi, eu sou o Topete.) | Eu cuido da agenda. Você cuida do cliente. |
| email | espia | Que bom te ver! | |
| signup | senta | Vamos criar sua conta. | |
| check | cena | Falta só um toque. | (o texto atual, com o e-mail e o prazo de 24 horas) |
| code | espia | Código de acesso | Digite os 6 números do app autenticador. |
| forgot | espia | Acontece. Eu te ajudo. | Mando um link para você criar uma senha nova. |
| sent | cena | Olhe seu e-mail. | Se existir conta com esse e-mail, o link chega em instantes. |

Com convite, `signup` e `email` mantêm "Entre na equipe de {salão}".

Botões do `start`, nesta ordem: "Continuar com a Apple" (preto), "Continuar com o Google" (branco, G colorido), links "Criar conta" e "Continuar com e-mail" na mesma linha, "Esqueceu a senha?" sozinho (abre `forgot`). Na tela `email`, o link continua "Esqueci minha senha" (é o texto dos artigos do suporte; mudar exigiria migration). Carregando: "Abrindo a Apple…" e "Abrindo o Google…", como hoje.

- [ ] **1. Ajustar os testes unitários e e2e aos nomes acima (falham)** e acrescentar em `login-form-callback.test.tsx`:
  - "Esqueceu a senha?" no início abre o campo "E-mail da conta";
  - com `?error=ACCESS_DENIED` a tela inicial mostra o alerta e os botões da Apple e do Google;
  - ir de `email` para `signup` mantém o e-mail digitado.
- [ ] **2. Trocar a moldura do `LoginForm`** por `Palco` + `Cena key={view}`. Alerta de erro no alto do conteúdo, dentro da folha (em `cena`, acima dos botões). `mood`, `look` e as reações ao toque vêm da lógica atual. O que vem em `children` (lançamento, termos, links, selos) fica no fim do conteúdo; em `start` só a frase dos termos aparece direto e o resto rola abaixo.
- [ ] **3. `emails.ts`:** "Entrar com Google" vira "Continuar com o Google"; ajustar `signup-emails.test.ts` se comparar o texto. Buscar outras ocorrências com `grep -rn "Entrar com Google\|Entrar com a Apple" src site tests` e alinhar as que apontam para este botão (convite tem botões próprios: não mexer).
- [ ] **4. e2e novo em `auth.spec.ts`**, em 375x667 com `tests/e2e/teclado-falso.ts`: no cadastro, com o teclado aberto no campo da senha, o campo e o botão "Criar conta" ficam dentro da área visível.
- [ ] **5.** Rodar os unitários de login e os e2e citados. Commit: `feat(login): folha que cresce no login e no cadastro`.
