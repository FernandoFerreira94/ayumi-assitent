import { describe, expect, it, vi } from "vitest";
import { signupAlert } from "@/features/admin/alerts-text";
import { sendNtfy } from "@/features/admin/ntfy";

describe("aviso do dono pelo ntfy", () => {
  it("sem tópico configurado não manda nada", async () => {
    const f = vi.fn();
    expect(await sendNtfy(signupAlert(), undefined, f)).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it("manda o texto do push para o tópico, com link para o painel", async () => {
    const f = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    expect(await sendNtfy(signupAlert(), "https://ntfy.sh/topico", f)).toBe(true);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://ntfy.sh/topico");
    expect(init.body).toBe(signupAlert().body);
    expect(init.headers.Title).toBe("Bubbly Admin");
    expect(init.headers.Click).toBe("https://app.bubbly.app.br/admin/uso");
  });

  it("falha de rede não derruba quem chamou", async () => {
    const f = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await sendNtfy(signupAlert(), "https://ntfy.sh/topico", f)).toBe(false);
  });
});
