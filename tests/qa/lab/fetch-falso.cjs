// Preload (NODE_OPTIONS=--require): leva Mercado Pago e Resend para o servidor falso. Nada sai para a internet.
const real = globalThis.fetch;
const MAP = [["https://api.mercadopago.com", "http://localhost:4010/mp"], ["https://api.resend.com", "http://localhost:4010/resend"]];
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : (input.url ?? String(input));
  for (const [from, to] of MAP) if (url.startsWith(from)) return real(to + url.slice(from.length), init);
  return real(input, init);
};
