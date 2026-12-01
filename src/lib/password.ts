/** Regras de senha compartilhadas entre o formulário (feedback ao vivo) e o servidor (zod). */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/**
 * Estado do par "senha + repita a senha" enquanto a pessoa digita.
 * - `idle`: ainda não começou a repetir (sem aviso, para não acusar erro cedo demais).
 * - `mismatch`: as duas são diferentes.
 * - `short`: iguais, mas abaixo do mínimo.
 * - `ok`: iguais e válidas; só aqui o botão libera.
 */
export type PasswordPairState = "idle" | "mismatch" | "short" | "ok";

export function passwordPairState(password: string, confirm: string): PasswordPairState {
  if (!confirm) return "idle";
  if (password !== confirm) return "mismatch";
  if (password.length < PASSWORD_MIN) return "short";
  return "ok";
}

/** O que a senha nova do cadastro precisa ter (mostrado ao vivo no formulário e conferido no servidor). */
export const PASSWORD_RULES = [
  { key: "length", label: `Pelo menos ${PASSWORD_MIN} caracteres`, test: (v: string) => v.length >= PASSWORD_MIN },
  { key: "upper", label: "Uma letra maiúscula", test: (v: string) => /\p{Lu}/u.test(v) },
  { key: "lower", label: "Uma letra minúscula", test: (v: string) => /\p{Ll}/u.test(v) },
  { key: "digit", label: "Um número", test: (v: string) => /\p{N}/u.test(v) },
  { key: "special", label: "Um símbolo (!@#$)", test: (v: string) => /[^\p{L}\p{N}\s]/u.test(v) },
] as const;

/** Regras que a senha ainda não cumpre (lista vazia = senha aceita). */
export function missingPasswordRules(v: string) {
  return PASSWORD_RULES.filter((r) => !r.test(v));
}

export function isStrongPassword(v: string) {
  return v.length <= PASSWORD_MAX && missingPasswordRules(v).length === 0;
}

// Sem letras que se confundem (I, l, O, 0, 1) para quem precisar digitar a senha em outro aparelho
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SPECIAL = "!@#$%&*?-_+=";

function pick(chars: string, rnd: number) {
  return chars[rnd % chars.length];
}

/** Senha forte aleatória (crypto), com pelo menos um de cada grupo. */
export function generatePassword(length = 16): string {
  const all = UPPER + LOWER + DIGITS + SPECIAL;
  const rnd = crypto.getRandomValues(new Uint32Array(length * 2));
  const out = [pick(UPPER, rnd[0]), pick(LOWER, rnd[1]), pick(DIGITS, rnd[2]), pick(SPECIAL, rnd[3])];
  for (let i = out.length; i < length; i++) out.push(pick(all, rnd[i]));
  // Embaralha (Fisher-Yates) para os grupos obrigatórios não ficarem sempre no começo
  for (let i = out.length - 1; i > 0; i--) {
    const j = rnd[length + i] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}
