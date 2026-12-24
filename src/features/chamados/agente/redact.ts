// Contato escrito em texto livre não vai para o modelo: nem o de quem abriu, nem o de terceiros.
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** 8 dígitos ou mais, soltos por espaço, ponto, hífen, parênteses ou +; "/" e ":" separam data e hora. */
const PHONE = /[+(]*\d(?:[\s\p{Pd}.()+]*\d){7,}/gu;

export function redact(text: string): string {
  return text.replace(EMAIL, "[e-mail]").replace(PHONE, "[telefone]");
}
