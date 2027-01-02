// @vitest-environment node
import { readFileSync } from "node:fs";
// @ts-expect-error o jsdom não traz tipos
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";

const HTML = readFileSync("public/offline.html", "utf8");

/** A página parada roda sozinha: o idioma vem do cookie, sem React e sem internet. */
function abrir(cookie: string) {
  const agora = Date.now();
  const dom = new JSDOM(HTML, {
    url: "https://app.bubbly.app.br/",
    runScripts: "dangerously",
    beforeParse(w: Window) {
      if (cookie) w.document.cookie = cookie;
      w.localStorage.setItem(
        "bubbly:agenda-offline",
        JSON.stringify({ agenda: { vistoEm: agora, dias: [{ de: agora - 1000, ate: agora + 3_600_000, itens: [] }] } }),
      );
    },
  });
  return dom.window.document;
}

describe("tela sem internet no idioma da pessoa", () => {
  it("es: título da aba, textos fixos, dia e botão em espanhol", () => {
    const doc = abrir("bubbly_lang=es");
    expect(doc.documentElement.lang).toBe("es");
    expect(doc.title).toBe("Sin conexión · Bubbly");
    expect(doc.querySelector("#copy h1")!.textContent).toBe("Tu agenda");
    expect(doc.querySelector("h2")!.textContent).toMatch(/^Hoy, /);
    expect(doc.querySelector(".none")!.textContent).toBe("Ninguna cita.");
    expect(doc.querySelector(".when")!.textContent).toMatch(/^Copia guardada hoy a las /);
    expect(doc.querySelector("#retry")!.textContent).toBe("Intentar de nuevo");
  });

  it("en: o mesmo em inglês", () => {
    const doc = abrir("bubbly_lang=en");
    expect(doc.querySelector("#empty h1")!.textContent).toBe("You're offline");
    expect(doc.querySelector("h2")!.textContent).toMatch(/^Today, /);
  });

  it("sem cookie: continua em português", () => {
    const doc = abrir("");
    expect(doc.documentElement.lang).toBe("pt-BR");
    expect(doc.querySelector("#copy h1")!.textContent).toBe("Sua agenda");
    expect(doc.querySelector("h2")!.textContent).toMatch(/^Hoje, /);
  });
});
