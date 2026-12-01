/**
 * Oferece salvar e-mail e senha no gerenciador de senhas depois que o login deu certo.
 *
 * - Chrome/Edge (PC e Android) e Android com Google: `PasswordCredential` abre o "Salvar senha?" na hora.
 * - Safari, iPhone (PWA) e Firefox não têm essa API: salvam sozinhos pelo `autocomplete`
 *   (username + current-password) quando a página navega depois do envio.
 * Nunca quebra o login: sem API, com erro ou demorando, só segue.
 */
type PasswordCredentialCtor = new (data: { id: string; password: string; name?: string }) => Credential;

const MAX_WAIT_MS = 1500;

export async function offerToSavePassword(email: string, password: string): Promise<boolean> {
  if (typeof window === "undefined" || !email || !password) return false;
  const Ctor = (window as unknown as { PasswordCredential?: PasswordCredentialCtor }).PasswordCredential;
  if (!Ctor || !navigator.credentials?.store) return false;
  try {
    const saved = navigator.credentials.store(new Ctor({ id: email, password, name: email })).then(() => true);
    const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), MAX_WAIT_MS));
    return await Promise.race([saved, timeout]);
  } catch {
    return false;
  }
}
