import SwiftUI
import XCTest

/// Grava em SHOT_DIR uma imagem de cada tela do widget, claro e escuro. Sem a variável, só confere que desenha.
final class WidgetShots: XCTestCase {
    @MainActor
    func testTelas() throws {
        guard #available(iOS 16.0, *) else { throw XCTSkip("ImageRenderer só no iOS 16") }
        let last = WidgetState(kind: .now, label: "Agora, até 19h30", hour: "18h30", client: "Maria Fernanda", service: "Coloração e escova",
                               right: "Último de hoje", footer: "Amanhã começa às 9h, com Paula")
        // Vários profissionais ou agenda guardada antiga: sem a linha do dia
        var list = WidgetState.sample
        list.day = nil
        list.progress = nil
        list.countdown = nil
        let states: [(String, WidgetState)] = [
            ("lista", list),
            ("proximo", .sample),
            ("ultimo", last),
            ("livre", WidgetState(kind: .free, label: "Hoje", title: "Agenda livre", footer: "Amanhã começa às 9h, com Paula")),
            ("atendido", WidgetState(kind: .done, label: "Hoje", title: "Tudo atendido", footer: "Foram 4 atendimentos. Amanhã começa às 9h.")),
            ("sem-conta", .of(linked: false, agenda: nil, now: 0))
        ]
        // Tamanhos no iPhone 15
        let sizes: [(String, AgendaScreen.Size, CGSize)] = [
            ("pequeno", .small, CGSize(width: 158, height: 158)),
            ("medio", .medium, CGSize(width: 338, height: 158)),
            ("grande", .large, CGSize(width: 338, height: 354))
        ]
        let dir = ProcessInfo.processInfo.environment["SHOT_DIR"]
        // Tonalizado: sem o vidro do iPhone por trás, só o contraste do que é nosso
        let looks: [(String, ColorScheme, Bool)] = [("claro", .light, false), ("escuro", .dark, false), ("tonalizado", .dark, true)]
        for (stateName, state) in states {
            for (sizeName, size, frame) in sizes {
                for (lookName, scheme, tinted) in looks {
                    let renderer = ImageRenderer(content: AgendaScreen(state: state, size: size, tinted: tinted)
                        .frame(width: frame.width, height: frame.height)
                        .background(ZStack { if tinted { Color(white: 0.35) } else { AgendaBackground() } })
                        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                        .environment(\.colorScheme, scheme))
                    renderer.scale = 3
                    let png = try XCTUnwrap(renderer.uiImage?.pngData())
                    guard let dir = dir else { continue }
                    let name = "\(stateName)-\(sizeName)-\(lookName).png"
                    try png.write(to: URL(fileURLWithPath: dir).appendingPathComponent(name))
                }
            }
        }
    }
}
