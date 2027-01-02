import { Suspense } from "react";
// Default import: o bundler só garante o export default de JSON
import pkg from "../../../package.json";
import { getMenuData } from "@/components/nav/menu-data";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { Menu } from "./Menu";

async function MenuComDados() {
  const m = await getMenuData();
  if (!m.duet) return null;
  return (
    <LocaleProvider>
      <Menu inicial={m} version={pkg.version} />
    </LocaleProvider>
  );
}

export function MenuSlot() {
  return (
    <Suspense fallback={null}>
      <MenuComDados />
    </Suspense>
  );
}
