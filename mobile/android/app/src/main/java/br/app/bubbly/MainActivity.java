package br.app.bubbly;

import android.content.res.Configuration;
import android.os.Bundle;
import br.app.bubbly.lock.AppLock;
import br.app.bubbly.lock.LockPlugin;
import br.app.bubbly.widget.WidgetPlugin;
import br.app.bubbly.widget.WidgetSyncJob;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  private final AppLock appLock = new AppLock(this);

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(WidgetPlugin.class);
    registerPlugin(LockPlugin.class);
    super.onCreate(savedInstanceState);
    appLock.onCreate(); // antes do primeiro quadro: a capa entra antes de a página aparecer
  }

  @Override
  public void onStart() {
    super.onStart();
    appLock.onStart();
  }

  @Override
  public void onConfigurationChanged(Configuration newConfig) {
    super.onConfigurationChanged(newConfig);
    appLock.onConfigurationChanged();
  }

  /** O que a pessoa marcou no app aparece logo no widget. */
  @Override
  public void onStop() {
    super.onStop();
    appLock.onStop();
    WidgetSyncJob.refreshNow(this);
  }

  @Override
  public void onDestroy() {
    appLock.onDestroy();
    super.onDestroy();
  }

  public AppLock appLock() {
    return appLock;
  }
}
