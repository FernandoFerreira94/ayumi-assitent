package br.app.bubbly.lock;

import static org.junit.Assert.assertEquals;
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

  @Test
  public void sairDoAppContaOTempo() {
    LockPolicy.Away away = new LockPolicy.Away();
    assertEquals(-1, away.leftAt());
    away.stopped(1_000, false);
    assertEquals(1_000, away.leftAt());
  }

  @Test
  public void telaDeSenhaQueConfirmouNaoContaTempo() {
    LockPolicy.Away away = new LockPolicy.Away();
    away.stopped(1_000, false);
    away.stopped(9_000, true); // a senha do celular abriu outra tela
    assertEquals(1_000, away.leftAt());
    away.answered(true);
    // Quem acabou de confirmar está aqui: a volta da tela de senha não pode cobrir de novo pelo tempo antigo.
    assertEquals(-1, away.leftAt());
  }

  @Test
  public void sairComOPedidoAbertoSemConfirmarContaDesdeASaida() {
    LockPolicy.Away away = new LockPolicy.Away();
    away.stopped(1_000, false);
    away.stopped(9_000, true);
    away.answered(false);
    assertEquals(9_000, away.leftAt());
  }

  @Test
  public void respostaSemTerSaidoNaoMudaNada() {
    LockPolicy.Away away = new LockPolicy.Away();
    away.answered(false);
    assertEquals(-1, away.leftAt());
  }
}
