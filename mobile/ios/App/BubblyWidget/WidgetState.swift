import Foundation

/// O que o widget mostra em um instante. Mesmas regras e textos do Android (WidgetView.java): mudou aqui, mude lá.
struct WidgetState: Equatable {
    enum Kind { case signedOut, empty, free, done, next, now }

    struct Line: Equatable {
        let hour: String
        let client: String
        let service: String
    }

    private static let staleMs: Int64 = 60 * 60_000
    private static let maxLines = 3
    private static let maxMoments = 96

    let kind: Kind
    var label = ""
    var hour = ""
    var client = ""
    var service = ""
    var right = ""
    var title = ""
    var footer = ""
    var lines: [Line] = []
    /// ms do próximo instante em que a tela muda; nil = nenhum.
    var nextChange: Int64?

    static func of(linked: Bool, agenda: WidgetAgenda?, now: Int64) -> WidgetState {
        guard linked else {
            return WidgetState(kind: .signedOut, title: "Entre para ver sua agenda", footer: "O widget se liga sozinho depois.")
        }
        guard let agenda = agenda, let idx = agenda.dias.firstIndex(where: { $0.de <= now && now < $0.ate }) else {
            return WidgetState(kind: .empty, title: "Sem agenda para mostrar", footer: "Abra o Bubbly para atualizar")
        }
        let today = agenda.dias[idx]
        let tomorrow = idx + 1 < agenda.dias.count ? agenda.dias[idx + 1] : nil
        let change = nextChange(today, now)

        guard let mainIdx = today.itens.firstIndex(where: { $0.aberto && $0.f > now }) else {
            if today.itens.isEmpty {
                return WidgetState(kind: .free, label: "Hoje", title: "Agenda livre",
                                   footer: tomorrowFooter(tomorrow, withClient: true), nextChange: change)
            }
            let n = today.itens.count
            let count = n == 1 ? "Foi 1 atendimento." : "Foram \(n) atendimentos."
            let next = tomorrowFooter(tomorrow, withClient: false)
            return WidgetState(kind: .done, label: "Hoje", title: "Tudo atendido",
                               footer: next.isEmpty ? count : "\(count) \(next)", nextChange: change)
        }

        let main = today.itens[mainIdx]
        // Quem já está sendo atendido ao mesmo tempo não entra em "Depois"
        let later = today.itens.enumerated().filter { $0.offset != mainIdx && $0.element.aberto && $0.element.i > now }.map(\.element)
        let ongoing = main.i <= now

        var state = WidgetState(kind: ongoing ? .now : .next)
        if ongoing {
            state.label = "Agora, até \(main.fim)"
            state.right = later.isEmpty ? "Último de hoje" : "Depois, " + (later.count == 1 ? "falta 1" : "faltam \(later.count)")
        } else {
            state.label = "Próximo"
            state.right = later.isEmpty ? "Último de hoje" : "Faltam \(later.count + 1) hoje"
        }
        if now - agenda.vistoEm > staleMs {
            state.right = agenda.vistoEm < today.de ? "Visto ontem" : "Visto às \(agenda.visto)"
        }
        state.hour = main.hora
        state.client = main.cliente
        state.service = main.servico
        state.footer = tomorrowFooter(tomorrow, withClient: true)
        state.lines = later.prefix(maxLines).map { Line(hour: $0.hora, client: $0.cliente, service: $0.servico) }
        state.nextChange = change
        return state
    }

    /// Instantes em que a tela muda, a partir de agora: o widget vira o horário (e o dia) sozinho, mesmo sem internet.
    static func moments(agenda: WidgetAgenda?, now: Int64) -> [Int64] {
        guard let agenda = agenda else { return [now] }
        var all = [now]
        while let next = of(linked: true, agenda: agenda, now: all[all.count - 1]).nextChange, all.count < maxMoments {
            all.append(next)
        }
        // A partir daqui aparece "Visto às": só chega se nenhuma busca nova der certo antes
        let stale = agenda.vistoEm + staleMs + 1
        if stale > now, !all.contains(stale) {
            all.append(stale)
            all.sort()
        }
        return all
    }

    /// Menor instante futuro entre início e fim dos abertos e o fim do dia.
    private static func nextChange(_ today: WidgetAgenda.Day, _ now: Int64) -> Int64 {
        today.itens.filter(\.aberto).flatMap { [$0.i, $0.f] }.filter { $0 > now && $0 < today.ate }.min() ?? today.ate
    }

    /// Dia desconhecido: "". Sem nome em `done`, com ponto final.
    private static func tomorrowFooter(_ tomorrow: WidgetAgenda.Day?, withClient: Bool) -> String {
        guard let tomorrow = tomorrow else { return "" }
        guard let first = tomorrow.itens.first(where: \.aberto) else {
            return withClient ? "Amanhã sem cliente marcado" : "Amanhã sem cliente marcado."
        }
        return withClient ? "Amanhã começa às \(first.hora), com \(first.cliente)" : "Amanhã começa às \(first.hora)."
    }
}
