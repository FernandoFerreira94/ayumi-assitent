import Capacitor

/// Registra os plugins que moram no próprio app (os de pacote o Capacitor registra sozinho).
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(SiriPlugin())
        bridge?.registerPluginInstance(LockPlugin())
        bridge?.registerPluginInstance(WidgetPlugin())
    }
}
