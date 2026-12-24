import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GlassSync } from "@/features/glass/GlassSync";
import { glassEnabled } from "@/features/glass/flag";
import { useGlass } from "@/features/glass/useGlass";

const env = { ADMIN_USER_IDS: "dona, socia" };

describe("glassEnabled", () => {
  it("sem LIQUID_GLASS vale só para admin", () => {
    expect(glassEnabled("dona", env)).toBe(true);
    expect(glassEnabled("cliente", env)).toBe(false);
    expect(glassEnabled(null, env)).toBe(false);
  });
  it("off desliga até para admin e all abre para todos", () => {
    expect(glassEnabled("dona", { ...env, LIQUID_GLASS: "off" })).toBe(false);
    expect(glassEnabled("cliente", { ...env, LIQUID_GLASS: "all" })).toBe(true);
    expect(glassEnabled(null, { ...env, LIQUID_GLASS: "all" })).toBe(false);
  });
  it("valor desconhecido vale como vazio", () => {
    expect(glassEnabled("cliente", { ...env, LIQUID_GLASS: "sim" })).toBe(false);
  });
});

it("GlassSync liga e, ao sair da tela, desliga", () => {
  const Probe = () => <p>{useGlass() ? "vidro" : "hoje"}</p>;
  const { rerender } = render(
    <>
      <GlassSync on />
      <Probe />
    </>,
  );
  expect(screen.getByText("vidro")).toBeInTheDocument();
  rerender(
    <>
      <Probe />
    </>,
  );
  expect(screen.getByText("hoje")).toBeInTheDocument();
});
