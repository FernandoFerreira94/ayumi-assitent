import Foundation

/// O que o widget mostra em um instante. Mesmas regras e textos do Android (WidgetView.java): mudou aqui, mude lá.
/// Só daqui: a linha do dia (`day`), o avanço (`progress`) e a contagem (`countdown`).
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
    private static let hourMs: Int64 = 60 * 60_000
    private static let minuteMs: Int64 = 60_000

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
    /// nil = sem expediente conhecido; fica a lista.
    var day: DayBar?
    /// De 0 a 1: a hora antes do atendimento, ou o próprio atendimento. nil = falta mais de uma hora ou agenda velha.
    var progress: Double?
    /// ms do início (ou do fim, se já começou) quando falta até uma hora.
    var countdown: Int64?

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
        let stale = now - agenda.vistoEm > staleMs
        if !stale {
            let target = ongoing ? main.f : main.i
            let length = ongoing ? main.f - main.i : hourMs
            if target - now <= hourMs { state.countdown = target }
            if target - now <= length { state.progress = 1 - Double(target - now) / Double(length) }
        }
        if stale {
            state.right = agenda.vistoEm < today.de ? "Visto ontem" : "Visto às \(agenda.visto)"
        }
        state.hour = main.hora
        state.client = main.cliente
        state.service = main.servico
        state.footer = tomorrowFooter(tomorrow, withClient: true)
        state.lines = later.prefix(maxLines).map { Line(hour: $0.hora, client: $0.cliente, service: $0.servico) }
        state.nextChange = change
        state.day = DayBar(today, now: now)
        return state
    }

    /// Instantes em que a tela muda, a partir de agora: o widget vira o horário (e o dia) sozinho, mesmo sem internet.
    static func moments(agenda: WidgetAgenda?, now: Int64) -> [Int64] {
        guard let agenda = agenda, let end = agenda.dias.last?.ate else { return [now] }
        var all: Set<Int64> = [now]
        var last = now
        while let next = of(linked: true, agenda: agenda, now: last).nextChange, all.count < maxMoments {
            all.insert(next)
            last = next
        }
        // A partir daqui aparece "Visto às": só chega se nenhuma busca nova der certo antes
        all.insert(agenda.vistoEm + staleMs + 1)
        // A contagem começa uma hora antes do início ou do fim
        for item in agenda.dias.flatMap(\.itens) where item.aberto { all.formUnion([item.i - hourMs, item.f - hourMs]) }
        // O risco do agora e o avanço andam: a cada 5 min nas próximas 2 horas, depois a cada 30
        var tick = now
        while tick < end {
            tick += tick < now + 2 * hourMs ? 5 * minuteMs : 30 * minuteMs
            let state = of(linked: true, agenda: agenda, now: tick)
            if state.progress != nil || state.day?.now != nil { all.insert(tick) }
        }
        return Array(all.filter { $0 >= now }.sorted().prefix(maxMoments))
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
