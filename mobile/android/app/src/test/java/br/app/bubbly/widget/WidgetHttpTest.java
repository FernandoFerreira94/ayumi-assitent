package br.app.bubbly.widget;

import static org.junit.Assert.assertEquals;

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
}
