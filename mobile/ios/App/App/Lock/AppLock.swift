import LocalAuthentication
import UIKit

/// A capa que esconde a agenda e a confirmação do celular. Ninguém fica trancado para fora: sem senha no
/// celular, o bloqueio se desliga e a capa sai.
@MainActor
final class AppLock {
    static let shared = AppLock()
    static let unlockReason = "Para abrir o Bubbly"
    static let optionsReason = "Confirme para mudar o bloqueio"

    private weak var scene: UIWindowScene?
    private var cover: UIWindow?
    /// Hora em que o app foi para o fundo. Vale uma volta só.
    private var leftAt: UInt64?
    private var inBackground = false
    /// Falta confirmar. A capa também aparece sem isto, só para a foto da lista de apps.
    private var locked = false
    /// Um pedido automático por ida ao fundo: fechar o Face ID também deixa o app ativo de novo.
    private var asked = false
    private var active = false
    private var context: LAContext?
    private var attempt = 0
    private var pending: ((Bool) -> Void)?

    private init() {
        // A página por baixo pode focar um campo sozinha, e o teclado passaria por cima da capa.
        _ = NotificationCenter.default.addObserver(
            forName: UIResponder.keyboardDidShowNotification, object: nil, queue: .main
        ) { _ in
            Task { @MainActor in AppLock.shared.dismissKeyboardIfCovered() }
        }
    }

    /// now e leftAt vêm do relógio que conta o celular dormindo e não muda com o ajuste de hora.
    /// leftAt nil: app aberto do zero. now menor que leftAt só acontece se o aparelho reiniciou.
    static func shouldLock(open: Bool, secure: Bool, leftAt: UInt64?, now: UInt64) -> Bool {
        guard open, secure else { return false }
        guard let leftAt = leftAt else { return true }
        return now < leftAt || now - leftAt >= 300 * 1_000_000_000
    }

    func attach(_ scene: UIWindowScene) {
        // Cena nova é abertura do zero, mesmo que o processo seja o mesmo.
        context?.invalidate()
        context = nil
        active = false
        inBackground = false
        answer(false)
        hideCover()
        self.scene = scene
        leftAt = nil
        asked = false
        dropIfInsecure()
        locked = Self.shouldLock(open: LockStore.open, secure: secure(), leftAt: nil, now: now())
        if locked { showCover() }
    }

    func didEnterBackground() {
        inBackground = true
        active = false
        asked = false
        leftAt = now()
        dropIfInsecure()
        if LockStore.open { showCover() }
    }

    func willEnterForeground() {
        inBackground = false
        dropIfInsecure()
        // Abertura do zero: attach já decidiu.
        guard let left = leftAt else { return }
        leftAt = nil
        if Self.shouldLock(open: LockStore.open, secure: secure(), leftAt: left, now: now()) { locked = true }
        if locked { showCover() } else { hideCover() }
    }

    func didBecomeActive() {
        active = true
        dropIfInsecure()
        askOnce()
    }

    /// done recebe true se a pessoa confirmou (ou se o celular não tem mais senha). Com um pedido aberto, false.
    func authenticate(reason: String, done: @escaping (Bool) -> Void) {
        guard secure() else {
            disable()
            done(true)
            return
        }
        guard pending == nil else {
            done(false)
            return
        }
        pending = done
        attempt += 1
        let current = attempt
        let context = LAContext()
        self.context = context
        // Motivo vazio derruba o app.
        let text = reason.isEmpty ? Self.unlockReason : reason
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: text) { success, error in
            let code = (error as NSError?)?.code
            Task { @MainActor in AppLock.shared.finished(current, success: success, code: code) }
        }
    }

    /// Só o erro "sem senha" libera. Qualquer outro mantém o bloqueio.
    func secure() -> Bool {
        var error: NSError?
        if LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) { return true }
        return error?.code != LAError.Code.passcodeNotSet.rawValue
    }

    /// Celular sem senha não tem como confirmar: desliga o que estava ligado.
    func dropIfInsecure() {
        if !secure() && (LockStore.open || LockStore.actions || locked || cover != nil) { disable() }
    }

    private func disable() {
        LockStore.clear()
        release()
    }

    private func release() {
        locked = false
        // No fundo a capa fica para a foto, e a hora da saída continua valendo: a volta decide.
        guard !inBackground else { return }
        leftAt = nil
        hideCover()
    }

    private func finished(_ number: Int, success: Bool, code: Int?) {
        // Resposta de um pedido que já foi trocado não vale.
        guard number == attempt, pending != nil else { return }
        context = nil
        if success {
            answer(true)
        } else if code == LAError.Code.passcodeNotSet.rawValue || !secure() {
            disable()
            answer(true)
        } else {
            answer(false)
        }
    }

    private func answer(_ confirmed: Bool) {
        if confirmed { release() }
        guard let done = pending else { return }
        pending = nil
        done(confirmed)
        // A capa entrou por cima de um pedido aberto que acabou sem confirmar: falta o de desbloqueio.
        if !confirmed { askOnce() }
    }

    private func askOnce() {
        guard locked, active, !asked, pending == nil else { return }
        unlock()
    }

    private func unlock() {
        asked = true
        // Quem libera é o sucesso ou disable().
        authenticate(reason: Self.unlockReason) { _ in }
    }

    private func unlockTapped() {
        asked = true
        // Se um pedido ficou sem resposta, o toque não pode ficar mudo.
        context?.invalidate()
        context = nil
        answer(false)
        unlock()
    }

    private func now() -> UInt64 {
        clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)
    }

    private var appWindow: UIWindow? {
        (scene?.delegate as? SceneDelegate)?.window
    }

    private func showCover() {
        guard cover == nil, let scene = scene else { return }
        UIView.performWithoutAnimation { _ = self.appWindow?.endEditing(true) }
        let controller = LockViewController()
        controller.appRoot = appWindow?.rootViewController
        controller.onUnlock = { [weak self] in self?.unlockTapped() }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = UIWindow.Level.alert + 1
        window.rootViewController = controller
        window.makeKeyAndVisible()
        // A foto da lista de apps sai logo depois: o desenho tem que estar pronto.
        window.layoutIfNeeded()
        cover = window
        // Leitor de tela não alcança a página coberta.
        appWindow?.accessibilityElementsHidden = true
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }

    private func hideCover() {
        guard let window = cover else { return }
        cover = nil
        window.isHidden = true
        appWindow?.accessibilityElementsHidden = false
        appWindow?.makeKey()
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }

    private func dismissKeyboardIfCovered() {
        if cover != nil { appWindow?.endEditing(true) }
    }
}

private final class LockViewController: UIViewController {
    weak var appRoot: UIViewController?
    var onUnlock: (() -> Void)?

    private let purple = UIColor(red: 0x6D / 255, green: 0x4A / 255, blue: 1, alpha: 1)

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    /// As mesmas posições do app, que o Capacitor lê do Info.plist.
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        appRoot?.supportedInterfaceOrientations ?? .portrait
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = purple
        view.accessibilityViewIsModal = true

        let splash = UIImageView(image: UIImage(named: "Splash"))
        splash.contentMode = .scaleAspectFill
        splash.clipsToBounds = true
        splash.frame = view.bounds
        splash.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(splash)

        let button = UIButton(type: .system)
        button.setTitle("Desbloquear", for: .normal)
        button.setTitleColor(purple, for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        button.backgroundColor = .white
        button.layer.cornerRadius = 24
        button.addAction(UIAction { [weak self] _ in self?.onUnlock?() }, for: .touchUpInside)
        button.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(button)
        NSLayoutConstraint.activate([
            button.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            button.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -96),
            button.heightAnchor.constraint(equalToConstant: 48),
            button.widthAnchor.constraint(greaterThanOrEqualToConstant: 200)
        ])
    }
}
