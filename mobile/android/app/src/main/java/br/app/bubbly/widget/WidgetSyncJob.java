package br.app.bubbly.widget;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;

/** Busca a agenda no servidor: a cada 30 min (4101) e quando o app é usado (4102). Nunca loga chave nem corpo. */
public final class WidgetSyncJob extends JobService {
  private static final int ID_PERIODIC = 4101;
  private static final int ID_NOW = 4102;
  private static final long PERIOD_MS = 30L * 60_000L;

  static void schedule(Context c) {
    JobScheduler js = scheduler(c);
    if (js == null || js.getPendingJob(ID_PERIODIC) != null) return;
    js.schedule(new JobInfo.Builder(ID_PERIODIC, component(c))
        .setPeriodic(PERIOD_MS)
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .build());
  }

  /** Uma busca agora (quando houver rede). Nada se não há widget na tela ou chave guardada. */
  public static void refreshNow(Context c) {
    Context app = c.getApplicationContext();
    JobScheduler js = scheduler(app);
    if (js == null || WidgetStore.of(app).token() == null) return;
    int[] ids = AppWidgetManager.getInstance(app).getAppWidgetIds(new ComponentName(app, AgendaWidget.class));
    if (ids.length == 0) return;
    js.schedule(new JobInfo.Builder(ID_NOW, component(app))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .build());
  }

  static void cancel(Context c) {
    JobScheduler js = scheduler(c);
    if (js == null) return;
    js.cancel(ID_PERIODIC);
    js.cancel(ID_NOW);
  }

  private static JobScheduler scheduler(Context c) {
    return (JobScheduler) c.getApplicationContext().getSystemService(Context.JOB_SCHEDULER_SERVICE);
  }

  private static ComponentName component(Context c) {
    return new ComponentName(c.getApplicationContext(), WidgetSyncJob.class);
  }

  @Override
  public boolean onStartJob(final JobParameters params) {
    final Context app = getApplicationContext();
    new Thread(new Runnable() {
      @Override
      public void run() {
        try {
          sync(app);
        } catch (Exception e) {
          // Sem rede, timeout ou resposta estranha: mantém a última agenda (a mensagem pode conter a URL, então não vai para log).
        } finally {
          // Se o redesenho falhar, o job ainda precisa terminar: sem jobFinished ele fica preso e a exceção derruba o processo.
          try {
            AgendaWidget.redraw(app);
          } catch (Exception ignored) {
          }
          jobFinished(params, false);
        }
      }
    }, "bubbly-widget-sync").start();
    return true;
  }

  @Override
  public boolean onStopJob(JobParameters params) {
    return false;
  }

  /** A resposta só vale se a chave ainda é a mesma: savePayloadIf e clearIf descartam resposta atrasada de quem já saiu. */
  private static void sync(Context app) throws Exception {
    WidgetStore store = WidgetStore.of(app);
    String token = store.token();
    String base = store.baseUrl();
    if (token == null || base == null) return;
    WidgetHttp.Response r = WidgetHttp.fetch(base, token);
    switch (WidgetHttp.decide(r.status, r.body)) {
      case SAVE:
        store.savePayloadIf(token, r.body);
        break;
      case UNLINK:
        store.clearIf(token);
        break;
      default:
        break;
    }
  }
}
