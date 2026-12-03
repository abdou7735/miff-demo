import UIKit
import Capacitor

// Écran principal : l'appli web, plus les modules propres à MemoDoc.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ShareInboxPlugin())
    }
}
