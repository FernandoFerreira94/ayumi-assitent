// tests/unit/connections.test.tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConnectionTiles } from "@/components/nav/ConnectionTiles";
import { connectionItems, connectionsDown, downSentence } from "@/components/nav/connections";

const allOn = { whatsapp: "open" as const, calendar: true, push: "on" as const, location: true };

describe("connectionItems", () => {
  it("tudo ligado: 4 conexões ok, nenhuma desligada", () => {
    const items = connectionItems(allOn);
    expect(items.map((i) => i.key)).toEqual(["whatsapp", "calendario", "notificacao", "localizacao"]);
    expect(items.every((i) => i.ok === true)).toBe(true);
    expect(connectionsDown(items)).toBe(0);
    expect(downSentence(items)).toBe("");
  });

  it("WhatsApp só é ✓ quando está aberto; sem resposta também é ✕", () => {
    expect(connectionItems({ ...allOn, whatsapp: "other" })[0]!.ok).toBe(false);
    expect(connectionItems({ ...allOn, whatsapp: "unavailable" })[0]!.ok).toBe(false);
  });

  it("notificação: verificando não conta; bloqueada, desligada e sem suporte são ✕", () => {
    expect(connectionItems({ ...allOn, push: "checking" })[2]!.ok).toBeNull();
    expect(connectionsDown(connectionItems({ ...allOn, push: "checking" }))).toBe(0);
    for (const push of ["denied", "off", "unsupported"] as const) {
      expect(connectionItems({ ...allOn, push })[2]!.ok).toBe(false);
    }
  });

  it("conta e nomeia só as obrigatórias; calendário e localização são opcionais", () => {
    const items = connectionItems({ ...allOn, whatsapp: "other", push: "off", location: false, calendar: false });
    expect(connectionsDown(items)).toBe(2);
    expect(downSentence(items)).toBe("WhatsApp e Notificação desligados");
    expect(downSentence(connectionItems({ ...allOn, calendar: false }))).toBe("");
  });

  it("localização é só a do aparelho: leva sempre ao mesmo lugar (o endereço fica em Estabelecimento)", () => {
    const local = connectionItems({ ...allOn, location: false })[3]!;
    expect(local.ok).toBe(false);
    expect(local.href).toBe("/ajustes/notificacoes#localizacao");
  });

  it("cada conexão leva à sua seção de Ajustes", () => {
    const hrefs = connectionItems(allOn).map((i) => i.href);
    expect(hrefs).toEqual([
      "/ajustes/whatsapp",
      "/ajustes/calendarios",
      "/ajustes/notificacoes#avisos-celular",
      "/ajustes/notificacoes#localizacao",
    ]);
  });
});

describe("ConnectionTiles", () => {
  it("mostra o estado de cada ícone em texto escondido, sem texto à vista e sem aria-label", () => {
    const items = connectionItems({ ...allOn, whatsapp: "other", push: "checking" });
    const { container } = render(<ConnectionTiles items={items} />);
    expect(screen.getByRole("link", { name: "WhatsApp, desligado" })).toHaveAttribute("href", "/ajustes/whatsapp");
    expect(screen.getByRole("link", { name: "Calendário, ligado" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Notificação, verificando" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-state=ligado]")).toHaveLength(2);
    expect(container.querySelectorAll("[data-state=desligado]")).toHaveLength(1);
    // Nenhum texto à vista: tudo o que existe de texto é o escondido (sr-only)
    const visible = [...container.querySelectorAll("a")].map((a) => a.querySelector(":scope > span:not(.sr-only)")?.textContent ?? "");
    expect(visible.join("")).toBe("");
    // Nome acessível não é aria-label: não pode casar com getByLabel("WhatsApp") do campo de telefone
    expect(container.querySelector("[aria-label]")).toBeNull();
  });
});
