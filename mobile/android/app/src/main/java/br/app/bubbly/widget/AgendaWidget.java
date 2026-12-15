package br.app.bubbly.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Widget "Próximo horário". Desenha a última agenda guardada; a rede fica com o WidgetSyncJob. */
public final class AgendaWidget extends AppWidgetProvider {
  /** Alarme interno na virada de cada horário: só redesenha da memória, sem rede. */
  static final String ACTION_TICK = "br.app.bubbly.widget.TICK";
  private static final int TICK_REQUEST = 4103;

  @Override
  public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
    redraw(context);
    WidgetSyncJob.schedule(context);
    WidgetSyncJob.refreshNow(context);
  }

  @Override
  public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
    redraw(context);
  }

  @Override
  public void onDisabled(Context context) {
    WidgetSyncJob.cancel(context);
    cancelTick(context);
  }

  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent != null && ACTION_TICK.equals(intent.getAction())) {
      redraw(context);
      return;
    }
    super.onReceive(context, intent);
  }

  /** Redesenha todos os widgets com o que está guardado e reagenda o alarme da próxima virada. */
  static void redraw(Context context) {
    Context app = context.getApplicationContext();
    AppWidgetManager manager = AppWidgetManager.getInstance(app);
    int[] ids = manager.getAppWidgetIds(new ComponentName(app, AgendaWidget.class));
    if (ids.length == 0) {
      cancelTick(app);
      return;
    }
    WidgetStore store = WidgetStore.of(app);
    long now = System.currentTimeMillis();
    WidgetView view = WidgetView.of(store.token() != null, parse(store.payload()), now);
    for (int id : ids) {
      Bundle o = manager.getAppWidgetOptions(id);
      int w = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
      int h = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
      manager.updateAppWidget(id, WidgetRenderer.render(app, view, w, h));
    }
    scheduleTick(app, view.nextChange, now);
  }

  /** Payload ilegível vira "sem agenda", nunca erro na tela. */
  private static WidgetAgenda parse(String payload) {
    if (payload == null) return null;
    try {
      return WidgetAgenda.parse(payload);
    } catch (Exception e) {
      return null;
    }
  }

  private static PendingIntent tickIntent(Context c) {
    Intent i = new Intent(c, AgendaWidget.class).setAction(ACTION_TICK);
    return PendingIntent.getBroadcast(c, TICK_REQUEST, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }

  /** Alarme inexato e que não acorda o aparelho: se atrasar, a tela corrige na próxima vez que acordar. */
  private static void scheduleTick(Context c, long nextChange, long now) {
    AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
    if (am == null) return;
    if (nextChange <= 0) {
      am.cancel(tickIntent(c));
      return;
    }
    // Nunca marca no passado nem em laço apertado.
    am.set(AlarmManager.RTC, Math.max(nextChange, now + 1000L), tickIntent(c));
  }

  private static void cancelTick(Context c) {
    AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
    if (am != null) am.cancel(tickIntent(c));
  }
}
