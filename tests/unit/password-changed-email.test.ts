import { describe, expect, it } from "vitest";
import { passwordChangedEmail } from "@/features/auth/emails";

describe("aviso de senha trocada ou criada", () => {
  it("diz o que mudou, sem link nem botão", () => {
    const changed = passwordChangedEmail("a@x.com", "Ana Lima", "changed");
    const created = passwordChangedEmail("a@x.com", "Ana Lima", "created");
    expect(changed.to).toBe("a@x.com");
    expect(changed.subject).toBe("A senha da sua conta Bubbly mudou");
    expect(created.subject).toBe("Sua conta Bubbly agora tem senha");
    for (const m of [changed, created]) {
      expect(m.text).toContain("Oi, Ana!");
      expect(m.text).toContain("Não foi você? Fale com a gente");
      expect(m.text).not.toMatch(/https?:\/\//);
      expect(m.html).not.toContain("<a ");
    }
  });

  it("escapa o nome no HTML", () => {
    expect(passwordChangedEmail("a@x.com", "<b>x</b>", "changed").html).not.toContain("<b>x</b>");
  });
});
