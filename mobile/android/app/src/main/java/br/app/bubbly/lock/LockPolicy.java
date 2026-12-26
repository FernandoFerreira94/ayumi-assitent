package br.app.bubbly.lock;

/** Quando o bloqueio pede a confirmação. Java puro, sem Android, para testar. */
final class LockPolicy {
  static final long GRACE_MS = 300_000L;

  private LockPolicy() {}

  /**
   * leftAt e now vêm de elapsedRealtime (conta o celular dormindo e não muda com o ajuste de hora). leftAt = -1: app
   * aberto do zero. now menor que leftAt só acontece se o aparelho reiniciou.
   */
  static boolean shouldLock(boolean open, boolean secure, long leftAt, long now) {
    if (!open || !secure) return false;
    return leftAt < 0 || now < leftAt || now - leftAt >= GRACE_MS;
  }

  /** Desde quando a pessoa está fora. A tela da senha do celular não conta, a não ser que ela saia sem confirmar. */
  static final class Away {
    private long leftAt = -1;
    private long leftWhileAsking = -1;

    void stopped(long now, boolean asking) {
      if (asking) leftWhileAsking = now;
      else leftAt = now;
    }

    void answered(boolean confirmed) {
      if (confirmed) leftAt = -1; // está aqui: nada a contar até sair de novo
      else if (leftWhileAsking >= 0) leftAt = leftWhileAsking;
      leftWhileAsking = -1;
    }

    long leftAt() {
      return leftAt;
    }
  }
}
