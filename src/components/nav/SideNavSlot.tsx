// src/components/nav/SideNavSlot.tsx
import { cookies } from "next/headers";
import { Suspense } from "react";
// Default import: o bundler só garante o export default de JSON
import pkg from "../../../package.json";
import { getMenuData } from "./menu-data";
import { SIDENAV_COOKIE, SideNav } from "./SideNav";
import { LocaleProvider } from "@/i18n/LocaleProvider";

async function SideNavWithData() {
  const m = await getMenuData();
  const collapsed = (await cookies()).get(SIDENAV_COOKIE)?.value === "collapsed";
  return (
    <LocaleProvider>
    <SideNav
      role={m.role}
      activePros={m.activePros}
      ownsOffers={m.ownsOffers}
      conversa={m.duet}
      studioName={m.studioName}
      userName={m.userName}
      pendencias={m.pendencias}
      attention={m.whatsapp === "other"}
      isAdmin={m.isAdmin}
      userEmail={m.userEmail}
      whatsapp={m.whatsapp}
      calendar={m.calendar}
      locationOn={m.locationOn}
      collapsed={collapsed}
      supportUnread={m.supportUnread}
      version={pkg.version}
    />
    </LocaleProvider>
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
