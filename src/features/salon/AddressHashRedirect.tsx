"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** `/perfil#endereco` (links antigos): a âncora não chega ao servidor, então a troca de tela é no aparelho. */
export function AddressHashRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (window.location.hash === "#endereco") router.replace("/ajustes/estabelecimento#endereco");
  }, [router]);
  return null;
}
