"use server";

import { cookies, headers } from "next/headers";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { bookPublic, joinWaitlistPublic } from "@/features/public-booking/book";
import type { PixCharge } from "@/features/public-booking/pay-rules";
import {
  loadChangeSlots,
  loadSwapOptions,
  requestCancelPublic,
  reschedulePublic,
  swapServicePublic,
  type Seen,
} from "@/features/public-booking/change";
import { loadClientHome, type ClientHome } from "@/features/public-booking/home";
import { DEVICE_DAYS, deviceCookieName, forgetDevice } from "@/features/public-booking/identity";
import { requestCode, verifyCode } from "@/features/public-booking/otp";
import { loadPublicSlots, tenantBySlug } from "@/features/public-booking/public";
import { rateVisit } from "@/features/public-booking/rating";
import { todayStr } from "@/lib/dates";
import { fail, type ActionResult } from "@/lib/errors";

// Ações públicas (sem login): o estabelecimento vem só do endereço (slug); nada daqui entra nos pontos de troca de teste (`deps`).
const slugSchema = z.string().min(3).max(30);
const idSchema = z.uuid();
const phoneSchema = z.string().min(8).max(25);

/** IP lido como em `/api/c/[token]`: Railway põe o IP real no primeiro item do x-forwarded-for. */
async function clientIp(): Promise<string> {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
}

export async function loadSlotsAction(slug: string, serviceId: string, professionalId?: string): Promise<ActionResult<{ date: string; times: string[]; who?: Record<string, string> }[]>> {
  const p = z.object({ slug: slugSchema, serviceId: idSchema, professionalId: idSchema.optional() }).safeParse({ slug, serviceId, professionalId });
  if (!p.success) return fail("VALIDATION");
  const now = new Date();
  const days = await loadPublicSlots(p.data.slug, p.data.serviceId, todayStr(now), now, p.data.professionalId);
  if (days) return { ok: true, data: days };
  // Link ainda de pé: o serviço sumiu ou foi escondido (a tela volta à escolha). Link fora do ar: NOT_FOUND sem campo
  return fail("NOT_FOUND", (await tenantBySlug(p.data.slug)) ? "serviceId" : undefined);
}

export async function requestCodeAction(slug: string, phone: string): Promise<ActionResult> {
  const p = z.object({ slug: slugSchema, phone: phoneSchema }).safeParse({ slug, phone });
  if (!p.success) return fail("VALIDATION", "phone");
  return requestCode(p.data.slug, p.data.phone, await clientIp(), new Date());
}

export async function verifyCodeAction(
  slug: string,
  phone: string,
  code: string,
  remember: boolean,
): Promise<ActionResult<{ ticket: string; knownName: string | null }>> {
  const p = z
    .object({ slug: slugSchema, phone: phoneSchema, code: z.string().regex(/^\d{6}$/), remember: z.boolean() })
    .safeParse({ slug, phone, code, remember });
  if (!p.success) return fail("CODE_INVALID");
  const res = await verifyCode(p.data.slug, p.data.phone, p.data.code, new Date(), { remember: p.data.remember });
  if (!res.ok) return res;
  const { deviceToken, ...data } = res.data;
  // O token do aparelho só vai para o cookie httpOnly: o navegador (JS) nunca o vê
  if (deviceToken)
    (await cookies()).set(deviceCookieName(p.data.slug), deviceToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: `/s/${p.data.slug}`,
      maxAge: DEVICE_DAYS * 86_400,
    });
  return { ok: true, data };
}

/** "Não sou eu / esquecer este celular": apaga o aparelho no banco e o cookie. */
export async function forgetDeviceAction(slug: string): Promise<ActionResult> {
  const p = slugSchema.safeParse(slug);
  if (!p.success) return fail("VALIDATION");
  const jar = await cookies();
  const name = deviceCookieName(p.data);
  const token = jar.get(name)?.value;
  const t = token ? await tenantBySlug(p.data) : null;
  if (t && token) await withTenant(t.id, (tx) => forgetDevice(tx, t.id, token));
  jar.set(name, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: `/s/${p.data}`, maxAge: 0 });
  return { ok: true, data: undefined };
}

/** Folha "Ver todas": as visitas da cliente do aparelho lembrado (até 50). Sem cookie válido → null. */
export async function loadVisitsAction(slug: string): Promise<ActionResult<ClientHome["visits"]>> {
  const p = slugSchema.safeParse(slug);
  if (!p.success) return fail("VALIDATION");
  const token = (await cookies()).get(deviceCookieName(p.data))?.value;
  const home = token ? await loadClientHome(p.data, token, new Date(), { visitsLimit: 50 }) : null;
  return home ? { ok: true, data: home.visits } : fail("TICKET_INVALID");
}

/** Nota da última visita (1 a 5). O navegador manda só o dia que viu; quem é e qual visita saem do cookie, aqui. */
export async function rateVisitAction(slug: string, date: string, stars: number): Promise<ActionResult> {
  const p = z
    .object({ slug: slugSchema, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), stars: z.number().int().min(1).max(5) })
    .safeParse({ slug, date, stars });
  if (!p.success) return fail("VALIDATION");
  const token = (await cookies()).get(deviceCookieName(p.data.slug))?.value;
  if (!token) return fail("TICKET_INVALID");
  return rateVisit(p.data.slug, token, { date: p.data.date, stars: p.data.stars }, new Date());
}

/** Sem `ticket`, quem agenda é o aparelho lembrado (cookie); sem nenhum dos dois, TICKET_INVALID (decidido em `bookPublic`). */
async function withWho<T extends { ticket?: string }>(slug: string, input: T): Promise<T & { device?: string }> {
  if (input.ticket) return input;
  return { ...input, device: (await cookies()).get(deviceCookieName(slug))?.value };
}

const bookSchema = z.object({
  slug: slugSchema,
  ticket: z.string().min(10).max(100).optional(),
  serviceId: idSchema,
  professionalId: idSchema.optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  name: z.string().max(80).optional(),
  birthday: z.object({ day: z.number().int(), month: z.number().int() }).optional(),
  pay: z.enum(["local", "deposit", "full"]).optional(),
});

export async function bookAction(
  raw: unknown,
): Promise<ActionResult<{ status: "confirmed" | "pending_confirmation"; payUrl: string | null; pix: PixCharge | null }>> {
  const p = bookSchema.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { slug, ...input } = p.data;
  return bookPublic(slug, await withWho(slug, input), new Date());
}

const waitlistSchema = z.object({
  slug: slugSchema,
  ticket: z.string().min(10).max(100).optional(),
  serviceId: idSchema,
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  shifts: z.array(z.enum(["manha", "tarde", "noite"])).max(3),
  name: z.string().max(80).optional(),
});

export async function joinWaitlistAction(raw: unknown): Promise<ActionResult> {
  const p = waitlistSchema.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { slug, ...input } = p.data;
  return joinWaitlistPublic(slug, await withWho(slug, input), new Date());
}

/** O horário que a pessoa está vendo na tela; o servidor acha o agendamento pelo cookie e confere se ainda é este. */
const seenSchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/) });
const changeSchema = z.object({ slug: slugSchema, seen: seenSchema });

/** Quem muda o horário é sempre o aparelho lembrado: o token sai do cookie aqui, nunca vem do navegador. */
async function deviceWho(slug: string, seen: Seen) {
  return { device: (await cookies()).get(deviceCookieName(slug))?.value, seen };
}

export async function loadChangeSlotsAction(slug: string, seen: Seen) {
  const p = changeSchema.safeParse({ slug, seen });
  if (!p.success) return fail("VALIDATION");
  return loadChangeSlots(p.data.slug, await deviceWho(p.data.slug, p.data.seen), new Date());
}

export async function loadSwapOptionsAction(slug: string, seen: Seen) {
  const p = changeSchema.safeParse({ slug, seen });
  if (!p.success) return fail("VALIDATION");
  return loadSwapOptions(p.data.slug, await deviceWho(p.data.slug, p.data.seen), new Date());
}

export async function rescheduleAction(raw: unknown) {
  const p = changeSchema.extend(seenSchema.shape).safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { slug, seen, date, time } = p.data;
  return reschedulePublic(slug, { ...(await deviceWho(slug, seen)), date, time }, new Date());
}

export async function swapServiceAction(raw: unknown) {
  const p = changeSchema.extend({ serviceId: idSchema }).safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { slug, seen, serviceId } = p.data;
  return swapServicePublic(slug, { ...(await deviceWho(slug, seen)), serviceId }, new Date());
}

export async function requestCancelAction(raw: unknown) {
  const p = changeSchema.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  return requestCancelPublic(p.data.slug, await deviceWho(p.data.slug, p.data.seen), new Date());
}
