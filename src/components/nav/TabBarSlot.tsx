import { Suspense } from "react";
import { getMenuData } from "./menu-data";
import { TabBar } from "./TabBar";
import { LocaleProvider } from "@/i18n/LocaleProvider";

async function TabBarWithRole() {
  const { role, duet } = await getMenuData();
  // Casca do Duet: a barra dela toma este lugar (features/duet/Barra)
  if (duet) return null;
  return (
    <LocaleProvider>
      <TabBar role={role} />
    </LocaleProvider>
  );
}

/** A barra aparece na hora com todas as abas; o papel chega e tira as que a pessoa não abre. */
export function TabBarSlot() {
  return (
    <Suspense fallback={<TabBar />}>
      <TabBarWithRole />
    </Suspense>
  );
}
