package br.app.bubbly.widget;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "BubblyWidget")
public class WidgetPlugin extends Plugin {
  private static final Pattern TOKEN = Pattern.compile("^bub_[A-Za-z0-9_-]{43}$");

  private WidgetStore store() {
    return WidgetStore.of(getContext());
  }

  /** Redesenha na hora (conta nova ou saída) e busca a agenda, sem esperar os 30 min. */
  private void refresh() {
    AgendaWidget.redraw(getContext());
    WidgetSyncJob.refreshNow(getContext());
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject r = new JSObject();
    r.put("owner", store().owner());
    call.resolve(r);
  }

  @PluginMethod
  public void link(PluginCall call) {
    String token = call.getString("token");
    String owner = call.getString("owner");
    String baseUrl = call.getString("baseUrl");
    if (token == null || !TOKEN.matcher(token).matches()) { call.reject("token inválido"); return; }
    if (owner == null || owner.isEmpty()) { call.reject("owner inválido"); return; }
    if (baseUrl == null || !(baseUrl.startsWith("https://") || baseUrl.startsWith("http://localhost:"))) {
      call.reject("baseUrl inválida");
      return;
    }
    store().link(token, owner, baseUrl);
    refresh();
    call.resolve();
  }

  @PluginMethod
  public void unlink(PluginCall call) {
    JSObject r = new JSObject();
    r.put("token", store().clear());
    refresh();
    call.resolve(r);
  }
}
