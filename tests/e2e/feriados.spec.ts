import { expect, test } from "./fixtures";

test("feriado vem como folga, abre em Ajustes e volta pela agenda", async ({ page, context }) => {
  await page.goto("/ajustes/expediente");
  const card = page.getByRole("region", { name: "Feriados" });
  const toggle = card.getByRole("switch", { name: "Folga nos feriados" });
  await expect(toggle).toBeChecked();
  // O salão do teste nasce sem as folgas gravadas: desligar e ligar faz a marcação, como o robô da madrugada
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(card.getByRole("button", { name: /: Folga$/ }).first()).toBeVisible();
  await page.reload();

  const first = card.getByRole("button", { name: /: Folga$/ }).first();
  const name = (await first.getAttribute("aria-label"))!.replace(/: Folga$/, "");
  await first.click();
  await expect(card.getByRole("button", { name: `${name}: Aberto` }).first()).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await card.getByRole("button", { name: `${name}: Aberto` }).first().click();
  await expect(card.getByRole("button", { name: `${name}: Folga` }).first()).toBeEnabled();

  // Na agenda o dia aparece bloqueado, sem "Remover": só abre para atendimento
  const sql = (await import("postgres")).default(process.env.DATABASE_URL!, { max: 1 });
  const cookie = (await context.cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(cookie.value).split(".")[0]!;
  const [row] = await sql`select b.external_uid as date from blocks b
    join memberships m on m.tenant_id = b.tenant_id join session s on s."userId" = m.user_id
    where s.token = ${token} and b.source = 'holiday' and b.reason = ${name} and b.converted_at is null
    order by b.starts_at limit 1`;
  await sql.end();
  await page.goto(`/calendario?d=${row!.date}`);
  const faixa = page.getByRole("button", { name: new RegExp(`${name} · dia todo`) });
  await faixa.click();
  await expect(page.getByRole("button", { name: /^Remover/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Abrir para atendimento" }).click();
  await expect(page.getByText("Dia aberto para atendimento")).toBeVisible();
  await expect(faixa).toHaveCount(0);
});
