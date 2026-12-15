package br.app.bubbly;

import android.os.Bundle;
import br.app.bubbly.widget.WidgetPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(WidgetPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
