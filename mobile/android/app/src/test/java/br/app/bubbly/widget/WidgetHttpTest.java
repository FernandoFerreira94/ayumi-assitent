package br.app.bubbly.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class WidgetHttpTest {
  private static final String VALID =
      "{\"v\":1,\"visto\":\"13h10\",\"vistoEm\":1000,\"dias\":["
          + "{\"de\":0,\"ate\":86400000,\"itens\":[]},{\"de\":86400000,\"ate\":172800000,\"itens\":[]}]}";

  @Test public void okComPayloadValidoSalva() {
    assertEquals(WidgetHttp.Outcome.SAVE, WidgetHttp.decide(200, VALID));
  }

  @Test public void okComHtmlDeWifiMantem() {
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(200, "<html><body>Entre no Wi-Fi</body></html>"));
  }

  @Test public void okComCorpoVazioOuNuloMantem() {
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(200, ""));
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(200, null));
  }

  @Test public void desligadoDesfazOVinculo() {
    assertEquals(WidgetHttp.Outcome.UNLINK, WidgetHttp.decide(401, "{\"erro\":\"desligado\"}"));
  }

  @Test public void u401ComHtmlMantem() {
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(401, "<html>login</html>"));
  }

  @Test public void u401ComOutroErroMantem() {
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(401, "{\"erro\":\"outro\"}"));
  }

  @Test public void redirecionamentoELimiteEFalhaMantem() {
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(302, ""));
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(429, "{\"erro\":\"limite\"}"));
    assertEquals(WidgetHttp.Outcome.KEEP, WidgetHttp.decide(500, "{\"erro\":\"falha\"}"));
  }

  private static final String SERVER = "https://app.bubbly.app.br";

  @Test public void baseRejeitaHostsFalsos() {
    String[] ruins = {
      "http://localhost:1@evil.com", "https://evil.com", "https://app.bubbly.app.br.evil.com",
      "https://app.bubbly.app.br@evil.com", "https://app.bubbly.app.br/x", "https://app.bubbly.app.br?a=1",
      "https://app.bubbly.app.br#f", "https://app.bubbly.app.br:8443", "http://app.bubbly.app.br", "lixo ::", "",
    };
    for (String b : ruins) {
      assertNull(b, WidgetHttp.trustedBase(b, SERVER, false));
      assertNull(b, WidgetHttp.trustedBase(b, SERVER, true));
    }
  }

  @Test public void baseAceitaOHostRealENormaliza() {
    assertEquals(SERVER, WidgetHttp.trustedBase(SERVER, SERVER, false));
    assertEquals(SERVER, WidgetHttp.trustedBase("https://APP.bubbly.app.br/", SERVER, false));
    assertEquals(SERVER, WidgetHttp.trustedBase("https://app.bubbly.app.br:443", SERVER, false));
  }

  @Test public void baseLocalSoEmDebug() {
    assertNull(WidgetHttp.trustedBase("http://localhost:3000", SERVER, false));
    assertNull(WidgetHttp.trustedBase("http://10.0.2.2:3000", SERVER, false));
    assertEquals("http://localhost:3000", WidgetHttp.trustedBase("http://localhost:3000", SERVER, true));
    assertEquals("http://10.0.2.2:3000", WidgetHttp.trustedBase("http://10.0.2.2:3000/", SERVER, true));
  }
}
