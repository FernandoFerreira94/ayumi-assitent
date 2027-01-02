import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DUET_COOKIE } from "@/features/duet/aparelho";
import { DuetSync } from "@/features/duet/DuetSync";
import { duetEnabled } from "@/features/duet/flag";

const admin = { ADMIN_USER_IDS: "dona, outra" };

describe("quem vê a casca do Duet", () => {
  it("sem a variável, só as contas da plataforma", () => {
    expect(duetEnabled("dona", admin)).toBe(true);
    expect(duetEnabled("cliente", admin)).toBe(false);
    expect(duetEnabled("dona", {})).toBe(false);
  });

  it("off desliga, on libera, lista vale só para quem está nela", () => {
    expect(duetEnabled("dona", { ...admin, DUET: "off" })).toBe(false);
    expect(duetEnabled("cliente", { ...admin, DUET: "on" })).toBe(true);
    expect(duetEnabled("cliente", { ...admin, DUET: "x, cliente" })).toBe(true);
    expect(duetEnabled("dona", { ...admin, DUET: "x, cliente" })).toBe(false);
    expect(duetEnabled(null, { DUET: "on" })).toBe(false);
  });
});

describe("DuetSync", () => {
  afterEach(() => {
    document.cookie = `${DUET_COOKIE}=; max-age=0; path=/`;
  });

  it("leva a decisão para o aparelho e desfaz quando desliga", () => {
    const { rerender } = render(<DuetSync on />);
    expect(document.documentElement).toHaveAttribute("data-duet");
    expect(document.cookie).toContain(`${DUET_COOKIE}=1`);
    rerender(<DuetSync on={false} />);
    expect(document.documentElement).not.toHaveAttribute("data-duet");
    expect(document.cookie).not.toContain(DUET_COOKIE);
  });
});
