package br.app.bubbly.widget;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Agenda devolvida pelo servidor (WidgetPayload v1). Java puro: só usa org.json. */
final class WidgetAgenda {
  static final class Item {
    final long start, end;
    final String hour, endHour, client, service;
    final boolean open;

    Item(long start, long end, String hour, String endHour, String client, String service, boolean open) {
      this.start = start;
      this.end = end;
      this.hour = hour;
      this.endHour = endHour;
      this.client = client;
      this.service = service;
      this.open = open;
    }
  }

  static final class Day {
    final long from, to;
    final List<Item> items;

    Day(long from, long to, List<Item> items) {
      this.from = from;
      this.to = to;
      this.items = Collections.unmodifiableList(items);
    }
  }

  final String seen;
  final long seenAt;
  final List<Day> days;

  private WidgetAgenda(String seen, long seenAt, List<Day> days) {
    this.seen = seen;
    this.seenAt = seenAt;
    this.days = Collections.unmodifiableList(days);
  }

  /** Recusa v != 1 ou menos de 2 dias (ex.: página de login do Wi-Fi devolvida com 200). */
  static WidgetAgenda parse(String json) throws JSONException {
    JSONObject root = new JSONObject(json);
    if (root.getInt("v") != 1) throw new JSONException("versao nao suportada");
    JSONArray arr = root.getJSONArray("dias");
    if (arr.length() != 2) throw new JSONException("esperados 2 dias");
    List<Day> days = new ArrayList<>();
    for (int d = 0; d < arr.length(); d++) {
      JSONObject o = arr.getJSONObject(d);
      JSONArray its = o.getJSONArray("itens");
      List<Item> items = new ArrayList<>();
      for (int k = 0; k < its.length(); k++) {
        JSONObject it = its.getJSONObject(k);
        items.add(new Item(
            it.getLong("i"), it.getLong("f"),
            it.optString("hora", ""), it.optString("fim", ""),
            it.optString("cliente", ""), it.optString("servico", ""),
            it.getBoolean("aberto")));
      }
      days.add(new Day(o.getLong("de"), o.getLong("ate"), items));
    }
    return new WidgetAgenda(root.optString("visto", ""), root.getLong("vistoEm"), days);
  }
}
