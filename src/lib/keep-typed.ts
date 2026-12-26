import type { FormEvent } from "react";

/**
 * `<form action={…} onReset={keepTyped}>`: depois de cada envio o React limpa o formulário, mesmo quando não salvou, e o
 * que a pessoa escreveu num campo com `defaultValue` voltava ao valor antigo.
 */
export const keepTyped = (e: FormEvent<HTMLFormElement>) => e.preventDefault();
