"use client";

import { useRef, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { CampoBusca } from "@/components/ui/CampoBusca";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import type { ActionResult } from "@/lib/errors";
import { maskPhone } from "@/lib/phone";
import { Icon } from "@/components/ui/Icon";
import { StepGuide } from "@/components/ui/StepGuide";
import { PrimaryButton } from "@/features/onboarding/EntryScreen";
import {
  useContactsHelp,
  useDeviceContacts,
  ContactsDenied,
  readDeviceContacts,
} from "@/features/native/device-contacts";
import { importSelected, previewFromDevice, previewFromFile, previewFromGoogle } from "./actions";
import type { Preview } from "./core";
import { ALLOW_CONTACTS_STEPS, IPHONE_CONTACTS_STEPS } from "./iphone-guide";
import { MAX_FILE_BYTES } from "./schema";
import { orOffline } from "@/lib/or-offline";

type PreviewRes = ActionResult<{ list: Preview; ignored: number }>;

const btn =
  "glass min-h-12 w-full rounded-2xl px-4 py-2 text-left font-bold transition-transform active:scale-[0.99] disabled:opacity-60";

/** Link só de texto (prancha C1): sem fundo nem borda, alvo de 44 px pelo padding. */
function IphoneGuideLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1 justify-self-start px-1 py-2.5 text-[15px] font-bold text-primary-text underline underline-offset-3"
    >
      Como exportar os contatos do iPhone
      <svg
        viewBox="0 0 24 24"
        width={16}
        height={16}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}

/**
 * `google`: mostra "Do Google Contatos" (dona ou a própria profissional, ver `previewFromGoogle`).
 * `preselect={false}`: folha da profissional; ninguém vem marcado (ela escolhe um a um), com busca e textos dela.
 * `open`/`onOpenChange` e `trigger={false}`: quem usa abre a folha por fora, sem o botão "Importar".
 */
export function ImportSheet({
  google = true,
  preselect = true,
  open: controlled,
  onOpenChange,
  trigger = true,
  onImported,
}: {
  google?: boolean;
  preselect?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: boolean;
  onImported?: () => void;
} = {}) {
  const own = !preselect;
  const [term, setTerm] = useState("");
  const side = useSheetSide();
  const device = useDeviceContacts();
  const help = useContactsHelp();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlled ?? ownOpen;
  const setOpen = (o: boolean) => {
    setOwnOpen(o);
    onOpenChange?.(o);
  };
  const [list, setList] = useState<Preview | null>(null);
  const [ignored, setIgnored] = useState(0);
  const [source, setSource] = useState<"google" | "file" | "device">("file");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  /** "guide": passo a passo do .vcf (iPhone fora do app da loja). */
  const [view, setView] = useState<"options" | "guide">("options");
  /** App da loja no iPhone: a permissão de contatos foi negada; mostra o "Como liberar". */
  const [denied, setDenied] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);


  function reset() {
    setList(null);
    setIgnored(0);
    setPicked(new Set());
    setTerm("");
    setView("options");
    setDenied(false);
  }

  function openGuide() {
    reset();
    setView("guide");
  }

  function receive(res: PreviewRes, retry: () => void) {
    if (!res.ok) {
      notify.error(res.code, retry);
      return;
    }
    const { list: l, ignored: ig } = res.data;
    setList(l);
    setIgnored(ig);
    setPicked(new Set(preselect ? l.filter((c) => !c.exists).map((c) => c.phone) : []));
  }

  function fromGoogle() {
    setSource("google");
    start(async () => receive(await previewFromGoogle(), fromGoogle));
  }

  function fromDevice() {
    setSource("device");
    start(async () => {
      let rows;
      try {
        rows = await readDeviceContacts();
      } catch (e) {
        if (e instanceof ContactsDenied) {
          notify.warning("Sem acesso aos contatos", "Libere em Ajustes do celular → Bubbly → Contatos.");
          if (help === "ios-native") setDenied(true);
        } else {
          notify.error("UNKNOWN", fromDevice);
        }
        return;
      }
      setDenied(false);
      receive(await previewFromDevice(rows), fromDevice);
    });
  }

  function fromFile(file: File) {
    setSource("file");
    // Confere antes de enviar: não sobe 2 MB à toa e o aviso é o de arquivo (o servidor confere de novo).
    if (file.size > MAX_FILE_BYTES) return void notify.error("FILE_TOO_LARGE");
    const fd = new FormData();
    fd.set("file", file);
    const retry = () => fromFile(file);
    start(async () => {
      let res: PreviewRes;
      try {
        res = await previewFromFile(fd);
      } catch {
        // Falha de rede ou envio recusado antes da action (limite do corpo): aviso em vez de quebrar a folha.
        return void notify.error("NETWORK", retry);
      }
      receive(res, retry);
    });
  }

  function doImport() {
    const chosen = (list ?? [])
      .filter((c) => picked.has(c.phone))
      .map(({ name, phone, email, birthday }) => ({ name, phone, email, birthday }));
    start(async () => {
      const res = await orOffline(importSelected({ list: chosen, source }));
      if (!res.ok) return void notify.error(res.code, doImport);
      const n = res.data.created;
      if (own) notify.success(n === 1 ? "1 cliente trazido" : `${n} clientes trazidos`, "Já aparecem na sua lista");
      else notify.success(n === 1 ? "1 cliente importado" : `${n} clientes importados`);
      setOpen(false);
      reset();
      onImported?.();
    });
  }

  const guide = view === "guide" && !list;
  const deniedCard = denied && !list;
  const fresh = (list ?? []).filter((c) => !c.exists);
  const allOn = fresh.length > 0 && fresh.every((c) => picked.has(c.phone));
  const needle = term.trim().toLocaleLowerCase("pt-BR");
  const shownList = needle ? (list ?? []).filter((c) => c.name.toLocaleLowerCase("pt-BR").includes(needle)) : list;

  return (
    <Drawer.Root direction={side}
      repositionInputs={false}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      {trigger && (
        <Botao como={Drawer.Trigger} className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold">
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 4v10M8 10l4 4 4-4M5 17v1.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V17" />
          </svg>
          Importar
        </Botao>
      )}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none", "sheet z-50 flex flex-col")}>
<SidePanelClose />
          {guide ? (
            <div className="flex items-center gap-1.5 pb-1">
              <button
                type="button"
                onClick={() => setView("options")}
                aria-label="Voltar para as opções"
                className="-ml-3 grid size-11 place-content-center rounded-full text-primary-text"
              >
                <Icon name="arrowLeft" size={22} />
              </button>
              <Drawer.Title className="text-xl font-bold">Contatos do iPhone</Drawer.Title>
            </div>
          ) : (
            <Drawer.Title className="pb-1 text-xl font-bold">{own ? "Escolher contatos" : "Importar clientes"}</Drawer.Title>
          )}
          <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
            {guide
              ? "Seus contatos ficam no iPhone. Em 6 passos você traz para cá."
              : list
                ? "Escolha quem entra na sua lista."
                : "Traga seus contatos sem digitar um por um."}
          </Drawer.Description>
          <input
            ref={fileRef}
            type="file"
            accept=".vcf,.csv,text/vcard,text/csv"
            className="hidden"
            aria-label="Arquivo de contatos"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) fromFile(f);
            }}
          />

          {guide ? (
            <div className="-mx-1 grid min-h-0 gap-3 overflow-y-auto px-1" aria-busy={pending}>
              <StepGuide steps={IPHONE_CONTACTS_STEPS} label="Como trazer os contatos do iPhone" />
              <div className="grid gap-1">
                <PrimaryButton onClick={() => fileRef.current?.click()} busy={pending}>
                  {pending ? null : <Icon name="download" size={22} />}
                  {pending ? "Lendo o arquivo…" : "Escolher o arquivo"}
                </PrimaryButton>
                <a
                  href="https://www.icloud.com/contacts/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="grid min-h-11 place-content-center rounded-full px-4 text-center text-sm font-bold text-primary-text"
                >
                  Sem o iPhone à mão? Use o icloud.com
                </a>
              </div>
            </div>
          ) : deniedCard ? (
            <div className="grid min-h-0 gap-3 overflow-y-auto" aria-busy={pending}>
              <p role="alert" className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-semibold text-wait">
                <b>Sem acesso aos contatos.</b> O iPhone só libera se você permitir.
              </p>
              <StepGuide steps={ALLOW_CONTACTS_STEPS} label="Como liberar os contatos" />
              <PrimaryButton onClick={fromDevice} busy={pending}>
                {pending ? null : <Icon name="refresh" size={22} />}
                {pending ? "Lendo a agenda…" : "Tentar de novo"}
              </PrimaryButton>
            </div>
          ) : !list ? (
            <div className="grid gap-2" aria-busy={pending}>
              {device && (
                <button type="button" className={btn} onClick={fromDevice} disabled={pending}>
                  {pending && source === "device" ? "Lendo a agenda…" : "Da agenda do celular"}
                  <span className="block text-sm font-semibold text-muted">
                    Você escolhe quem entra; o resto não é salvo
                  </span>
                </button>
              )}
              {google && (
                <button type="button" className={btn} onClick={fromGoogle} disabled={pending}>
                  {pending && source === "google" ? "Buscando…" : "Do Google Contatos"}
                  <span className="block text-sm font-semibold text-muted">Usa a conta Google conectada</span>
                </button>
              )}
              <button type="button" className={btn} onClick={() => fileRef.current?.click()} disabled={pending}>
                De um arquivo (.vcf ou .csv)
                <span className="block text-sm font-semibold text-muted">Exportado do celular ou de planilha</span>
              </button>
              {help === "ios-web" && <IphoneGuideLink onClick={openGuide} />}
            </div>
          ) : list.length === 0 ? (
            <div className="grid gap-3">
              <p className="font-semibold">
                Nenhum contato com nome e telefone válido foi encontrado
                {ignored > 0 ? ` (${ignored} ignorado(s): sem nome ou telefone com DDD).` : "."}
              </p>
              {source === "google" && (
                <p className="text-sm font-semibold text-muted">
                  O Google Contatos só traz contatos salvos na conta Google. Se os seus ficam no iCloud do iPhone,
                  exporte em icloud.com (Contatos → Exportar vCard) e use “De um arquivo”.
                </p>
              )}
              {source === "file" && help === "ios-web" && (
                <p className="rounded-[20px] bg-soft px-4 py-3 text-sm font-semibold text-primary-text">
                  Confira se exportou <b>Todos os Contatos</b> e se os números têm DDD.
                </p>
              )}
              <button type="button" className={btn} onClick={reset}>
                Voltar
              </button>
              {help === "ios-web" && <IphoneGuideLink onClick={openGuide} />}
            </div>
          ) : (
            <>
              {own && (
                <CampoBusca
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="Buscar contato"
                  aria-label="Buscar contato"
                  className="mb-2 min-h-12 w-full rounded-2xl border-[1.5px] border-line bg-surface px-4 text-base font-semibold outline-none focus:border-primary"
                />
              )}
              {own && <p className="text-sm font-bold text-muted">{picked.size} escolhidos</p>}
              <label className="flex min-h-11 items-center gap-3 pb-2 font-bold">
                <input
                  type="checkbox"
                  checked={allOn}
                  onChange={() => setPicked(allOn ? new Set() : new Set(fresh.map((c) => c.phone)))}
                  className="size-5 accent-[var(--color-primary)]"
                />
                {own ? "Escolher todos" : "Selecionar todas"} ({fresh.length})
              </label>
              <ul className="-mx-1 grid flex-1 gap-1 overflow-y-auto px-1">
                {(shownList ?? []).map((c) => (
                  <li key={c.phone}>
                    <label className="glass flex min-h-12 items-center gap-3 rounded-2xl px-4 py-2">
                      <input
                        type="checkbox"
                        disabled={c.exists}
                        checked={picked.has(c.phone)}
                        onChange={(e) =>
                          setPicked((s) => {
                            const n = new Set(s);
                            if (e.target.checked) n.add(c.phone);
                            else n.delete(c.phone);
                            return n;
                          })
                        }
                        className="size-5 accent-[var(--color-primary)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{c.name}</span>
                        <span className="block text-sm font-semibold text-muted">
                          {maskPhone(c.phone.replace(/^\+55/, ""))}
                          {c.exists ? (own ? " · já é do salão" : " · já cadastrada") : ""}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {ignored > 0 && (
                <p className="pt-2 text-sm font-semibold text-muted">
                  {ignored} contato(s) sem nome ou com telefone inválido foram ignorados.
                </p>
              )}
              <Botao
                type="button"
                onClick={doImport}
                disabled={pending || picked.size === 0}
                aria-busy={pending}
                className="btn-tint mt-3 min-h-13 w-full rounded-2xl px-4 font-bold disabled:opacity-60"
              >
                {pending
                  ? "Importando…"
                  : own
                    ? `Trazer ${picked.size === 1 ? "1 cliente" : `${picked.size} clientes`}`
                    : `Importar ${picked.size}`}
              </Botao>
            </>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
