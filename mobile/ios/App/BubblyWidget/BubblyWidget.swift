import SwiftUI
import WidgetKit

struct AgendaEntry: TimelineEntry {
    let date: Date
    let state: WidgetState
}

struct AgendaProvider: TimelineProvider {
    private static let refresh: TimeInterval = 30 * 60

    func placeholder(in context: Context) -> AgendaEntry {
        AgendaEntry(date: Date(), state: .sample)
    }

    func getSnapshot(in context: Context, completion: @escaping (AgendaEntry) -> Void) {
        // Galeria de widgets: exemplo inventado, sem nome de cliente de verdade
        if context.isPreview { return completion(placeholder(in: context)) }
        Task {
            let now = Date()
            let (linked, agenda) = await WidgetClient.load()
            completion(AgendaEntry(date: now, state: .of(linked: linked, agenda: agenda, now: now.ms)))
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AgendaEntry>) -> Void) {
        Task {
            let (linked, agenda) = await WidgetClient.load()
            let now = Date()
            let entries = WidgetState.moments(agenda: agenda, now: now.ms).map { ms in
                AgendaEntry(date: Date(timeIntervalSince1970: Double(ms) / 1000), state: .of(linked: linked, agenda: agenda, now: ms))
            }
            completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(Self.refresh))))
        }
    }
}

private extension Date {
    var ms: Int64 { Int64(timeIntervalSince1970 * 1000) }
}

struct AgendaEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: AgendaEntry

    var body: some View {
        let content = AgendaScreen(state: entry.state, size: size).widgetURL(URL(string: "br.app.bubbly://agenda"))
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) { AgendaBackground() }
        } else {
            content.background(AgendaBackground())
        }
    }

    private var size: AgendaScreen.Size {
        switch family {
        case .systemSmall: return .small
        case .systemMedium: return .medium
        default: return .large
        }
    }
}

@main
struct BubblyWidget: Widget {
    var body: some WidgetConfiguration {
        // O kind não muda: é por ele que o iPhone reconhece o widget já posto na tela
        StaticConfiguration(kind: "BubblyAgenda", provider: AgendaProvider()) { AgendaEntryView(entry: $0) }
            .configurationDisplayName("Próximo horário")
            .description("Seu próximo cliente e quantos faltam hoje")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
            .contentMarginsDisabled()
    }
}
