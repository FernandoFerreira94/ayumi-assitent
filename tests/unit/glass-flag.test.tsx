import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GlassSync } from "@/features/glass/GlassSync";
import { glassEnabled, glassForVisitors, glassPreview } from "@/features/glass/flag";
import { useGlass, useGlassPreview } from "@/features/glass/useGlass";

const env = { ADMIN_USER_IDS: "dona, socia" };

describe("chave do vidro", () => {
  it("vale para qualquer conta logada e para quem visita", () => {
    expect(glassEnabled("cliente", env)).toBe(true);
    expect(glassEnabled(null, env)).toBe(false);
    expect(glassForVisitors(env)).toBe(true);
  });
  it("LIQUID_GLASS=off desliga para todos", () => {
    const off = { ...env, LIQUID_GLASS: "off" };
    expect(glassEnabled("dona", off)).toBe(false);
    expect(glassForVisitors(off)).toBe(false);
    expect(glassPreview("dona", off)).toBe(false);
  });
  it("admin volta à liberação só da conta WebCode", () => {
    const so = { ...env, LIQUID_GLASS: "admin" };
    expect(glassEnabled("dona", so)).toBe(true);
    expect(glassEnabled("cliente", so)).toBe(false);
    expect(glassForVisitors(so)).toBe(false);
  });
  it("o que ainda não foi aprovado fica só na conta WebCode", () => {
    expect(glassPreview("dona", env)).toBe(true);
    expect(glassPreview("cliente", env)).toBe(false);
    expect(glassPreview(null, env)).toBe(false);
  });
});

it("GlassSync liga a prévia só quando pedida", () => {
  const Probe = () => <p>{useGlassPreview() ? "prévia" : "aprovado"}</p>;
  const { rerender } = render(
    <>
      <GlassSync on />
      <Probe />
    </>,
  );
  expect(screen.getByText("aprovado")).toBeInTheDocument();
  rerender(
    <>
      <GlassSync on preview />
      <Probe />
    </>,
  );
  expect(screen.getByText("prévia")).toBeInTheDocument();
  expect(document.documentElement).toHaveAttribute("data-vidro-previa");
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
