"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";

const SIDE = 256;

/** Corte central em 256×256, webp: a foto do celular (vários MB) vira poucos KB antes de sair do aparelho. */
async function squareWebp(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE;
  const side = Math.min(img.width, img.height);
  canvas
    .getContext("2d")!
    .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  return canvas.toDataURL("image/webp", 0.8);
}

/** Avatar com câmera: toca e escolhe a foto. `value` é a data URL nova ou o endereço da já salva. */
export function PhotoPicker({
  value,
  onPick,
  label = "Foto do profissional",
}: {
  value: string | null;
  onPick: (dataUrl: string) => void;
  label?: string;
}) {
  const [error, setError] = useState(false);
  return (
    <div className="grid justify-items-center gap-1">
      <label className="relative grid size-20 cursor-pointer place-items-center rounded-full bg-soft text-primary-text focus-within:ring-2 focus-within:ring-primary">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL ou rota autenticada: sem otimizador
          <img src={value} alt="" className="size-full rounded-full object-cover" />
        ) : null}
        <span className="absolute -bottom-0.5 -right-0.5 grid size-7 place-items-center rounded-full bg-primary text-white">
          <Icon name="image" size={15} />
        </span>
        <input
          type="file"
          accept="image/*"
          aria-label={label}
          className="sr-only"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setError(false);
            await squareWebp(file).then(onPick, () => setError(true));
          }}
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          Não deu para abrir essa imagem.
        </p>
      ) : null}
    </div>
  );
}
