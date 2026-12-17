package br.app.bubbly.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import br.app.bubbly.MainActivity;
import br.app.bubbly.R;
import java.util.List;

/** Traduz um WidgetView em RemoteViews. Só usa views permitidas em RemoteViews. */
final class WidgetRenderer {
  enum Size { SMALL, MEDIUM, LARGE }

  private static final int WIDE_DP = 250;
  private static final int TALL_DP = 250;
  private static final int MESSAGE_PADDING_DP = 16;
  private static final int BOLHA_DP = 120;
  private static final int TEXT_MAX_DP = 170;
  private static final int TEXT_MIN_DP = 100;
  private static final String TAP_URI = "br.app.bubbly://agenda";

  private static final int[] LINE = {R.id.widget_line1, R.id.widget_line2, R.id.widget_line3};
  private static final int[] LINE_HOUR = {R.id.widget_line1_hour, R.id.widget_line2_hour, R.id.widget_line3_hour};
  private static final int[] LINE_CLIENT = {R.id.widget_line1_client, R.id.widget_line2_client, R.id.widget_line3_client};
  private static final int[] LINE_SERVICE = {R.id.widget_line1_service, R.id.widget_line2_service, R.id.widget_line3_service};
  /** Divisor antes da linha 2 e da linha 3. */
  private static final int[] DIVIDER = {R.id.widget_div2, R.id.widget_div3};

  private WidgetRenderer() {}

  /** Retrato: largura mínima e altura máxima que a tela inicial informa. 0 = desconhecido, vira médio. */
  static Size sizeOf(int minWidthDp, int maxHeightDp) {
    if (minWidthDp > 0 && minWidthDp < WIDE_DP) return Size.SMALL;
    if (maxHeightDp >= TALL_DP) return Size.LARGE;
    return Size.MEDIUM;
  }

  static RemoteViews render(Context c, WidgetView v, int minWidthDp, int maxHeightDp) {
    Size size = sizeOf(minWidthDp, maxHeightDp);
    RemoteViews rv;
    switch (v.kind) {
      case NEXT:
      case NOW:
        rv = size == Size.SMALL ? small(c, v) : size == Size.MEDIUM ? medium(c, v) : large(c, v);
        break;
      default:
        rv = message(c, v, minWidthDp);
    }
    rv.setOnClickPendingIntent(android.R.id.background, tap(c));
    return rv;
  }

  private static RemoteViews small(Context c, WidgetView v) {
    RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget_small);
    rv.setTextViewText(R.id.widget_label, v.label);
    rv.setTextViewText(R.id.widget_hour, v.hour);
    rv.setTextViewText(R.id.widget_client, v.client);
    rv.setTextViewText(R.id.widget_right, v.right);
    return rv;
  }

  private static RemoteViews medium(Context c, WidgetView v) {
    RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget_medium);
    rv.setTextViewText(R.id.widget_label, v.label);
    rv.setTextViewText(R.id.widget_hour, v.hour);
    rv.setTextViewText(R.id.widget_client, v.client);
    rv.setTextViewText(R.id.widget_service, v.service);
    rv.setTextViewText(R.id.widget_right, v.right);
    boolean hasLines = !v.lines.isEmpty();
    rv.setViewVisibility(R.id.widget_lines, hasLines ? View.VISIBLE : View.GONE);
    rv.setViewVisibility(R.id.widget_footer, hasLines ? View.GONE : View.VISIBLE);
    rv.setTextViewText(R.id.widget_footer, v.footer);
    fillLines(rv, v.lines, false);
    return rv;
  }

  private static RemoteViews large(Context c, WidgetView v) {
    RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget_large);
    rv.setTextViewText(R.id.widget_label, v.label);
    rv.setTextViewText(R.id.widget_right, v.right);
    rv.setTextViewText(R.id.widget_hour, v.hour);
    rv.setTextViewText(R.id.widget_client, v.client);
    rv.setTextViewText(R.id.widget_service, v.service);
    rv.setTextViewText(R.id.widget_footer, v.footer);
    rv.setViewVisibility(R.id.widget_lines, v.lines.isEmpty() ? View.GONE : View.VISIBLE);
    fillLines(rv, v.lines, true);
    return rv;
  }

  private static void fillLines(RemoteViews rv, List<WidgetView.Line> lines, boolean withService) {
    for (int i = 0; i < LINE.length; i++) {
      boolean on = i < lines.size();
      rv.setViewVisibility(LINE[i], on ? View.VISIBLE : View.GONE);
      if (i > 0) rv.setViewVisibility(DIVIDER[i - 1], on ? View.VISIBLE : View.GONE);
      if (!on) continue;
      WidgetView.Line l = lines.get(i);
      rv.setTextViewText(LINE_HOUR[i], l.hour);
      rv.setTextViewText(LINE_CLIENT[i], l.client);
      if (withService) {
        rv.setTextViewText(LINE_SERVICE[i], l.service);
        rv.setViewVisibility(LINE_SERVICE[i], l.service.isEmpty() ? View.GONE : View.VISIBLE);
      }
    }
  }

  private static RemoteViews message(Context c, WidgetView v, int minWidthDp) {
    RemoteViews rv = new RemoteViews(c.getPackageName(), R.layout.widget_message);
    rv.setViewVisibility(R.id.widget_label, v.label.isEmpty() ? View.GONE : View.VISIBLE);
    rv.setTextViewText(R.id.widget_label, v.label);
    rv.setTextViewText(R.id.widget_title, v.title);
    rv.setTextViewText(R.id.widget_footer, v.footer);
    boolean signedOut = v.kind == WidgetView.Kind.SIGNED_OUT;
    rv.setViewVisibility(R.id.widget_button, signedOut ? View.VISIBLE : View.GONE);
    if (signedOut) rv.setOnClickPendingIntent(R.id.widget_button, tap(c));

    boolean happy = v.kind == WidgetView.Kind.DONE;
    boolean bolha = (v.kind == WidgetView.Kind.FREE || happy) && minWidthDp >= WIDE_DP;
    rv.setViewVisibility(R.id.widget_bolha, bolha ? View.VISIBLE : View.GONE);
    if (bolha) {
      rv.setImageViewResource(R.id.widget_bolha, happy ? R.drawable.widget_bolha_feliz : R.drawable.widget_bolha);
      // O texto não passa por baixo da Bolha: no máximo 170 dp, e nunca menos de 100.
      int textDp = Math.max(TEXT_MIN_DP, Math.min(TEXT_MAX_DP, minWidthDp - 2 * MESSAGE_PADDING_DP - BOLHA_DP + 10));
      int rightDp = Math.max(0, minWidthDp - 2 * MESSAGE_PADDING_DP - textDp);
      rv.setViewPadding(R.id.widget_content, 0, 0, dp(c, rightDp), 0);
    } else {
      rv.setViewPadding(R.id.widget_content, 0, 0, 0, 0);
    }
    return rv;
  }

  private static int dp(Context c, int v) {
    return Math.round(v * c.getResources().getDisplayMetrics().density);
  }

  /** Toque no widget inteiro: intent explícito para a MainActivity, sem intent-filter novo. */
  private static PendingIntent tap(Context c) {
    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(TAP_URI));
    i.setClass(c, MainActivity.class);
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }
}
