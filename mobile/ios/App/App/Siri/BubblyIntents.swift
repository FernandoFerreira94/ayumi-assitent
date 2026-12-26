import AppIntents
import UIKit

// As frases nascem no servidor. Cada uma vai também como valor, para a Siri (ou um atalho) usar.

@available(iOS 16.0, *)
struct AgendaHojeIntent: AppIntent {
    static let title: LocalizedStringResource = "Agenda de hoje"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let fala = await SiriClient.fala("agenda-hoje")
        return .result(value: fala, dialog: "\(fala)")
    }
}

@available(iOS 16.0, *)
struct AgendaAmanhaIntent: AppIntent {
    static let title: LocalizedStringResource = "Agenda de amanhã"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let fala = await SiriClient.fala("agenda-amanha")
        return .result(value: fala, dialog: "\(fala)")
    }
}

@available(iOS 16.0, *)
struct ProximoIntent: AppIntent {
    static let title: LocalizedStringResource = "Próximo cliente"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let fala = await SiriClient.fala("proximo")
        return .result(value: fala, dialog: "\(fala)")
    }
}

@available(iOS 16.0, *)
struct ConfirmarIntent: AppIntent {
    static let title: LocalizedStringResource = "Falta confirmar"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let fala = await SiriClient.fala("confirmar")
        return .result(value: fala, dialog: "\(fala)")
    }
}

@available(iOS 16.0, *)
struct LivresHojeIntent: AppIntent {
    static let title: LocalizedStringResource = "Livres hoje"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let fala = await SiriClient.fala("livres-hoje")
        return .result(value: fala, dialog: "\(fala)")
    }
}

@available(iOS 16.0, *)
struct LivresAmanhaIntent: AppIntent {
    static let title: LocalizedStringResource = "Livres amanhã"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let fala = await SiriClient.fala("livres-amanha")
        return .result(value: fala, dialog: "\(fala)")
    }
}

@available(iOS 16.0, *)
struct ResumoIntent: AppIntent {
    static let title: LocalizedStringResource = "Resumo do dia"
    // Fala valores em dinheiro: só com este celular desbloqueado (o de outro aparelho, como o Watch, não vale)
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication

    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let fala = await SiriClient.fala("resumo")
        return .result(value: fala, dialog: "\(fala)")
    }
}

@available(iOS 16.0, *)
struct NovoAgendamentoIntent: AppIntent {
    static let title: LocalizedStringResource = "Novo agendamento"
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    static let openAppWhenRun: Bool = true

    @MainActor
    func perform() async throws -> some IntentResult {
        // Cai no appUrlOpen do NativeBridge, que abre a folha de novo agendamento
        if let url = URL(string: "br.app.bubbly://novo") {
            _ = await UIApplication.shared.open(url)
        }
        return .result()
    }
}
