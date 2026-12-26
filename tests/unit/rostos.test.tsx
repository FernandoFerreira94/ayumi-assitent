import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Mascot, type MascotMood } from "@/components/brand/Mascot";
import { rosto } from "@/components/brand/Rostos";
import type { MascotKind } from "@/components/brand/mascots";

const MOODS: MascotMood[] = ["neutral", "happy", "shy", "peek", "thinking", "worried", "wink", "focused", "alert", "sad"];
// useId varia entre renderizações: tira o prefixo para comparar o desenho
const svg = (kind: MascotKind, mood: MascotMood) =>
  renderToStaticMarkup(<Mascot kind={kind} mood={mood} size={200} season={null} />, { identifierPrefix: "t" });

describe("rostos próprios", () => {
  it("mascote sem rosto próprio usa o rosto atual", () => {
    expect(rosto("caramelo", "neutral", "x")).toBeNull();
  });
  it.each(["bolha", "gorila", "mia", "topete"] as const)("%s: desenha as 4 expressões e deixa a senha com o rosto atual", (k) => {
    for (const m of ["neutral", "happy", "wink", "sad"] as const) expect(rosto(k, m, "x")).not.toBeNull();
    for (const m of ["shy", "peek"] as const) expect(rosto(k, m, "x")).toBeNull();
  });
  it.each(["capivara", "papagaio"] as const)("%s: tem rosto próprio nos 10 humores", (k) => {
    for (const m of MOODS) expect(rosto(k, m, "x")).not.toBeNull();
  });
  it.each(["bolha", "gorila", "mia", "topete", "capivara", "papagaio"] as const)("%s: aviso e pensando não viram o rosto neutro", (k) => {
    expect(svg(k, "alert")).not.toBe(svg(k, "neutral"));
    expect(svg(k, "thinking")).not.toBe(svg(k, "neutral"));
  });
});
