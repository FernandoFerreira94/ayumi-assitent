/** "Lembrar meu e-mail" no login: guardado só neste aparelho (nunca a senha; essa fica com o gerenciador de senhas). */
const KEY = "bubbly:email-lembrado";

export function readRememberedEmail(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** Marcado: guarda o e-mail; desmarcado: esquece. Sem armazenamento (aba privada) simplesmente não lembra. */
export function saveRememberedEmail(email: string, remember: boolean) {
  try {
    if (remember) localStorage.setItem(KEY, email);
    else localStorage.removeItem(KEY);
  } catch {
    // sem armazenamento: segue sem lembrar
  }
}
