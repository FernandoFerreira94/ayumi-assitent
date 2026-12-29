import SwiftUI

extension WidgetState {
    /// Exemplo da galeria de widgets.
    static let sample = WidgetState(
        kind: .next, label: "Próximo", hour: "14h30", client: "Marina", service: "Manicure em gel", right: "Faltam 4 hoje",
        footer: "Amanhã começa às 9h, com Paula",
        lines: [
            Line(hour: "16h", client: "Júlia", service: "Escova"),
            Line(hour: "17h", client: "Carla", service: "Manicure"),
            Line(hour: "18h30", client: "Renata", service: "Coloração")
        ])
}

/// Cores do widget do Android (values/widget.xml e values-night).
private struct Palette {
    let base, text, secondary, label, panel, divider: Color
    let glow: [(color: Color, center: UnitPoint)]

    static func of(_ scheme: ColorScheme) -> Palette { scheme == .dark ? dark : light }

    private static let light = Palette(
        base: rgb(0xFDFDFF), text: rgb(0x17142B), secondary: rgb(0x5A5670), label: rgb(0x5535E6),
        panel: .white.opacity(0.7), divider: rgb(0x3B22B8).opacity(0.15),
        glow: [
            (rgb(0x6D4AFF).opacity(0.18), UnitPoint(x: 0.1, y: 0)),
            (rgb(0xFF8FB1).opacity(0.22), UnitPoint(x: 1, y: 0.3)),
            (rgb(0x6D4AFF).opacity(0.14), UnitPoint(x: 0.3, y: 1))
        ])

    private static let dark = Palette(
        base: rgb(0x17122B), text: rgb(0xF6F3FF), secondary: rgb(0xCFC8E6), label: rgb(0xCFC2FF),
        panel: .white.opacity(0.09), divider: .white.opacity(0.14),
        glow: [
            (rgb(0x6D4AFF).opacity(0.55), UnitPoint(x: 0.1, y: 0)),
            (rgb(0xE5547F).opacity(0.36), UnitPoint(x: 1, y: 0.3)),
            (rgb(0x6D4AFF).opacity(0.35), UnitPoint(x: 0.3, y: 1))
        ])

    private static func rgb(_ hex: UInt32) -> Color {
        Color(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

struct AgendaBackground: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let palette = Palette.of(scheme)
        GeometryReader { geo in
            ZStack {
                palette.base
                ForEach(palette.glow.indices, id: \.self) { i in
                    let glow = palette.glow[i]
                    RadialGradient(colors: [glow.color, glow.color.opacity(0)], center: glow.center,
                                   startRadius: 0, endRadius: max(geo.size.width, geo.size.height) * 0.9)
                }
            }
        }
    }
}

struct AgendaScreen: View {
    enum Size { case small, medium, large }

    @Environment(\.colorScheme) private var scheme
    let state: WidgetState
    let size: Size

    private var palette: Palette { .of(scheme) }

    var body: some View {
        Group {
            switch (state.kind, size) {
            case (.next, .small), (.now, .small): small
            case (.next, .medium), (.now, .medium): medium
            case (.next, .large), (.now, .large): large
            default: message
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            text(state.label, 12, palette.label)
            hour(40)
            Spacer(minLength: 0)
            text(state.client, 17, palette.text).privacySensitive()
            text(state.right, 13, palette.secondary).padding(.top, 2)
        }
        .padding(16)
    }

    private var medium: some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 0) {
                text(state.label, 12, palette.label)
                hour(40)
                Spacer(minLength: 0)
                text(state.client, 17, palette.text).privacySensitive()
                text(state.service, 13, palette.secondary).padding(.top, 2).privacySensitive()
            }
            .padding(6)
            .frame(maxWidth: .infinity, alignment: .leading)

            VStack(alignment: .leading, spacing: 0) {
                text(state.right, 12, palette.label).padding(.bottom, 4)
                if state.lines.isEmpty {
                    text(state.footer, 13, palette.secondary).lineLimit(3).privacySensitive()
                } else {
                    lines(padding: 6, service: false)
                }
                Spacer(minLength: 0)
            }
            .padding(12)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .padding(10)
    }

    private var large: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                text(state.label, 13, palette.label)
                Spacer()
                text(state.right, 13, palette.label)
            }
            hour(56)
            text(state.client, 20, palette.text).padding(.top, 2).privacySensitive()
            text(state.service, 14, palette.secondary).padding(.top, 2).privacySensitive()
            if !state.lines.isEmpty {
                lines(padding: 10, service: true)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 4)
                    .background(palette.panel, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .padding(.top, 14)
            }
            Spacer(minLength: 0)
            text(state.footer, 13, palette.secondary).privacySensitive()
        }
        .padding(18)
    }

    /// Sem horário para mostrar: recado e, quando é notícia boa, a Bolha (só onde cabe).
    private var message: some View {
        let bolha = size != .small && (state.kind == .free || state.kind == .done)
        return ZStack(alignment: .bottomTrailing) {
            VStack(alignment: .leading, spacing: 4) {
                if !state.label.isEmpty { text(state.label, 12, palette.label) }
                text(state.title, size == .small ? 17 : 20, palette.text).lineLimit(2).minimumScaleFactor(0.8)
                text(state.footer, 13, palette.secondary).lineLimit(4).privacySensitive(state.kind == .free)
                Spacer(minLength: 0)
                if state.kind == .signedOut {
                    text("Abrir o Bubbly", 13, palette.label)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(palette.panel, in: Capsule())
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .padding(.trailing, bolha && size == .medium ? 116 : 0)
            if bolha {
                Image(state.kind == .done ? "bolha-feliz" : "bolha", bundle: Bundle(for: BundleToken.self))
                    .resizable()
                    .scaledToFit()
                    .frame(width: size == .large ? 180 : 116)
                    .offset(x: 6, y: 10)
                    .accessibilityHidden(true)
            }
        }
        .padding(16)
    }

    private func lines(padding: CGFloat, service: Bool) -> some View {
        VStack(spacing: 0) {
            ForEach(state.lines.indices, id: \.self) { i in
                if i > 0 { palette.divider.frame(height: 1) }
                HStack(spacing: 6) {
                    text(state.lines[i].hour, 14, palette.text).frame(minWidth: 48, alignment: .leading).layoutPriority(1)
                    text(state.lines[i].client, 14, palette.text).privacySensitive()
                    Spacer(minLength: 0)
                    if service { text(state.lines[i].service, 13, palette.secondary).privacySensitive() }
                }
                .padding(.vertical, padding)
            }
        }
    }

    private func hour(_ size: CGFloat) -> some View {
        text(state.hour, size, palette.text).minimumScaleFactor(0.6)
    }

    private func text(_ value: String, _ size: CGFloat, _ color: Color) -> Text {
        Text(value).font(.system(size: size, weight: .bold, design: .rounded)).foregroundColor(color)
    }
}

/// As imagens moram no pacote que compila este arquivo (a extensão ou os testes).
private final class BundleToken {}
