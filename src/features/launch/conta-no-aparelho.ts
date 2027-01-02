/**
 * Lembra que alguma conta já entrou neste aparelho: o login deixa de oferecer os 7 dias grátis. Quem grava é o
 * `proxy.ts`, na primeira página aberta com sessão. Sem dado pessoal, só "1".
 */
export const CONTA_COOKIE = "bubbly_conta";
export const CONTA_MAX_AGE = 60 * 60 * 24 * 365;
