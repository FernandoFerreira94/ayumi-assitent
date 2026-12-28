import postgres from "postgres";
import { expect, test } from "./fixtures";
import { entrarComo, salaoComBia } from "./salao";

test("cadastra cliente, avisa duplicado e busca", async ({ page }) => {
  await page.goto("/clientes");
  await expect(page.getByText("Nenhum cliente ainda")).toBeVisible();

  const cadastrar = async (nome: string, tel: string) => {
    await page.getByRole("button", { name: "Novo cliente" }).click();
    await page.getByLabel("Nome").fill(nome);
    await page.getByLabel("WhatsApp").fill(tel);
    await page.getByRole("button", { name: "Salvar" }).click();
  };

  await cadastrar("Maria Silva", "11987654321");
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
  await expect(page.getByText("Maria Silva")).toBeVisible();
  await expect(page.getByText("(11) 98765-4321")).toBeVisible();
  // Total do salão em destaque no topo
  await expect(page.getByTestId("client-count")).toHaveText("1 cliente no total");
  // Agrupada por letra, como os Contatos do iPhone
  await expect(page.getByRole("heading", { name: "M", exact: true })).toBeVisible();

  await cadastrar("Outra Pessoa", "11987654321");
  await expect(page.getByRole("alert").filter({ hasText: "Este número já é de outro cliente" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Busca enquanto digita, sem Enter
  const busca = page.getByRole("searchbox", { name: "Buscar cliente" });
  await busca.fill("zzz");
  await expect(page.getByText("Ninguém encontrada")).toBeVisible();
  await busca.fill("mar");
  await expect(page.getByText("Maria Silva")).toBeVisible();
  await expect(page.getByTestId("client-count")).toHaveText("1 de 1 cliente");
  await expect(page).toHaveURL(/\?q=mar$/);
});

test("tocar no nome abre o cartão da cliente com histórico e ações", async ({ page }) => {
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Bia Souza");
  await page.getByLabel("WhatsApp").fill("11912345678");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();

  const cartao = page.getByRole("dialog", { name: "Bia Souza" });
  // Antes da hidratação o toque não abre a folha: repete até abrir
  await expect(async () => {
    await page.getByRole("button", { name: /^Bia Souza/ }).click({ timeout: 1000 });
    await expect(cartao).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(cartao.getByText("Nenhum marcado")).toBeVisible();
  await expect(cartao.getByText("visitas")).toBeVisible();
  await expect(cartao.getByRole("button", { name: "Agendar" })).toBeVisible();
  await cartao.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByRole("dialog", { name: "Editar cliente" })).toBeVisible();
});

test("deslizar o cliente: à direita Editar e Agendar, à esquerda Excluir com confirmação", async ({ page }) => {
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Bia Souza");
  await page.getByLabel("WhatsApp").fill("11912345679");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();

  const linha = page.getByRole("listitem").filter({ hasText: "Bia Souza" });
  const nome = linha.getByRole("button", { name: /^Bia Souza/ });
  await expect(linha.getByTestId("edge-edit")).toBeVisible();
  await expect(linha.getByTestId("edge-delete")).toBeVisible();
  // Espera a folha do cadastro sair: ela ficaria por cima do gesto
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const deslizar = async (dx: number) => {
    const b = (await nome.boundingBox())!;
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 6 });
    await page.mouse.up();
  };
  const shots = process.env.SHOTS_DIR;

  if (shots) await page.screenshot({ path: `${shots}/1-fechado.png` });
  await deslizar(130);
  await expect(linha.getByRole("button", { name: "Agendar", exact: true })).toBeInViewport({ ratio: 1 });
  if (shots) await page.screenshot({ path: `${shots}/2-direita.png` });
  await linha.getByRole("button", { name: "Editar", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Editar cliente" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await deslizar(-70);
  if (shots) await page.screenshot({ path: `${shots}/3-esquerda.png` });
  await linha.getByRole("button", { name: "Excluir", exact: true }).click();
  const confirma = page.getByRole("dialog", { name: "Excluir Bia Souza?" });
  await expect(confirma).toBeVisible();
  // Cancelar não apaga nada
  await confirma.getByRole("button", { name: "Cancelar" }).click();
  await expect(confirma).toHaveCount(0);
  await expect(nome).toBeVisible();
});

test("o sino abre um diálogo no meio da tela e, sem respostas de clientes, fica em dia", async ({ page }) => {
  // O convite de instalar surge em 1,2 s bem em cima do sino e, com o mouse parado nele, não some: tira da frente
  await page.addInitScript(() =>
    localStorage.setItem(
      "mimo:install-nudge",
      new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()),
    ),
  );
  await page.goto("/agenda");
  const dialog = page.getByRole("dialog", { name: "Notificações" });
  // Antes da hidratação o toque não abre o diálogo: repete até abrir
  await expect(async () => {
    await page.getByRole("button", { name: /^Notificações/ }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  // O sino só avisa confirmou, cancelar, remarcar, não respondeu e WhatsApp caído: conta nova não tem nada
  await expect(dialog.getByText("Tudo em dia por aqui.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Marcar todas como lidas" })).toHaveCount(0);
});

test("Selecionar: escolhe várias, confirma e exclui em lote", async ({ page }) => {
  await page.goto("/clientes");
  for (const [nome, tel] of [
    ["Ana Lima", "11911110001"],
    ["Bruna Reis", "11911110002"],
    ["Carla Dias", "11911110003"],
  ]) {
    await page.getByRole("button", { name: "Novo cliente" }).click();
    await page.getByLabel("Nome").fill(nome);
    await page.getByLabel("WhatsApp").fill(tel);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Cliente cadastrado").first()).toBeVisible();
  }

  await page.getByTestId("select-toggle").click();
  await page.getByRole("checkbox", { name: /Ana Lima/ }).click();
  await page.getByRole("checkbox", { name: /Bruna Reis/ }).click();
  await expect(page.getByTestId("select-count")).toHaveText("2 selecionadas");
  await page.getByRole("button", { name: "Selecionar todas (3)" }).click();
  await expect(page.getByTestId("select-count")).toHaveText("3 selecionadas");
  await page.getByRole("button", { name: "Limpar" }).click();
  await page.getByRole("checkbox", { name: /Ana Lima/ }).click();
  await page.getByRole("checkbox", { name: /Carla Dias/ }).click();

  await page.getByRole("toolbar").getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByRole("heading", { name: "Excluir 2 clientes?" })).toBeVisible();
  await expect(page.getByTestId("bulk-preview")).toContainText("saem de vez");
  await expect(page.getByText("Não dá para desfazer.")).toBeVisible();
  await page.getByTestId("bulk-confirm").click();

  await expect(page.getByText("2 clientes excluídos")).toBeVisible();
  await expect(page.getByText("Bruna Reis")).toBeVisible();
  await expect(page.getByText("Ana Lima")).toHaveCount(0);
  await expect(page.getByTestId("client-count")).toHaveText("1 cliente no total");
  // saiu do modo seleção
  await expect(page.getByTestId("select-toggle")).toHaveText("Selecionar");
});

test("cadastra cliente sem telefone (Instagram) e mostra Sem WhatsApp na ficha e na conversa", async ({ page }) => {
  // Prints para o PR (SHOTS_DIR): sem o convite de instalar por cima
  const shots = process.env.SHOTS_DIR;
  if (shots)
    await page.addInitScript(() =>
      localStorage.setItem(
        "mimo:install-nudge",
        new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()),
      ),
    );
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const folha = page.getByRole("dialog", { name: "Novo cliente" });
  await folha.getByLabel("Nome").fill("Luana Reis");
  await folha.getByLabel("Instagram").fill("@Luana.Nails");
  await expect(folha.getByText("Sem número, ele não recebe confirmação nem lembretes")).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/celular-1-cadastro.png` });
  await folha.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
  await expect(page.getByText("@luana.nails")).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/celular-2-lista.png` });

  const cartao = page.getByRole("dialog", { name: "Luana Reis" });
  await expect(async () => {
    await page.getByRole("button", { name: /^Luana Reis/ }).click({ timeout: 1000 });
    await expect(cartao).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(cartao.getByText("Sem WhatsApp")).toBeVisible();
  await expect(cartao.getByRole("link", { name: "@luana.nails" })).toHaveAttribute("href", "https://instagram.com/luana.nails");
  if (shots) await page.screenshot({ path: `${shots}/celular-3-ficha.png` });

  await cartao.getByRole("button", { name: "Conversar" }).click();
  const conversa = page.getByRole("dialog", { name: "Luana Reis" }).last();
  await expect(conversa.getByText("Sem WhatsApp. Adicione o telefone na ficha")).toBeVisible();
  await expect(conversa.getByRole("textbox", { name: /Mensagem para/ })).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/celular-4-conversa.png` });

  if (shots) {
    // Desktop: ficha ao lado da lista e a folha de cadastro
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/clientes");
    await expect(async () => {
      await page.getByRole("button", { name: /^Luana Reis/ }).click({ timeout: 1000 });
      await expect(page.getByRole("link", { name: "@luana.nails" }).first()).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.screenshot({ path: `${shots}/desktop-1-ficha.png` });
    await page.getByRole("button", { name: "Novo cliente" }).click();
    await page.getByRole("dialog", { name: "Novo cliente" }).getByLabel("Nome").fill("Rafa Lima");
    await page.screenshot({ path: `${shots}/desktop-2-cadastro.png` });
  }
});

test("aniversário de hoje: chip no Painel, parabéns pronto (sem enviar) e apagar o aniversário", async ({ page }) => {
  // dd/mm de hoje no horário de Brasília
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  await page.goto("/agenda");
  await expect(page.getByRole("button", { name: /Hoje: Cora/ })).toHaveCount(0);

  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Cora Dias");
  await page.getByLabel("WhatsApp").fill("11987650001");
  await page.getByLabel("Aniversário").fill(hoje.replace("/", ""));
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();

  await page.goto("/agenda");
  await page.getByRole("button", { name: /Hoje: Cora/ }).click();
  await page.getByRole("button", { name: "Mandar parabéns para Cora" }).click();
  const conversa = page.getByRole("dialog", { name: "Cora Dias" }).last();
  await expect(conversa.getByRole("textbox", { name: /Mensagem para/ })).toHaveValue(/Feliz aniversário, Cora!/);
  await page.keyboard.press("Escape");

  // Apagar o campo na edição tira o aniversário: o chip some
  await page.goto("/clientes");
  await page.getByRole("button", { name: /^Cora Dias/ }).click();
  const cartao = page.getByRole("dialog", { name: "Cora Dias" });
  await expect(cartao.getByText(`🎂 ${hoje}`)).toBeVisible();
  await cartao.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Aniversário").fill("");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente atualizado")).toBeVisible();
  await page.goto("/agenda");
  await expect(page.getByRole("button", { name: /Hoje: Cora/ })).toHaveCount(0);
});

test("dona vê quem atende, filtra por profissional e a profissional não vê o filtro", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid, bia } = await salaoComBia(page, sql, "08");
  const [{ id: dona, display_name: donaNome }] =
    await sql`select id, display_name from professionals where id = default_professional_id(${tid})`;
  // A cliente da Dona também já foi atendida pela Bia
  const [{ id: cli }] = await sql`select id from clients where tenant_id = ${tid} and name = 'Cliente da Dona'`;
  const [{ id: svc }] = await sql`select id from services where tenant_id = ${tid} limit 1`;
  await sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
    values (${tid}, ${cli}, ${svc}, ${bia}, now() - interval '3 days', now() - interval '3 days' + interval '50 minutes', 8000, 'done')`;

  await page.goto("/clientes");
  const linha = page.getByRole("listitem").filter({ hasText: "Cliente da Dona" });
  await expect(linha).toContainText(`Bia e ${String(donaNome).split(" ")[0]}`);
  const filtro = page.getByRole("navigation", { name: "Filtrar por profissional" });
  await filtro.getByRole("link", { name: nome }).click();
  await expect(page).toHaveURL(new RegExp(`p=${bia}`));
  await expect(page.getByTestId("client-count")).toHaveText("2 de 2 clientes");
  await filtro.getByRole("link", { name: String(donaNome) }).click();
  await expect(page).toHaveURL(new RegExp(`p=${dona}`));
  await expect(page.getByTestId("client-count")).toHaveText("1 de 2 clientes");

  // A ficha ao lado mostra quem atende
  await page.getByRole("button", { name: /Cliente da Dona/ }).first().click();
  const ficha = page.getByRole("region", { name: "Quem atende" });
  await expect(ficha.getByRole("listitem").filter({ hasText: "Bia" })).toContainText("1 atend.");

  // Com um filtro de cima ligado, o avatar escolhido continua na URL
  await page.goto(`/clientes?f=fieis&p=${bia}`);
  await expect(filtro.getByRole("link", { name: "Todas" })).toHaveAttribute("href", "/clientes?f=fieis");

  const ctx = await entrarComo(browser, sql, tid, "professional", bia, nome);
  const dela = await ctx.newPage();
  await dela.goto("/clientes");
  await expect(dela.getByText("Cliente da Bia")).toBeVisible();
  await expect(dela.getByRole("navigation", { name: "Filtrar por profissional" })).toHaveCount(0);
  await ctx.close();
  await sql.end();
});
