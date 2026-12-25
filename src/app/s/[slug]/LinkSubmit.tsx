"use client";

import { type ButtonHTMLAttributes, type ReactNode, type Ref } from "react";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { LinkButton, useLinkGlass } from "@/features/public-booking/LinkGlass";

/** Botão de enviar do link: o SubmitButton de sempre ou, no vidro, o mesmo contrato com o botão de vidro. */
export function LinkSubmit({
  pending,
  pendingLabel,
  children,
  ...rest
}: { pending: boolean; pendingLabel: string; children: ReactNode; ref?: Ref<HTMLButtonElement> } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const glass = useLinkGlass();
  if (!glass)
    return (
      <SubmitButton {...rest} pending={pending} pendingLabel={pendingLabel}>
        {children}
      </SubmitButton>
    );
  return (
    <LinkButton {...rest} type="submit" tone="primary" disabled={pending || rest.disabled} aria-busy={pending} glass="mb-1 min-h-13 w-full">
      {pending ? <span className="spin" aria-hidden="true" /> : null}
      <span>{pending ? pendingLabel : children}</span>
    </LinkButton>
  );
}
