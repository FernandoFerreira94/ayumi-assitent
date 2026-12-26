package br.app.bubbly.lock;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class LockStoreTest {
  private static final class MemoryKv implements LockStore.Kv {
    final Map<String, Boolean> map = new HashMap<>();
    public boolean get(String k) { return Boolean.TRUE.equals(map.get(k)); }
    public void put(boolean open, boolean actions) { map.put("open", open); map.put("actions", actions); }
    public void clear() { map.clear(); }
  }

  @Test
  public void comecaDesligado() {
    LockStore s = new LockStore(new MemoryKv());
    assertFalse(s.open());
    assertFalse(s.actions());
  }

  @Test
  public void guardaAsDuasEscolhasSeparadasELimpa() {
    LockStore s = new LockStore(new MemoryKv());
    s.save(true, false);
    assertTrue(s.open());
    assertFalse(s.actions());
    s.save(false, true);
    assertFalse(s.open());
    assertTrue(s.actions());
    s.clear();
    assertFalse(s.open());
    assertFalse(s.actions());
  }
}
