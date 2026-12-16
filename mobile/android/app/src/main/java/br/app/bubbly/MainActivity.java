package br.app.bubbly;

import android.os.Bundle;
import br.app.bubbly.widget.WidgetPlugin;
import br.app.bubbly.widget.WidgetSyncJob;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(WidgetPlugin.class);
    super.onCreate(savedInstanceState);
  }

  /** O que a pessoa marcou no app aparece logo no widget. */
  @Override
  public void onStop() {
    super.onStop();
    WidgetSyncJob.refreshNow(this);
  }
}
