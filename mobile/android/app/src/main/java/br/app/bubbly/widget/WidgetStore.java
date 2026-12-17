package br.app.bubbly.widget;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.HashMap;
import java.util.Map;

/** Guarda a chave do widget e a última agenda. Job e plugin criam instâncias diferentes, então o lock é estático. */
final class WidgetStore {
  interface Kv {
    String get(String k);
    void putAll(Map<String, String> v);
    void clear();
  }

  private static final Object LOCK = new Object();
  private static final String K_TOKEN = "token";
  private static final String K_OWNER = "owner";
  private static final String K_BASE = "baseUrl";
  private static final String K_PAYLOAD = "payload";

  private final Kv kv;

  WidgetStore(Kv kv) {
    this.kv = kv;
  }

  static WidgetStore of(Context c) {
    final SharedPreferences sp = c.getApplicationContext().getSharedPreferences("bubbly_widget", Context.MODE_PRIVATE);
    return new WidgetStore(new Kv() {
      public String get(String k) { return sp.getString(k, null); }
      public void putAll(Map<String, String> v) {
        SharedPreferences.Editor e = sp.edit();
        for (Map.Entry<String, String> en : v.entrySet()) {
          if (en.getValue() == null) e.remove(en.getKey()); else e.putString(en.getKey(), en.getValue());
        }
        e.commit();
      }
      public void clear() { sp.edit().clear().commit(); }
    });
  }

  /** Conta diferente apaga o payload antigo. */
  void link(String token, String owner, String baseUrl) {
    synchronized (LOCK) {
      Map<String, String> m = new HashMap<>();
      m.put(K_TOKEN, token);
      m.put(K_OWNER, owner);
      m.put(K_BASE, baseUrl);
      String atual = kv.get(K_OWNER);
      if (atual == null || !atual.equals(owner)) m.put(K_PAYLOAD, null);
      kv.putAll(m);
    }
  }

  String token() { synchronized (LOCK) { return kv.get(K_TOKEN); } }
  String owner() { synchronized (LOCK) { return kv.get(K_OWNER); } }
  String baseUrl() { synchronized (LOCK) { return kv.get(K_BASE); } }
  String payload() { synchronized (LOCK) { return kv.get(K_PAYLOAD); } }

  /** Só grava se a chave ainda é a mesma (resposta atrasada de quem já saiu da conta não regrava). */
  boolean savePayloadIf(String token, String payload) {
    synchronized (LOCK) {
      String atual = kv.get(K_TOKEN);
      if (token == null || atual == null || !atual.equals(token)) return false;
      Map<String, String> m = new HashMap<>();
      m.put(K_PAYLOAD, payload);
      kv.putAll(m);
      return true;
    }
  }

  boolean clearIf(String token) {
    synchronized (LOCK) {
      String atual = kv.get(K_TOKEN);
      if (token == null || atual == null || !atual.equals(token)) return false;
      kv.clear();
      return true;
    }
  }

  /** Devolve a chave que havia, ou null. */
  String clear() {
    synchronized (LOCK) {
      String atual = kv.get(K_TOKEN);
      kv.clear();
      return atual;
    }
  }
}
