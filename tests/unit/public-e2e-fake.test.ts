import { describe, expect, it } from "vitest";
import { e2eFakeWhatsappFile } from "@/features/public-booking/e2e-fake";

const FILE = "/tmp/fake.jsonl";
const OK = { E2E: "1", E2E_FAKE_WHATSAPP_FILE: FILE, DATABASE_URL: "postgres://u:p@127.0.0.1:5451/pb_e2e_test" };

describe("WhatsApp falso do e2e: só liga em Postgres local _test", () => {
  it("liga com o arquivo e o banco local _test", () => {
    expect(e2eFakeWhatsappFile(OK)).toBe(FILE);
    expect(e2eFakeWhatsappFile({ ...OK, DATABASE_URL: "postgres://u:p@localhost:5432/assist_test" })).toBe(FILE);
  });

  it("sem o arquivo, desligado", () => {
    expect(e2eFakeWhatsappFile({ E2E: "1", DATABASE_URL: "postgres://u:p@localhost:5432/assist_test" })).toBeNull();
  });

  it("banco que não é local ou não termina em _test, nunca", () => {
    expect(e2eFakeWhatsappFile({ ...OK, DATABASE_URL: "postgres://u:p@db.railway.internal:5432/railway" })).toBeNull();
    expect(e2eFakeWhatsappFile({ ...OK, DATABASE_URL: "postgres://u:p@localhost:5432/bubbly" })).toBeNull();
    expect(e2eFakeWhatsappFile({ ...OK, DATABASE_URL: "postgres://u:p@prod_test.example.com/app" })).toBeNull();
    expect(e2eFakeWhatsappFile({ E2E: "1", E2E_FAKE_WHATSAPP_FILE: FILE })).toBeNull();
    expect(e2eFakeWhatsappFile({ ...OK, DATABASE_URL: "não é url" })).toBeNull();
  });

  it("sem E2E=1, desligado", () => {
    expect(e2eFakeWhatsappFile({ ...OK, E2E: undefined })).toBeNull();
    expect(e2eFakeWhatsappFile({ ...OK, E2E: "0" })).toBeNull();
  });

  it("qualquer variável RAILWAY_* desliga", () => {
    expect(e2eFakeWhatsappFile({ ...OK, RAILWAY_ENVIRONMENT_NAME: "production" })).toBeNull();
    expect(e2eFakeWhatsappFile({ ...OK, RAILWAY_PROJECT_ID: "x" })).toBeNull();
  });

  it("host, hostaddr ou dbname na query da URL desligam", () => {
    for (const q of ["host=db.prod.example.com", "hostaddr=10.0.0.5", "dbname=producao"])
      expect(e2eFakeWhatsappFile({ ...OK, DATABASE_URL: `${OK.DATABASE_URL}?${q}` })).toBeNull();
  });
});
