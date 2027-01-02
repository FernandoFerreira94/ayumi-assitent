"use server";

import { sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { getDb } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireSession } from "@/lib/session";
import { langCookieOptions } from "./cookie";
import { languagesEnabled } from "./flag";
import { LANG_COOKIE, isLocale } from "./locales";

/** Idioma da pessoa logada; vale em qualquer aparelho em que ela entrar. */
export async function saveLocale(locale: string): Promise<ActionResult> {
  const session = await requireSession();
  if (!languagesEnabled(session.user.id)) return fail("FORBIDDEN");
  if (!isLocale(locale)) return fail("VALIDATION", "locale");
  try {
    await getDb().execute(sql`update memberships set locale = ${locale} where user_id = ${session.user.id}`);
    const secure = (await headers()).get("x-forwarded-proto") === "https";
    (await cookies()).set(LANG_COOKIE, locale, langCookieOptions(secure));
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
