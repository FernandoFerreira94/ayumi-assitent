package br.app.bubbly.lock;

import android.content.Context;
import android.content.SharedPreferences;

/** As duas escolhas deste aparelho. O arquivo fica fora das cópias de segurança (res/xml). */
final class LockStore {
  interface Kv {
    boolean get(String k);
    void put(boolean open, boolean actions);
    void clear();
  }

  private static final String K_OPEN = "open";
  private static final String K_ACTIONS = "actions";

  private final Kv kv;

  LockStore(Kv kv) {
    this.kv = kv;
  }

  static LockStore of(Context c) {
    final SharedPreferences sp = c.getApplicationContext().getSharedPreferences("bubbly_lock", Context.MODE_PRIVATE);
    return new LockStore(new Kv() {
      public boolean get(String k) { return sp.getBoolean(k, false); }
      public void put(boolean open, boolean actions) {
        sp.edit().putBoolean(K_OPEN, open).putBoolean(K_ACTIONS, actions).commit();
      }
      public void clear() { sp.edit().clear().commit(); }
    });
  }

  boolean open() { return kv.get(K_OPEN); }
  boolean actions() { return kv.get(K_ACTIONS); }
  void save(boolean open, boolean actions) { kv.put(open, actions); }
  void clear() { kv.clear(); }
}
