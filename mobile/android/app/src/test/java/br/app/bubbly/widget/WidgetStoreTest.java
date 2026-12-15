package br.app.bubbly.widget;

import static org.junit.Assert.*;

import java.util.HashMap;
import java.util.Map;
import org.junit.Before;
import org.junit.Test;

public class WidgetStoreTest {
  static class MemKv implements WidgetStore.Kv {
    final Map<String, String> m = new HashMap<>();
    public String get(String k) { return m.get(k); }
    public void putAll(Map<String, String> v) { m.putAll(v); }
    public void clear() { m.clear(); }
  }

  WidgetStore store;

  @Before public void setUp() {
    store = new WidgetStore(new MemKv());
    store.link("tokA", "ownerA", "https://x.app");
  }

  @Test public void linkGuardaDados() {
    assertEquals("tokA", store.token());
    assertEquals("ownerA", store.owner());
    assertEquals("https://x.app", store.baseUrl());
    assertNull(store.payload());
  }

  @Test public void savePayloadIfGravaComMesmaChave() {
    assertTrue(store.savePayloadIf("tokA", "{}"));
    assertEquals("{}", store.payload());
  }

  @Test public void savePayloadIfComChaveTrocadaNaoGrava() {
    assertFalse(store.savePayloadIf("outra", "{}"));
    assertNull(store.payload());
  }

  @Test public void savePayloadIfAposClearNaoGrava() {
    store.clear();
    assertFalse(store.savePayloadIf("tokA", "{}"));
    assertNull(store.payload());
  }

  @Test public void linkOutroOwnerZeraPayload() {
    store.savePayloadIf("tokA", "{}");
    store.link("tokB", "ownerB", "https://x.app");
    assertNull(store.payload());
    assertEquals("tokB", store.token());
  }

  @Test public void linkMesmoOwnerMantemPayload() {
    store.savePayloadIf("tokA", "{}");
    store.link("tokA2", "ownerA", "https://x.app");
    assertEquals("{}", store.payload());
    assertEquals("tokA2", store.token());
  }

  @Test public void clearIfComChaveVelhaNaoApaga() {
    assertFalse(store.clearIf("velha"));
    assertEquals("tokA", store.token());
  }

  @Test public void clearIfComChaveAtualApaga() {
    assertTrue(store.clearIf("tokA"));
    assertNull(store.token());
  }

  @Test public void clearDevolveChaveEZera() {
    store.savePayloadIf("tokA", "{}");
    assertEquals("tokA", store.clear());
    assertNull(store.token());
    assertNull(store.owner());
    assertNull(store.baseUrl());
    assertNull(store.payload());
    assertNull(store.clear());
  }
}
