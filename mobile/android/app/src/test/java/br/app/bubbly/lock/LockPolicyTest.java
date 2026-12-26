package br.app.bubbly.lock;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LockPolicyTest {
  @Test
  public void pedeSoQuandoDeve() {
    assertTrue(LockPolicy.shouldLock(true, true, -1, 10)); // aberto do zero
    assertFalse(LockPolicy.shouldLock(true, true, 1_000, 300_999)); // voltou antes de 5 min
    assertTrue(LockPolicy.shouldLock(true, true, 1_000, 301_000)); // 5 min cravados
    assertFalse(LockPolicy.shouldLock(false, true, -1, 10)); // desligado
    assertFalse(LockPolicy.shouldLock(true, false, -1, 10)); // celular sem senha
    assertTrue(LockPolicy.shouldLock(true, true, 5_000, 1_000)); // relógio voltou: aparelho reiniciou
  }

  /** App aberto do zero, já desbloqueado: a pessoa está aqui. */
  private static LockPolicy.Away aberto() {
    LockPolicy.Away away = new LockPolicy.Away();
    away.returned(true, true, 0);
    return away;
  }

  private static boolean voltou(LockPolicy.Away away, long now) {
    return away.returned(true, true, now);
  }

  @Test
  public void abertoDoZeroCobreUmaVez() {
    LockPolicy.Away away = new LockPolicy.Away();
    assertTrue(voltou(away, 10));
    assertFalse(voltou(away, 20));
  }

  @Test
  public void contaDesdeASaida() {
    LockPolicy.Away away = aberto();
    away.stopped(1_000);
    assertFalse(voltou(away, 300_999));
    away.stopped(400_000);
    assertTrue(voltou(away, 700_000));
  }

  @Test
  public void saiuVoltouEMuitoDepoisNaoCobre() {
    LockPolicy.Away away = aberto();
    away.stopped(1_000);
    assertFalse(voltou(away, 11_000));
    // Cancelar um pedido 400 s depois não é saída: ninguém deixou o app.
    assertFalse(voltou(away, 400_000));
  }

  @Test
  public void voltouDepoisDaCarenciaComPedidoAbertoCobre() {
    LockPolicy.Away away = aberto();
    away.confirmed();
    away.stopped(10_000); // saiu com o pedido aberto
    assertTrue(voltou(away, 370_000));
  }

  @Test
  public void telaDeSenhaCurtaNaoCobre() {
    LockPolicy.Away away = aberto();
    away.stopped(9_000); // a senha do celular abriu outra tela
    assertFalse(voltou(away, 40_000));
  }

  @Test
  public void telaDeSenhaQueConfirmouAntesDaVoltaNaoCobre() {
    LockPolicy.Away away = aberto();
    away.stopped(9_000);
    away.confirmed();
    assertFalse(voltou(away, 900_000));
  }

  @Test
  public void doisStopsSemVoltaContamDoPrimeiro() {
    LockPolicy.Away away = aberto();
    away.stopped(1_000);
    away.stopped(200_000);
    assertTrue(voltou(away, 301_000));
  }
}
