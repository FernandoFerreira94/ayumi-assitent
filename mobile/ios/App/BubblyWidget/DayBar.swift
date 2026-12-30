import Foundation

/// O dia em uma barra, em um instante: atendidos, próximos e livres. Posições de 0 a 1.
struct DayBar: Equatable {
    enum Kind { case done, next, free }

    struct Segment: Equatable {
        let kind: Kind
        let start: Double
        let end: Double
        /// Vazio nos livres.
        let hour: String
    }

    struct Tick: Equatable {
        let at: Double
        let label: String
    }

    private static let hourMs: Int64 = 3_600_000
    /// O mesmo mínimo de "livre" do sistema (MIN_FREE em appointments/timeline.ts).
    private static let minFreeMs: Int64 = 30 * 60_000
    private static let maxTicks: Int64 = 6

    let segments: [Segment]
    let ticks: [Tick]
    /// nil = agora está fora da barra.
    let now: Double?
    let spoken: String

    init?(_ day: WidgetAgenda.Day, now: Int64) {
        guard let turno = day.turno else { return nil }
        // Atendimento fora do expediente estica a barra
        let from = max(day.de, day.itens.map(\.i).reduce(turno.i, min))
        let to = min(day.ate, day.itens.map(\.f).reduce(turno.f, max))
        guard to > from else { return nil }
        func at(_ ms: Int64) -> Double { Double(min(max(ms, from), to) - from) / Double(to - from) }

        let free = turno.livres
            .map { (i: max($0.i, now), f: $0.f) }
            .filter { $0.f - $0.i >= Self.minFreeMs }
        segments = day.itens.map {
            Segment(kind: $0.aberto && $0.f > now ? .next : .done, start: at($0.i), end: at($0.f), hour: $0.hora)
        } + free.map { Segment(kind: .free, start: at($0.i), end: at($0.f), hour: "") }

        let first = (from - day.de + Self.hourMs - 1) / Self.hourMs
        let last = (to - day.de) / Self.hourMs
        let step = max(1, (last - first + Self.maxTicks - 1) / Self.maxTicks)
        ticks = first > last ? [] : stride(from: first, through: last, by: Int(step)).map {
            Tick(at: at(day.de + $0 * Self.hourMs), label: "\($0)h")
        }
        self.now = (from...to).contains(now) ? at(now) : nil
        spoken = free.isEmpty
            ? "Sem horário livre hoje"
            : "Livre " + free.map { "das \(Self.spoken($0.i - day.de)) às \(Self.spoken($0.f - day.de))" }.joined(separator: ", ")
    }

    private static func spoken(_ ms: Int64) -> String {
        let minutes = ms / 60_000
        return minutes % 60 == 0 ? "\(minutes / 60)h" : String(format: "%dh%02d", Int(minutes / 60), Int(minutes % 60))
    }
}
