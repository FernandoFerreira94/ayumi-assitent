import { expect, type Locator, type Page } from "@playwright/test";

/** Escolhe um horário HH:MM no campo do tema atual (`<select>`) ou no do Liquid Glass (roleta, solta na tela ou atrás do botão do campo). */
export async function escolheHora(em: Page | Locator, rotulo: string, hora: string) {
  const select = em.getByRole("combobox", { name: new RegExp(`^${rotulo}\\b`) }).and(em.locator("select"));
  const botao = em.getByRole("button", { name: new RegExp(`^${rotulo}: `) });
  const roleta = em.getByRole("group", { name: rotulo, exact: true });
  await expect(select.or(botao).or(roleta).first()).toBeVisible();
  if (await select.count()) return void (await select.selectOption(hora));
  const noBotao = (await botao.count()) > 0;
  if (noBotao) await botao.click();
  const partes = roleta.getByRole("spinbutton");
  await expect(partes).toHaveCount(2);
  for (const [i, n] of hora.split(":").entries()) {
    await partes.nth(i).focus();
    await em.locator(":focus").pressSequentially(n);
  }
  if (!noBotao) return;
  await em.getByRole("button", { name: "Pronto", exact: true }).click();
  await expect(roleta).toHaveCount(0);
  await expect(em.getByRole("button", { name: new RegExp(`^${rotulo}: ${hora}`) })).toBeVisible();
}
