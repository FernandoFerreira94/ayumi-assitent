import { describe, expect, it } from "vitest";
import { existingAccountEmail, VERIFY_LINK_HOURS, verifyEmailEmail, welcomeEmail } from "@/features/auth/emails";
import { redactUrl } from "@/lib/log";

const url = "https://app.bubbly.app.br/api/auth/verify-email?token=eyJhbGciOi.abc.def&callbackURL=%2Flogin%3Fconfirmado%3D1";

describe("e-mail de confirmar cadastro", () => {
  it("traz o link no botão e em texto, com o prazo", () => {
    const m = verifyEmailEmail("ana@x.com", "Ana Souza", url);
    expect(m.to).toBe("ana@x.com");
    expect(m.subject).toContain("Confirme");
    expect(m.text).toContain(url);
    expect(m.text).toContain("Oi, Ana!");
    expect(m.text).toContain(`${VERIFY_LINK_HOURS} horas`);
    expect(m.html).toContain(url.replace(/&/g, "&amp;"));
    expect(m.html).toContain("Confirmar e-mail");
  });

  it("escapa o nome no HTML", () => {
    expect(verifyEmailEmail("a@x.com", "<img src=x onerror=1>", url).html).not.toContain("<img");
  });

  it("o token do link não vai para log", () => {
    expect(redactUrl(url)).not.toContain("eyJhbGciOi");
  });
});

describe("e-mail de quem já tem conta", () => {
  it("explica como entrar e aponta para o login, sem link que mude a conta", () => {
    const m = existingAccountEmail("ana@x.com", "Ana", "https://app.bubbly.app.br/");
    expect(m.text).toContain("já tem conta");
    expect(m.text).toContain("https://app.bubbly.app.br/login");
    expect(m.html).toContain("Esqueci minha senha");
    expect(m.html).not.toContain("token");
  });
});

describe("e-mail de boas-vindas", () => {
  const m = welcomeEmail("carla@x.com", "Carla Mendes", "+5512992184940");

  it("tem assunto, saudação, texto, botão e links fixos", () => {
    expect(m.to).toBe("carla@x.com");
    expect(m.subject).toBe("Boas-vindas à Bubbly");
    for (const body of [m.text, m.html]) {
      expect(body).toContain("Oi, Carla!");
      expect(body).toContain(
        "Sua conta na Bubbly está pronta. Agora é só cadastrar seus serviços e marcar o primeiro horário.",
      );
      expect(body).toContain("https://bubbly.app.br");
      expect(body).toContain("https://wa.me/5512992184940");
      expect(body).toContain("(12) 99218-4940");
      expect(body).toContain("suporte@bubbly.app.br");
    }
    expect(m.html).toContain("Abrir a Bubbly");
  });

  it("escapa o nome no HTML", () => {
    expect(welcomeEmail("a@x.com", "<b>Ana</b>", "+5512992184940").html).not.toContain("<b>Ana");
  });
});
