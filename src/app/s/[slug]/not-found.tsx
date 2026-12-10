export default function PublicBookingNotFound() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center gap-4 px-5 py-8">
      <section className="glass grid gap-2 rounded-[1.75rem] p-6 text-center">
        <h1 className="text-xl font-bold">Link não encontrado</h1>
        <p className="font-semibold text-muted">Confira o endereço com o estabelecimento. O agendamento online pode estar desligado.</p>
      </section>
    </main>
  );
}
