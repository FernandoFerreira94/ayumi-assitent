import AxeBuilder from "@axe-core/playwright";
import postgres from "postgres";
import { expect, test } from "./fixtures";

test("abrir chamado, ver o número, responder, fechar e reabrir a folha pelo link", async ({ page }) => {
  await page.goto("/ajustes/suporte");
  await expect(page.getByRole("heading", { level: 1, name: "Ajuda e suporte" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Seus chamados" })).toHaveCount(0);

  const sheet = page.getByRole("dialog");
  // Antes da hidratação o botão não abre: repete até a folha aparecer
  await expect(async () => {
    await page.getByRole("button", { name: "Abrir chamado" }).click({ timeout: 1000 });
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  await sheet.getByLabel("Conte o que aconteceu ou o que você precisa").fill("Os lembretes não saíram hoje");
  await sheet.getByRole("button", { name: "Enviar chamado" }).click();

  await expect(page).toHaveURL(/\?chamado=\d+$/);
  const number = new URL(page.url()).searchParams.get("chamado")!;
  await expect(sheet.getByText(`Chamado #${number} · Aberto`)).toBeVisible();
  await expect(sheet.getByText(/Recebemos o chamado/)).toBeVisible();

  await sheet.getByLabel(`Mensagem no chamado #${number}`).fill("Foi desde as 9h");
  await sheet.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(sheet.getByText("Foi desde as 9h")).toBeVisible();
  await expect(sheet.getByText("Enviando…")).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/ajustes\/suporte$/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("link", { name: new RegExp(`#${number}`) }).click();
  await expect(sheet.getByText("Foi desde as 9h")).toBeVisible();

  // Equipe conclui com nota (por SQL; o Admin está em admin.spec.ts): o cliente vê a nota e pode reabrir
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const teamSays = (kind: "resolve" | "ask", body: string) => sql`
    insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind)
    select id, tenant_id, 'team', ${body}, ${kind} from support_tickets where number = ${number}`;
  await teamSays("resolve", "Os lembretes já voltaram a sair.");
  await sql`update support_tickets set status = 'resolved', waiting_since = null, resolved_at = now()
    where number = ${number}`;
  await page.goto(`/ajustes/suporte?chamado=${number}`);
  await expect(sheet.getByText(`Chamado #${number} · Concluído`)).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Chamado concluído" })).toBeVisible();
  await expect(sheet.getByText("Os lembretes já voltaram a sair.")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Deu certo" })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Ainda preciso de ajuda" }).click();
  await sheet.getByLabel(`Mensagem no chamado #${number}`).fill("Ainda não saiu");
  await sheet.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(sheet.getByText(`Chamado #${number} · Aberto`)).toBeVisible();

  // A equipe pergunta: o alerta fica no Painel até a resposta, mesmo depois de lido
  await teamSays("ask", "Em qual horário?");
  await sql`update support_tickets set status = 'waiting', waiting_since = null, status_changed_at = now()
    where number = ${number}`;
  await sql.end();
  const alert = page.getByText("A equipe espera sua resposta");
  await page.goto("/agenda");
  await expect(alert).toBeVisible();
  await page.getByRole("link", { name: "Responder" }).click();
  await expect(sheet.getByText("Em qual horário?")).toBeVisible();
  await page.goto("/agenda");
  await expect(alert).toBeVisible();
  await page.getByRole("link", { name: "Responder" }).click();
  await sheet.getByLabel(`Mensagem no chamado #${number}`).fill("Às 9h");
  await sheet.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(sheet.getByText(`Chamado #${number} · Aberto`)).toBeVisible();
  await page.goto("/agenda");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(alert).toHaveCount(0);
});
