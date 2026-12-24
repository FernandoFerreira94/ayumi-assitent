/** Meu perfil: e-mail com que a pessoa entra no app. Só leitura; vem da sessão, então vale para qualquer papel. */
export function AccountEmail({ email }: { email: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-sm font-bold">E-mail cadastrado</span>
      {/* E-mail não tem espaço para quebrar: sem o wrap-anywhere, um endereço longo estoura o cartão no celular */}
      <span className="wrap-anywhere text-base font-semibold">{email}</span>
    </div>
  );
}
