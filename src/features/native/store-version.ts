/**
 * Menor versão (versionCode) do app Android da loja que ainda é aceita; abaixo dela aparece "Atualize o Bubbly".
 * Suba só depois que a versão estiver disponível na Play Store; antes disso "Atualizar" não teria o que instalar.
 * 0 = desligado.
 */
export const MIN_ANDROID_BUILD = 0;

/**
 * `build` é o versionCode que o @capacitor/app informa, em texto. Ilegível nunca incomoda, e o APK local de teste
 * (versionCode 1) também não conta: só vale versão que veio da loja.
 */
export function isStoreBuildOutdated(build: string | undefined, min: number = MIN_ANDROID_BUILD): boolean {
  if (min <= 0 || !build || !/^\d+$/.test(build)) return false;
  const code = Number(build);
  return code > 1 && code < min;
}
