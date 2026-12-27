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

  /**
   * Desde quando a pessoa está fora, e a decisão de cobrir quando ela volta. Vale também com um pedido aberto: a tela
   * da senha do Android antigo conta como saída, mas dentro da carência não faz nada.
   */
  static final class Away {
    private static final long COLD = -1; // app aberto do zero
    private static final long HERE = -2;

    private long since = COLD;

    void stopped(long now) {
      if (since == HERE) since = now;
    }

    /** Confirmou a identidade: está aqui, mesmo que a resposta chegue antes de a tela voltar. */
    void confirmed() {
      since = HERE;
    }

    /** Chame na volta. Avalia a ausência uma vez só: depois disso a pessoa está aqui até sair de novo. */
    boolean returned(boolean open, boolean secure, long now) {
      long left = since;
      since = HERE;
      return left != HERE && shouldLock(open, secure, left, now);
    }
  }
}
