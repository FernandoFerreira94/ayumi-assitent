import { z } from "zod";
import { CLIENT_PHONE } from "@/lib/phone";
import { MAX_DEVICE_ROWS } from "@/features/native/device-contacts-core";
import { MAX_CANDIDATES } from "./parse";

const birthdaySchema = z.object({ day: z.number().int().min(1).max(31), month: z.number().int().min(1).max(12) });

const importList = z
  .array(
    z.object({
      name: z.string().trim().min(2).max(80),
      phone: z.string().regex(CLIENT_PHONE),
      email: z.email().max(200).optional(),
      birthday: birthdaySchema.optional(),
    }),
  )
  .min(1)
  .max(MAX_CANDIDATES);

/** De onde vieram os contatos: agenda do celular, Google ou arquivo. */
export const importInput = z.object({ list: importList, source: z.enum(["device", "google", "file"]) });

/** Teto do .vcf/.csv (o texto de FILE_TOO_LARGE diz "2 MB"). O bodySizeLimit das Server Actions no next.config cobre isso. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Linhas cruas da agenda do celular (app da loja); o servidor normaliza como no arquivo. */
export const deviceInput = z
  .array(
    z.object({
      name: z.string().max(200),
      phone: z.string().max(40),
      email: z.string().max(200).optional(),
      birthday: birthdaySchema.optional(),
    }),
  )
  .max(MAX_DEVICE_ROWS);

/** Atualizar/Manter dos avisos do Google; nome e telefone são os valores do Google mostrados no aviso. */
export const googleChoiceInput = z
  .array(
    z
      .object({
        clientId: z.uuid(),
        accept: z.boolean(),
        name: z.string().trim().min(2).max(80).optional(),
        phone: z.string().regex(CLIENT_PHONE).optional(),
      })
      .refine((c) => c.name !== undefined || c.phone !== undefined),
  )
  .min(1)
  .max(200);
