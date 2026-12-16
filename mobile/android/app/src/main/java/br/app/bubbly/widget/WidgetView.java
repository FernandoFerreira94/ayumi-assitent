package br.app.bubbly.widget;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** O que o widget mostra em um instante. Java puro, sem Android: testável na JVM. */
final class WidgetView {
  enum Kind { SIGNED_OUT, EMPTY, FREE, DONE, NEXT, NOW }

  static final class Line {
    final String hour, client, service;

    Line(String hour, String client, String service) {
      this.hour = hour;
      this.client = client;
      this.service = service;
    }
  }

  private static final long STALE_MS = 60L * 60_000L;
  private static final int MAX_LINES = 3;

  final Kind kind;
  final String label, hour, client, service, right, title, footer;
  final List<Line> lines;
  /** ms do próximo instante em que a tela muda; 0 = nenhum. */
  final long nextChange;

  private WidgetView(Kind kind, String label, String hour, String client, String service, String right,
      String title, String footer, List<Line> lines, long nextChange) {
    this.kind = kind;
    this.label = label;
    this.hour = hour;
    this.client = client;
    this.service = service;
    this.right = right;
    this.title = title;
    this.footer = footer;
    this.lines = Collections.unmodifiableList(lines);
    this.nextChange = nextChange;
  }

  private static WidgetView text(Kind kind, String label, String title, String footer, long nextChange) {
    return new WidgetView(kind, label, "", "", "", "", title, footer, new ArrayList<Line>(), nextChange);
  }

  static WidgetView of(boolean linked, WidgetAgenda agenda, long now) {
    if (!linked) {
      return text(Kind.SIGNED_OUT, "", "Entre para ver sua agenda", "O widget se liga sozinho depois.", 0);
    }
    int idx = agenda == null ? -1 : dayIndex(agenda, now);
    if (idx < 0) {
      return text(Kind.EMPTY, "", "Sem agenda para mostrar", "Abra o Bubbly para atualizar", 0);
    }
    WidgetAgenda.Day today = agenda.days.get(idx);
    WidgetAgenda.Day tomorrow = idx + 1 < agenda.days.size() ? agenda.days.get(idx + 1) : null;
    long nextChange = nextChange(today, now);

    WidgetAgenda.Item main = null;
    for (WidgetAgenda.Item it : today.items) {
      if (it.open && it.end > now) { main = it; break; }
    }
    if (main == null) {
      if (today.items.isEmpty()) {
        return text(Kind.FREE, "Hoje", "Agenda livre", tomorrowFooter(tomorrow, true), nextChange);
      }
      int n = today.items.size();
      String count = n == 1 ? "Foi 1 atendimento." : "Foram " + n + " atendimentos.";
      String next = tomorrowFooter(tomorrow, false);
      return text(Kind.DONE, "Hoje", "Tudo atendido", next.isEmpty() ? count : count + " " + next, nextChange);
    }

    List<Line> lines = new ArrayList<>();
    int later = 0;
    for (WidgetAgenda.Item it : today.items) {
      if (it == main || !it.open || it.start <= now) continue;
      later++;
      if (lines.size() < MAX_LINES) lines.add(new Line(it.hour, it.client, it.service));
    }

    boolean ongoing = main.start <= now;
    String label;
    String right;
    if (ongoing) {
      label = "Agora, até " + main.endHour;
      right = later == 0 ? "Último de hoje" : "Depois, " + (later == 1 ? "falta 1" : "faltam " + later);
    } else {
      label = "Próximo";
      right = later == 0 ? "Último de hoje" : "Faltam " + (later + 1) + " hoje";
    }
    if (now - agenda.seenAt > STALE_MS) {
      right = agenda.seenAt < today.from ? "Visto ontem" : "Visto às " + agenda.seen;
    }
    return new WidgetView(ongoing ? Kind.NOW : Kind.NEXT, label, main.hour, main.client, main.service,
        right, "", tomorrowFooter(tomorrow, true), lines, nextChange);
  }

  /** O dia de hoje é o que tem de <= now < ate. */
  private static int dayIndex(WidgetAgenda agenda, long now) {
    for (int i = 0; i < agenda.days.size(); i++) {
      WidgetAgenda.Day d = agenda.days.get(i);
      if (d.from <= now && now < d.to) return i;
    }
    return -1;
  }

  /** Menor instante futuro entre início/fim dos abertos e o fim do dia. */
  private static long nextChange(WidgetAgenda.Day today, long now) {
    long best = today.to;
    for (WidgetAgenda.Item it : today.items) {
      if (!it.open) continue;
      if (it.start > now && it.start < best) best = it.start;
      if (it.end > now && it.end < best) best = it.end;
    }
    return best;
  }

  /** Dia desconhecido: "". Sem nome em DONE (withClient = false), com ponto final. */
  private static String tomorrowFooter(WidgetAgenda.Day tomorrow, boolean withClient) {
    if (tomorrow == null) return "";
    WidgetAgenda.Item first = null;
    for (WidgetAgenda.Item it : tomorrow.items) {
      if (it.open) { first = it; break; }
    }
    if (withClient) {
      return first == null ? "Amanhã sem cliente marcado" : "Amanhã começa às " + first.hour + ", com " + first.client;
    }
    return first == null ? "Amanhã sem cliente marcado." : "Amanhã começa às " + first.hour + ".";
  }
}
