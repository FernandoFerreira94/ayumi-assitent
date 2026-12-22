// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { isSystemEcho, markSystem, withSystemMark } from "@/features/support/messaging";
import type { MessagingPort } from "@/features/messaging/port";

const basePort = (): MessagingPort & { sendVideo: ReturnType<typeof vi.fn>; sendImage: ReturnType<typeof vi.fn> } => ({
  sendText: vi.fn().mockResolvedValue({ id: "1" }),
  sendNotice: vi.fn().mockResolvedValue({ id: "2" }),
  sendVideo: vi.fn().mockResolvedValue({ id: "3" }),
  sendImage: vi.fn().mockResolvedValue({ id: "4" }),
});

describe("marca do sistema", () => {
  it("reconhece o eco mesmo com a marca no fim ou já cortada", () => {
    expect(isSystemEcho(markSystem("oi"))).toBe(true);
    expect(isSystemEcho(markSystem("oi").trim())).toBe(true);
    expect(isSystemEcho("oi")).toBe(false);
  });

  it("marca texto, aviso e legendas", async () => {
    const port = basePort();
    const marked = withSystemMark(port);
    await marked.sendText("+55", "oi");
    expect(port.sendText).toHaveBeenCalledWith("+55", "oi\u2063");
    await marked.sendNotice("+55", { kind: "reminder_first", vars: {}, text: "aviso" } as never);
    expect(port.sendNotice).toHaveBeenCalledWith("+55", expect.objectContaining({ text: "aviso\u2063" }));
    await marked.sendVideo!("+55", "https://v", "legenda");
    expect(port.sendVideo).toHaveBeenCalledWith("+55", "https://v", "legenda\u2063");
    await marked.sendImage!("+55", "b64", "foto");
    expect(port.sendImage).toHaveBeenCalledWith("+55", "b64", "foto\u2063");
  });

  it("porto sem vídeo segue sem vídeo", () => {
    const { sendText, sendNotice } = basePort();
    const marked = withSystemMark({ sendText, sendNotice });
    expect(marked.sendVideo).toBeUndefined();
    expect(marked.sendImage).toBeUndefined();
  });
});

describe("guarda: só o porto do suporte envia pelo número de suporte", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : [];
    });

  it("messagingForInstance(SUPPORT_INSTANCE) só aparece em support/messaging.ts", () => {
    const offenders = walk("src")
      .filter((f) => !f.replace(/\\/g, "/").endsWith("src/features/support/messaging.ts"))
      .filter((f) => /messagingForInstance\(\s*SUPPORT_INSTANCE\s*\)/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  }, 30_000); // lê o src inteiro: com a suíte em paralelo passa dos 5 s padrão
});
