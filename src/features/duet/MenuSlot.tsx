import { Suspense } from "react";
// Default import: o bundler só garante o export default de JSON
import pkg from "../../../package.json";
import { getMenuData } from "@/components/nav/menu-data";
import { Menu } from "./Menu";

async function MenuComDados() {
  const m = await getMenuData();
  return m.duet ? <Menu inicial={m} version={pkg.version} /> : null;
}

export function MenuSlot() {
  return (
    <Suspense fallback={null}>
      <MenuComDados />
    </Suspense>
  );
}
