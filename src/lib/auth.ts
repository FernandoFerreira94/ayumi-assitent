import "server-only";
import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { oneTimeToken } from "better-auth/plugins/one-time-token";
import { twoFactor } from "better-auth/plugins/two-factor";
import { Pool } from "pg";
import { cookies } from "next/headers";
import { isPlatformAdmin } from "@/features/admin/access";
import {
  existingAccountEmail,
  resetPasswordEmail,
  RESET_LINK_MINUTES,
  VERIFY_LINK_HOURS,
  verifyEmailEmail,
} from "@/features/auth/emails";
import { CALENDAR_SCOPE, CONTACTS_SCOPE } from "@/features/google/scope";
import { INVITE_COOKIE, hashInviteToken, isInviteToken } from "@/features/team/invite";
import { isEmailAllowed } from "./allowed-emails";
import { sendEmail } from "./email";
import { isStrongPassword } from "./password";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/** No máximo 5 e-mails de confirmação por endereço a cada hora (ninguém lota a caixa de alguém pedindo de vários IPs). */
const mailLog = new Map<string, number[]>();
function allowMailTo(email: string, now = Date.now()) {
  const key = email.toLowerCase();
  const recent = (mailLog.get(key) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  if (recent.length >= 5) return false;
  recent.push(now);
  mailLog.set(key, recent);
  if (mailLog.size > 5000) mailLog.clear();
  return true;
}

async function alertSignup() {
  try {
    const [{ pushFromEnv }, { notifyAdmins }, { signupAlert }, { sendNtfy }] = await Promise.all([
      import("@/features/push/webpush"),
      import("@/features/admin/alerts"),
      import("@/features/admin/alerts-text"),
      import("@/features/admin/ntfy"),
    ]);
    const payload = signupAlert();
    const push = pushFromEnv();
    // Os dois canais: push do app (aparelhos inscritos) e ntfy (chega mesmo sem o push ligado).
    await Promise.allSettled([push ? notifyAdmins(push, payload) : null, sendNtfy(payload)]);
  } catch {
    // aviso é extra: falhar aqui não pode afetar o primeiro acesso
  }
}

/** Reenvia o link de confirmação (mesmo caminho do botão "Reenviar e-mail"). Nunca lança. */
async function resendVerification(email: string) {
  try {
    await auth.api.sendVerificationEmail({ body: { email, callbackURL: "/login?confirmado=1" } });
  } catch {
    // extra: a tela já responde igual
  }
}

/** Token do convite que a página /convite/<token> deixou no cookie; null se não há ou não tem o formato. */
async function inviteTokenFromCookie(): Promise<string | null> {
  try {
    const v = (await cookies()).get(INVITE_COOKIE)?.value;
    return v && isInviteToken(v) ? v : null;
  } catch {
    // Fora de um pedido (ex.: script): sem cookie
    return null;
  }
}

/** Convite que ainda vale: libera o cadastro mesmo fora da lista de e-mails do piloto. */
async function hasValidInvite(token: string | null): Promise<boolean> {
  if (!token) return false;
  const r = await pool.query("select state from team_invite_preview($1)", [hashInviteToken(token)]);
  return r.rows[0]?.state === "valid";
}

export const auth = betterAuth({
  database: pool,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  // Cadastro por e-mail e senha (30/11) com e-mail CONFIRMADO: sem confirmar, a conta não entra (requireEmailVerification).
  // Isso fecha o golpe de criar conta com o e-mail de outra pessoa: sem acesso à caixa dela, a conta nunca abre, e
  // se a dona entrar depois pelo Google a senha do intruso é apagada (databaseHooks.account.create.before).
  // ALLOWED_EMAILS: vazia = cadastro público (01/12); preenchida fecha só para a lista (hook before de /sign-up/email + user.create.before).
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    // E-mail que já tem conta: a resposta é igual à de conta nova (não denuncia quem é cliente) e a dona recebe aviso
    onExistingUserSignUp: async ({ user }) => {
      // Conta ainda não confirmada (perdeu o link e se cadastrou de novo): manda outro link de confirmação
      if (!user.emailVerified) {
        void resendVerification(user.email);
        return;
      }
      if (!allowMailTo(user.email)) return;
      void sendEmail(existingAccountEmail(user.email, user.name, process.env.BETTER_AUTH_URL ?? "")).catch(
        () => undefined,
      );
    },
    minPasswordLength: 8,
    // Esqueci a senha: link de uso único que vale 30 min. A resposta é a mesma exista ou não a conta (o Better Auth
    // simula o caminho), e o envio não é esperado para o tempo de resposta também não denunciar.
    resetPasswordTokenExpiresIn: RESET_LINK_MINUTES * 60,
    // Trocou a senha: derruba as sessões abertas (quem tinha a senha antiga sai de todos os aparelhos)
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      void (async () => {
        // Teto por conta (além do limite por IP): no máximo 3 links a cada 15 min, para ninguém lotar a caixa
        // de alguém pedindo de vários IPs.
        const r = await pool.query<{ n: number }>(
          `select count(*)::int as n from verification
           where value = $1 and identifier like 'reset-password:%' and "createdAt" > now() - interval '15 minutes'`,
          [user.id],
        );
        if ((r.rows[0]?.n ?? 0) > 3) return;
        await sendEmail(resetPasswordEmail(user.email, user.name, url));
      })().catch(() => undefined);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // Tentou entrar sem ter confirmado (senha certa): manda outro link e a tela avisa
    sendOnSignIn: true,
    // Tocou no link: já entra (e o /login leva ao Painel)
    autoSignInAfterVerification: true,
    expiresIn: VERIFY_LINK_HOURS * 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      // Link é um JWT (não fica no banco): o teto por conta é em memória (1 processo web). Além do limite por IP.
      if (!allowMailTo(user.email)) return;
      void sendEmail(verifyEmailEmail(user.email, user.name, url)).catch(() => undefined);
    },
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      // Agenda do Google só nos eventos (calendar.events) + contatos; refresh token para sincronizar em segundo plano.
      // Vale para o login e para o linkSocial de Ajustes > Calendários e do primeiro acesso.
      scope: [CALENDAR_SCOPE, CONTACTS_SCOPE],
      accessType: "offline",
      prompt: "consent",
    },
  },
  // A agenda do estúdio pode estar num Gmail diferente do e-mail de login (Conectar em Ajustes).
  // Ligar exige sessão aberta, então isso não abre entrada nova na conta.
  // Tokens do Google cifrados no banco (quem lê direto por SQL usa features/google/token-crypto)
  account: { encryptOAuthTokens: true, accountLinking: { allowDifferentEmails: true } },
  // Railway repassa o IP real em x-forwarded-for; sem isso o limite de requisições vira um balde único para todos.
  advanced: { ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] } },
  // Limite por IP (só em produção). Pedido de link: 3 a cada 10 min; trocar a senha: 10 a cada 15 min.
  rateLimit: {
    customRules: {
      "/request-password-reset": { window: 600, max: 3 },
      "/reset-password": { window: 900, max: 10 },
      // Cadastro: 5 a cada 10 min; reenviar a confirmação: 3 a cada 10 min
      "/sign-up/email": { window: 600, max: 5 },
      "/send-verification-email": { window: 600, max: 3 },
    },
  },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
  databaseHooks: {
    // Registro de acesso (Marco Civil, 6 meses): cada login vira uma linha; limpeza em features/retention
    session: {
      create: {
        after: async (s) => {
          await pool
            .query("insert into access_log (user_id, ip, user_agent) values ($1, $2, $3)", [
              s.userId,
              s.ipAddress ?? null,
              s.userAgent ?? null,
            ])
            .catch(() => undefined);
        },
      },
    },
    account: {
      create: {
        // Conta criada por e-mail e senha e NUNCA confirmada + a dona do e-mail entra pelo Google (que confirma o
        // e-mail e liga as duas): a senha veio de quem não provou ser dona do e-mail, então sai, com as sessões.
        before: async (account) => {
          if (account.providerId === "credential") return;
          const r = await pool.query<{ emailVerified: boolean }>(`select "emailVerified" from "user" where id = $1`, [
            account.userId,
          ]);
          if (r.rows[0] && !r.rows[0].emailVerified) {
            await pool.query(`delete from account where "userId" = $1 and "providerId" = 'credential'`, [
              account.userId,
            ]);
            await pool.query(`delete from session where "userId" = $1`, [account.userId]);
          }
        },
      },
    },
    user: {
      create: {
        before: async (user) => {
          if (!isEmailAllowed(user.email) && !(await hasValidInvite(await inviteTokenFromCookie()))) {
            throw new APIError("FORBIDDEN", { message: "NOT_ALLOWED" });
          }
        },
        after: async (user) => {
          // Veio por um convite: entra no salão de quem convidou (papel e profissional do convite), sem criar estúdio.
          // O aceite é atômico no banco; se falhar (usado, expirado), a conta recém-criada é desfeita.
          const invite = await inviteTokenFromCookie();
          if (invite) {
            try {
              await pool.query("select accept_team_invite($1, $2)", [hashInviteToken(invite), user.id]);
              (await cookies()).delete(INVITE_COOKIE);
              return;
            } catch (e) {
              const msg = e instanceof Error ? e.message : "";
              const code = /INVITE_(USED|EXPIRED|INVALID)/.exec(msg)?.[0] ?? "INVITE_INVALID";
              await pool.query('delete from "user" where id = $1', [user.id]).catch(() => undefined);
              throw new APIError("FORBIDDEN", { message: code });
            }
          }
          // Primeiro acesso: cria o estúdio do usuário e o vínculo de dono.
          const client = await pool.connect();
          try {
            await client.query("begin");
            const t = await client.query("insert into tenants (name) values ($1) returning id", [
              `Estúdio de ${user.name}`,
            ]);
            await client.query("insert into memberships (user_id, tenant_id, role) values ($1, $2, 'owner')", [
              user.id,
              t.rows[0].id,
            ]);
            await client.query("commit");
            // Aviso no celular do dono do produto (sem nome: o texto passa pela Apple/Google). Nunca derruba o cadastro.
            void alertSignup();
          } catch (e) {
            await client.query("rollback");
            throw e;
          } finally {
            client.release();
          }
        },
      },
    },
  },
  // 2FA só existe para o painel do dono (ADMIN_USER_IDS). Sem sessão, só as rotas de conferir o código do login por
  // senha ficam abertas (quem chega nelas já passou pela senha e tem o cookie de 2FA assinado).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Cadastro por e-mail: com ALLOWED_EMAILS preenchida e e-mail fora dela, avisa na hora (sem isso o Better Auth responderia "confira
      // seu e-mail" e nada chegaria). Não há dado de cliente para proteger aqui.
      if (ctx.path === "/sign-up/email") {
        const email = (ctx.body as { email?: unknown } | undefined)?.email;
        if (!isEmailAllowed(typeof email === "string" ? email : null)) {
          throw new APIError("FORBIDDEN", { message: "NOT_ALLOWED", code: "NOT_ALLOWED" });
        }
        // Senha do cadastro: maiúscula, minúscula, número e caractere especial (mesma regra do formulário)
        const password = (ctx.body as { password?: unknown } | undefined)?.password;
        if (typeof password !== "string" || !isStrongPassword(password)) {
          throw new APIError("BAD_REQUEST", { message: "WEAK_PASSWORD", code: "WEAK_PASSWORD" });
        }
        return;
      }
      // Token de uso único só existe para o login do app da loja (features/native/handoff.ts), chamado pelo servidor.
      // Pela rede essas rotas não existem: o token nunca sai do servidor.
      if (ctx.path.startsWith("/one-time-token/")) {
        if (ctx.request) throw new APIError("NOT_FOUND");
        return;
      }
      if (!ctx.path.startsWith("/two-factor/")) return;
      const session = await getSessionFromCtx(ctx);
      if (session) {
        if (!isPlatformAdmin(session.user.id)) throw new APIError("NOT_FOUND");
        return;
      }
      if (ctx.path !== "/two-factor/verify-totp" && ctx.path !== "/two-factor/verify-backup-code") {
        throw new APIError("UNAUTHORIZED");
      }
    }),
  },
  plugins: [
    // Painel do dono: TOTP no app autenticador + 10 códigos de recuperação. Quem entrou pelo Google não tem senha,
    // por isso allowPasswordless (quem tem senha continua tendo que digitá-la para ativar ou gerar códigos).
    twoFactor({ issuer: "Bubbly Admin", allowPasswordless: true }),
    // Login do Google no app da loja: a sessão do navegador do sistema passa para a WebView (features/native)
    oneTimeToken({ disableClientRequest: true, expiresIn: 3, storeToken: "hashed" }),
    nextCookies(),
  ],
});
