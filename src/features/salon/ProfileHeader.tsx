import { MascotPicker } from "./MascotPicker";

/** Topo do Meu perfil: o mascote (toque para trocar), a pessoa e o estabelecimento. */
export function ProfileHeader({ name, studio }: { name: string; studio: string }) {
  return (
    <header className="grid justify-items-center text-center [overflow-wrap:anywhere]">
      <MascotPicker size={104} />
      <h2 className="mt-2.5 text-2xl font-bold leading-tight tracking-tight">{name}</h2>
      {studio ? <p className="mt-1 font-semibold text-muted">{studio}</p> : null}
    </header>
  );
}
