package br.app.bubbly.lock;

import br.app.bubbly.MainActivity;
import br.app.bubbly.R;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.function.Consumer;

/** Contrato em src/features/native/lock.ts. Os métodos chegam fora da thread principal. */
@CapacitorPlugin(name = "BubblyLock")
public class LockPlugin extends Plugin {
  private void onMain(Consumer<AppLock> work) {
    MainActivity main = (MainActivity) getActivity();
    main.runOnUiThread(() -> work.accept(main.appLock()));
  }

  private static JSObject ok(boolean value) {
    JSObject r = new JSObject();
    r.put("ok", value);
    return r;
  }

  @PluginMethod
  public void status(PluginCall call) {
    onMain(lock -> {
      lock.dropIfInsecure();
      JSObject r = new JSObject();
      r.put("available", lock.secure());
      r.put("kind", "generic");
      r.put("open", lock.store().open());
      r.put("actions", lock.store().actions());
      call.resolve(r);
    });
  }

  @PluginMethod
  public void setOptions(PluginCall call) {
    Boolean open = call.getBoolean("open");
    Boolean actions = call.getBoolean("actions");
    if (open == null || actions == null) { call.reject("opções inválidas"); return; }
    onMain(lock -> {
      lock.dropIfInsecure();
      // Sem senha no celular não há como ligar; desligar já aconteceu.
      if (!lock.secure()) { call.resolve(ok(!open && !actions)); return; }
      if (lock.asking()) { call.resolve(ok(false)); return; }
      lock.authenticate(getContext().getString(R.string.lock_options_reason), confirmed -> {
        boolean saved = confirmed && lock.secure();
        if (saved) {
          lock.store().save(open, actions);
          lock.applyRecents();
        }
        call.resolve(ok(saved));
      });
    });
  }

  @PluginMethod
  public void confirm(PluginCall call) {
    String reason = call.getString("reason", "");
    onMain(lock -> {
      lock.dropIfInsecure();
      if (!lock.store().actions()) { call.resolve(ok(true)); return; }
      lock.authenticate(reason, confirmed -> call.resolve(ok(confirmed)));
    });
  }

  @PluginMethod
  public void reset(PluginCall call) {
    onMain(lock -> {
      lock.store().clear();
      lock.applyRecents();
      call.resolve();
    });
  }
}
