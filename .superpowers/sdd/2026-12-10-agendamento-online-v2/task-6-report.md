# Task 6 report
Status: done. Commit: feat(agendamento-online): ao aprovar, escolher sinal, total ou sem pagamento.
- approval.ts: ApprovePay + approvePublicBooking(tx,id,pay). deposit/full keep pending_confirmation with deposit_requested_cents; VALIDATION outside 1..price/non-integer; PAY_NO_WAY when deposit_mode=pix_key and no key (atomic, nothing changes).
- actions.ts: approvePublicBookingAction(id, pay?) (zod), approveInfoAction(id) with payMethod and pixConfigured.
- ApproveSheet.tsx (vaul, radio, maskMoney, 16px input, loading, notify.problem), PayMethodLine.tsx (pix/wallet icon, "Recebe por: ...", disabled + hint/link when Pix has no key).
- NotificationsSheet: Aprovar closes the bell dialog (native dialog top layer would hide the vaul portal) and opens the sheet; Recusar unchanged.
- Tests: db 18/18 (5 new), e2e agendamento-online 26/26 (new bell test, iphone + desktop), typecheck ok, lint 0 errors.
- Concerns: graphify CLI not installed (update not run); the Pix key itself is not shown (only "Chave Pix"); screenshot is gitignored. mercadopago mode without active account is not blocked (sendBookingNow falls back).
