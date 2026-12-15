package br.app.bubbly.widget;

import android.content.pm.ApplicationInfo;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "BubblyWidget")
public class WidgetPlugin extends Plugin {
  // Mesmo valor de server.url em mobile/capacitor.config.json; só entra se a config do app vier sem servidor.
  private static final String DEFAULT_SERVER = "https://app.bubbly.app.br";
  private static final Pattern TOKEN = Pattern.compile("^bub_[A-Za-z0-9_-]{43}$");

  private WidgetStore store() {
    return WidgetStore.of(getContext());
  }

  private String serverUrl() {
    String u = getBridge().getConfig().getServerUrl();
    return u == null || u.isEmpty() ? DEFAULT_SERVER : u;
  }

  private boolean debuggable() {
    return (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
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
    String base = baseUrl == null ? null : WidgetHttp.trustedBase(baseUrl, serverUrl(), debuggable());
    if (base == null) { call.reject("baseUrl inválida"); return; }
    store().link(token, owner, base);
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
