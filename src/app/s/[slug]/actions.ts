"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { bookPublic, joinWaitlistPublic } from "@/features/public-booking/book";
import { requestCode, verifyCode } from "@/features/public-booking/otp";
import { loadPublicSlots, tenantBySlug } from "@/features/public-booking/public";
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

export async function loadSlotsAction(slug: string, serviceId: string): Promise<ActionResult<{ date: string; times: string[] }[]>> {
  const p = z.object({ slug: slugSchema, serviceId: idSchema }).safeParse({ slug, serviceId });
  if (!p.success) return fail("VALIDATION");
  const now = new Date();
  const days = await loadPublicSlots(p.data.slug, p.data.serviceId, todayStr(now), now);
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
): Promise<ActionResult<{ ticket: string; knownName: string | null }>> {
  const p = z.object({ slug: slugSchema, phone: phoneSchema, code: z.string().regex(/^\d{6}$/) }).safeParse({ slug, phone, code });
  if (!p.success) return fail("CODE_INVALID");
  return verifyCode(p.data.slug, p.data.phone, p.data.code, new Date());
}

const bookSchema = z.object({
  slug: slugSchema,
  ticket: z.string().min(10).max(100),
  serviceId: idSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  name: z.string().max(80).optional(),
  birthday: z.object({ day: z.number().int(), month: z.number().int() }).optional(),
});

export async function bookAction(raw: unknown): Promise<ActionResult<{ status: "confirmed" | "pending_confirmation" }>> {
  const p = bookSchema.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { slug, ...input } = p.data;
  return bookPublic(slug, input, new Date());
}

const waitlistSchema = z.object({
  slug: slugSchema,
  ticket: z.string().min(10).max(100),
  serviceId: idSchema,
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  shifts: z.array(z.enum(["manha", "tarde", "noite"])).max(3),
  name: z.string().max(80).optional(),
});

export async function joinWaitlistAction(raw: unknown): Promise<ActionResult> {
  const p = waitlistSchema.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { slug, ...input } = p.data;
  return joinWaitlistPublic(slug, input, new Date());
}
