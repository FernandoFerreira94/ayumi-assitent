/**
 * Dados obrigatórios do salão (onboarding V2): sem nome e sobrenome, telefone e um segmento, o app manda para
 * /primeiro-acesso (ver isProfileComplete). Os usuários de teste já entram com o perfil preenchido;
 * o spec primeiro-acesso.spec.ts cobre a conta nova sem esses dados.
 */
export function perfilCompleto(dona: string) {
  return { ownerName: `${dona} Teste`, businessPhone: "+5511987654321", segments: ["nail_designer"] };
}
