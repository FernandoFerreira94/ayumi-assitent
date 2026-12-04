// src/components/nav/SideNavSlot.tsx
import { Suspense } from "react";
// Default import: o bundler só garante o export default de JSON
import pkg from "../../../package.json";
import { getMenuData } from "./menu-data";
import { SideNav } from "./SideNav";

async function SideNavWithData() {
  const m = await getMenuData();
  return (
    <SideNav
      role={m.role}
      activePros={m.activePros}
      studioName={m.studioName}
      userName={m.userName}
      pendencias={m.pendencias}
      attention={m.whatsapp === "other"}
      isAdmin={m.isAdmin}
      userEmail={m.userEmail}
      whatsapp={m.whatsapp}
      supportUnread={m.supportUnread}
      version={pkg.version}
    />
  );
}

/** Reserva a largura do menu enquanto os dados chegam, para o conteúdo não pular de lado. */
export function SideNavSlot() {
  return (
    <Suspense fallback={<div aria-hidden="true" className="sidenav-placeholder" />}>
      <SideNavWithData />
    </Suspense>
  );
}
