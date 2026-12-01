/**
 * Lista de e-mails autorizados a criar conta. Desde 01/12/2026 o cadastro é público: variável ausente ou vazia
 * = qualquer e-mail entra. Preencher ALLOWED_EMAILS volta a fechar o cadastro só para a lista (freio de emergência).
 */
export function parseAllowedEmails(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isEmailAllowed(email: string | null | undefined, raw = process.env.ALLOWED_EMAILS): boolean {
  if (!email) return false;
  const list = parseAllowedEmails(raw);
  return list.size === 0 || list.has(email.trim().toLowerCase());
}
