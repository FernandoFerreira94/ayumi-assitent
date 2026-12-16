package br.app.bubbly.widget;

import static org.junit.Assert.*;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.json.JSONException;
import org.junit.Test;

public class WidgetViewTest {
  private static final long MIN = 60_000L;
  private static final long HOUR = 60 * MIN;
  // Meia-noite de 15/12/2026 em -03:00, fixa para não depender do fuso da máquina.
  private static final long D0 =
      OffsetDateTime.of(2026, 12, 15, 0, 0, 0, 0, ZoneOffset.ofHours(-3)).toInstant().toEpochMilli();
  private static final long D1 = D0 + 24 * HOUR;
  private static final long D2 = D1 + 24 * HOUR;

  private static long t(long dayStart, int h, int m) { return dayStart + h * HOUR + m * MIN; }

  private static String item(long i, long f, String hora, String fim, String cliente, String servico, boolean aberto) {
    return "{\"i\":" + i + ",\"f\":" + f + ",\"hora\":\"" + hora + "\",\"fim\":\"" + fim
        + "\",\"cliente\":\"" + cliente + "\",\"servico\":\"" + servico + "\",\"aberto\":" + aberto + "}";
  }

  private static String day(long de, String... itens) {
    return "{\"de\":" + de + ",\"ate\":" + (de + 24 * HOUR) + ",\"itens\":[" + String.join(",", itens) + "]}";
  }

  private static WidgetAgenda agenda(long vistoEm, String visto, String d0, String d1) throws JSONException {
    return WidgetAgenda.parse("{\"v\":1,\"visto\":\"" + visto + "\",\"vistoEm\":" + vistoEm + ",\"dias\":[" + d0 + "," + d1 + "]}");
  }

  private static String marina() { return item(t(D0, 14, 30), t(D0, 15, 30), "14h30", "15h30", "Marina", "Corte", true); }
  private static String julia() { return item(t(D0, 16, 0), t(D0, 17, 0), "16h", "17h", "Júlia", "Escova", true); }
  private static String carla() { return item(t(D0, 17, 0), t(D0, 18, 0), "17h", "18h", "Carla", "Manicure", true); }
  private static String renata() { return item(t(D0, 18, 30), t(D0, 19, 30), "18h30", "19h30", "Renata", "Coloração", true); }
  private static String paula() { return item(t(D1, 9, 0), t(D1, 10, 0), "9h", "10h", "Paula", "Corte", true); }

  private static WidgetAgenda full(long vistoEm, String visto) throws JSONException {
    return agenda(vistoEm, visto, day(D0, marina(), julia(), carla(), renata()), day(D1, paula()));
  }

  @Test public void next() throws Exception {
    long now = t(D0, 13, 10);
    WidgetView v = WidgetView.of(true, full(now, "13h10"), now);
    assertEquals(WidgetView.Kind.NEXT, v.kind);
    assertEquals("Próximo", v.label);
    assertEquals("14h30", v.hour);
    assertEquals("Marina", v.client);
    assertEquals("Corte", v.service);
    assertEquals("Faltam 4 hoje", v.right);
    assertEquals(3, v.lines.size());
    assertEquals("16h", v.lines.get(0).hour);
    assertEquals("Júlia", v.lines.get(0).client);
    assertEquals("Escova", v.lines.get(0).service);
    assertEquals("Amanhã começa às 9h, com Paula", v.footer);
  }

  @Test public void nextLast() throws Exception {
    long now = t(D0, 18, 10);
    WidgetView v = WidgetView.of(true, full(now, "18h10"), now);
    assertEquals(WidgetView.Kind.NEXT, v.kind);
    assertEquals("Renata", v.client);
    assertEquals("Último de hoje", v.right);
    assertEquals(0, v.lines.size());
  }

  @Test public void nowWithThreeAfter() throws Exception {
    long now = t(D0, 14, 45);
    WidgetView v = WidgetView.of(true, full(now, "14h45"), now);
    assertEquals(WidgetView.Kind.NOW, v.kind);
    assertEquals("Agora, até 15h30", v.label);
    assertEquals("Marina", v.client);
    assertEquals("Depois, faltam 3", v.right);
    assertEquals(3, v.lines.size());
  }

  @Test public void nowWithOneAfter() throws Exception {
    long now = t(D0, 18, 45);
    String d = day(D0, item(t(D0, 18, 0), t(D0, 19, 0), "18h", "19h", "Ana", "Corte", true),
        item(t(D0, 19, 30), t(D0, 20, 30), "19h30", "20h30", "Bia", "Corte", true));
    WidgetView v = WidgetView.of(true, agenda(now, "18h45", d, day(D1)), now);
    assertEquals(WidgetView.Kind.NOW, v.kind);
    assertEquals("Depois, falta 1", v.right);
  }

  @Test public void nowLast() throws Exception {
    long now = t(D0, 19, 0);
    WidgetView v = WidgetView.of(true, full(now, "19h"), now);
    assertEquals(WidgetView.Kind.NOW, v.kind);
    assertEquals("Renata", v.client);
    assertEquals("Último de hoje", v.right);
  }

  @Test public void staleSearchShowsVistoAs() throws Exception {
    long now = t(D0, 14, 20);
    WidgetView v = WidgetView.of(true, full(t(D0, 13, 10), "13h10"), now);
    assertEquals(WidgetView.Kind.NEXT, v.kind);
    assertEquals("Visto às 13h10", v.right);
  }

  @Test public void staleSearchOnNow() throws Exception {
    long now = t(D0, 14, 45);
    WidgetView v = WidgetView.of(true, full(t(D0, 13, 10), "13h10"), now);
    assertEquals(WidgetView.Kind.NOW, v.kind);
    assertEquals("Visto às 13h10", v.right);
  }

  @Test public void exactlySixtyMinutesIsNotStale() throws Exception {
    long now = t(D0, 14, 10);
    WidgetView v = WidgetView.of(true, full(t(D0, 13, 10), "13h10"), now);
    assertEquals("Faltam 4 hoje", v.right);
  }

  @Test public void searchBeforeDayStartIsVistoOntem() throws Exception {
    long now = t(D0, 8, 0);
    WidgetView v = WidgetView.of(true, full(t(D0, 0, 0) - 2 * HOUR, "22h"), now);
    assertEquals("Visto ontem", v.right);
  }

  @Test public void free() throws Exception {
    long now = t(D0, 10, 0);
    WidgetView v = WidgetView.of(true, agenda(now, "10h", day(D0), day(D1, paula())), now);
    assertEquals(WidgetView.Kind.FREE, v.kind);
    assertEquals("Hoje", v.label);
    assertEquals("Agenda livre", v.title);
    assertEquals("Amanhã começa às 9h, com Paula", v.footer);
  }

  @Test public void done() throws Exception {
    long now = t(D0, 20, 0);
    WidgetView v = WidgetView.of(true, full(now, "20h"), now);
    assertEquals(WidgetView.Kind.DONE, v.kind);
    assertEquals("Hoje", v.label);
    assertEquals("Tudo atendido", v.title);
    assertEquals("Foram 4 atendimentos. Amanhã começa às 9h.", v.footer);
  }

  @Test public void doneWithOne() throws Exception {
    long now = t(D0, 20, 0);
    WidgetView v = WidgetView.of(true, agenda(now, "20h", day(D0, marina()), day(D1, paula())), now);
    assertEquals(WidgetView.Kind.DONE, v.kind);
    assertEquals("Foi 1 atendimento. Amanhã começa às 9h.", v.footer);
  }

  @Test public void doneCountsClosedItemsToo() throws Exception {
    long now = t(D0, 12, 0);
    String closed = item(t(D0, 9, 0), t(D0, 10, 0), "9h", "10h", "Ana", "Corte", false);
    WidgetView v = WidgetView.of(true, agenda(now, "12h", day(D0, closed, closed), day(D1)), now);
    assertEquals(WidgetView.Kind.DONE, v.kind);
    assertEquals("Foram 2 atendimentos. Amanhã sem cliente marcado.", v.footer);
  }

  @Test public void tomorrowEmptyFooter() throws Exception {
    long now = t(D0, 13, 10);
    WidgetView v = WidgetView.of(true, agenda(now, "13h10", day(D0, marina()), day(D1)), now);
    assertEquals("Amanhã sem cliente marcado", v.footer);
  }

  @Test public void tomorrowUsesFirstOpenItem() throws Exception {
    long now = t(D0, 13, 10);
    String closed = item(t(D1, 8, 0), t(D1, 9, 0), "8h", "9h", "Zé", "Corte", false);
    WidgetView v = WidgetView.of(true, agenda(now, "13h10", day(D0, marina()), day(D1, closed, paula())), now);
    assertEquals("Amanhã começa às 9h, com Paula", v.footer);
  }

  @Test public void emptyWithoutAgenda() {
    WidgetView v = WidgetView.of(true, null, D0 + HOUR);
    assertEquals(WidgetView.Kind.EMPTY, v.kind);
    assertEquals("Sem agenda para mostrar", v.title);
    assertEquals("Abra o Bubbly para atualizar", v.footer);
    assertEquals(0L, v.nextChange);
  }

  @Test public void signedOut() throws Exception {
    long now = t(D0, 13, 10);
    WidgetView v = WidgetView.of(false, full(now, "13h10"), now);
    assertEquals(WidgetView.Kind.SIGNED_OUT, v.kind);
    assertEquals("Entre para ver sua agenda", v.title);
    assertEquals("O widget se liga sozinho depois.", v.footer);
    assertEquals(0L, v.nextChange);
  }

  @Test public void startsAtExactly14h30IsNow() throws Exception {
    long now = t(D0, 14, 30);
    WidgetView v = WidgetView.of(true, full(now, "14h30"), now);
    assertEquals(WidgetView.Kind.NOW, v.kind);
    assertEquals("Marina", v.client);
  }

  @Test public void endsAtExactly15h30IsNextWithJulia() throws Exception {
    long now = t(D0, 15, 30);
    WidgetView v = WidgetView.of(true, full(now, "15h30"), now);
    assertEquals(WidgetView.Kind.NEXT, v.kind);
    assertEquals("Júlia", v.client);
  }

  @Test public void nextChangeBeforeFirst() throws Exception {
    long now = t(D0, 13, 10);
    assertEquals(t(D0, 14, 30), WidgetView.of(true, full(now, "13h10"), now).nextChange);
  }

  @Test public void nextChangeDuringFirst() throws Exception {
    long now = t(D0, 14, 45);
    assertEquals(t(D0, 15, 30), WidgetView.of(true, full(now, "14h45"), now).nextChange);
  }

  @Test public void nextChangeAfterLastIsEndOfDay() throws Exception {
    long now = t(D0, 20, 0);
    assertEquals(D1, WidgetView.of(true, full(now, "20h"), now).nextChange);
  }

  @Test public void twoOverlappingOpenMainIsFirstAndOtherIsNotListed() throws Exception {
    long now = t(D0, 14, 45);
    String a = item(t(D0, 14, 30), t(D0, 15, 30), "14h30", "15h30", "Marina", "Corte", true);
    String b = item(t(D0, 14, 30), t(D0, 15, 0), "14h30", "15h", "Lia", "Unha", true);
    String c = item(t(D0, 16, 0), t(D0, 17, 0), "16h", "17h", "Júlia", "Escova", true);
    WidgetView v = WidgetView.of(true, agenda(now, "14h45", day(D0, a, b, c), day(D1)), now);
    assertEquals(WidgetView.Kind.NOW, v.kind);
    assertEquals("Marina", v.client);
    assertEquals(1, v.lines.size());
    assertEquals("Júlia", v.lines.get(0).client);
    assertEquals("Depois, falta 1", v.right);
  }

  @Test public void closedItemWithFutureEndIsSkipped() throws Exception {
    long now = t(D0, 14, 45);
    String closed = item(t(D0, 14, 30), t(D0, 15, 30), "14h30", "15h30", "Marina", "Corte", false);
    WidgetView v = WidgetView.of(true, agenda(now, "14h45", day(D0, closed, julia()), day(D1)), now);
    assertEquals(WidgetView.Kind.NEXT, v.kind);
    assertEquals("Júlia", v.client);
    assertEquals("Último de hoje", v.right);
  }

  @Test public void nextDayWithoutNewSearch() throws Exception {
    long visto = t(D0, 13, 10);
    long now = t(D1, 8, 0);
    WidgetView v = WidgetView.of(true, full(visto, "13h10"), now);
    assertEquals(WidgetView.Kind.NEXT, v.kind);
    assertEquals("Paula", v.client);
    assertEquals("Visto ontem", v.right);
    assertEquals("", v.footer);
    assertEquals(t(D1, 9, 0), v.nextChange);
  }

  @Test public void twoDaysLaterIsEmpty() throws Exception {
    long now = t(D2, 8, 0);
    WidgetView v = WidgetView.of(true, full(t(D0, 13, 10), "13h10"), now);
    assertEquals(WidgetView.Kind.EMPTY, v.kind);
    assertEquals("Sem agenda para mostrar", v.title);
  }

  @Test public void textFieldsNeverNull() throws Exception {
    long now = t(D0, 13, 10);
    WidgetView v = WidgetView.of(true, full(now, "13h10"), now);
    assertEquals("", v.title);
    WidgetView e = WidgetView.of(true, null, now);
    assertEquals("", e.label);
    assertEquals("", e.client);
    assertEquals("", e.right);
    assertTrue(e.lines.isEmpty());
  }

  @Test(expected = JSONException.class) public void parseRejectsHtml() throws Exception { WidgetAgenda.parse("<html>"); }
  @Test(expected = JSONException.class) public void parseRejectsEmptyObject() throws Exception { WidgetAgenda.parse("{}"); }
  @Test(expected = JSONException.class) public void parseRejectsV2() throws Exception { WidgetAgenda.parse("{\"v\":2}"); }
  @Test(expected = JSONException.class) public void parseRejectsOneDay() throws Exception {
    WidgetAgenda.parse("{\"v\":1,\"visto\":\"10h\",\"vistoEm\":1,\"dias\":[" + day(D0) + "]}");
  }
}
