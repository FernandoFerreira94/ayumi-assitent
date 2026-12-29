import SwiftUI
import WidgetKit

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

/// Textos nas cores do widget do Android (values/widget.xml e values-night); o vidro é daqui.
private struct Palette {
    let base, text, secondary, label, divider: Color
    let glow: [(color: Color, center: UnitPoint)]
    /// Corpo do vidro (de cima para baixo), brilho da borda (canto claro, meio, canto oposto) e sombra.
    let glass, rim: [Color]
    let shadow: Color

    static func of(_ scheme: ColorScheme, tinted: Bool = false) -> Palette {
        if tinted { return Palette.tinted }
        return scheme == .dark ? dark : light
    }

    private static let light = Palette(
        base: rgb(0xFDFDFF), text: rgb(0x17142B), secondary: rgb(0x5A5670), label: rgb(0x5535E6),
        divider: rgb(0x3B22B8).opacity(0.13),
        glow: [
            (rgb(0x6D4AFF).opacity(0.38), UnitPoint(x: 0.05, y: 0)),
            (rgb(0xFF8FB1).opacity(0.42), UnitPoint(x: 1, y: 0.25)),
            (rgb(0x8E73FF).opacity(0.34), UnitPoint(x: 0.75, y: 1.1))
        ],
        glass: [.white.opacity(0.72), .white.opacity(0.4)],
        rim: [.white, .white.opacity(0.35), .white.opacity(0.9)],
        shadow: rgb(0x28186E).opacity(0.16))

    private static let dark = Palette(
        base: rgb(0x17122B), text: rgb(0xF6F3FF), secondary: rgb(0xCFC8E6), label: rgb(0xCFC2FF),
        divider: .white.opacity(0.14),
        glow: [
            (rgb(0x6D4AFF).opacity(0.55), UnitPoint(x: 0.1, y: 0)),
            (rgb(0xE5547F).opacity(0.36), UnitPoint(x: 1, y: 0.3)),
            (rgb(0x6D4AFF).opacity(0.45), UnitPoint(x: 0.75, y: 1.1))
        ],
        glass: [.white.opacity(0.2), .white.opacity(0.07)],
        rim: [.white.opacity(0.55), .white.opacity(0.08), .white.opacity(0.3)],
        shadow: .black.opacity(0.22))

    /// Tela de Início em Claro ou Tonalizado: o iPhone troca o fundo pelo vidro dele e só a transparência das cores vale.
    private static let tinted = Palette(
        base: .clear, text: .white, secondary: .white.opacity(0.78), label: .white.opacity(0.9), divider: .white.opacity(0.2),
        glow: [], glass: [.white.opacity(0.16), .white.opacity(0.08)],
        rim: [.white.opacity(0.5), .white.opacity(0.1), .white.opacity(0.3)], shadow: .clear)

    private static func rgb(_ hex: UInt32) -> Color {
        Color(red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

/// Placa de Liquid Glass desenhada (vale do iOS 15 em diante): corpo translúcido, cor que dobra na borda e fio de luz.
private struct Glass<S: InsettableShape>: ViewModifier {
    let shape: S
    let palette: Palette

    func body(content: Content) -> some View {
        content.background(
            ZStack {
                shape.fill(LinearGradient(colors: palette.glass, startPoint: .top, endPoint: .bottom))
                shape.strokeBorder(
                    LinearGradient(colors: [Color(red: 0.43, green: 0.29, blue: 1).opacity(0.3), .clear, Color(red: 1, green: 0.56, blue: 0.69).opacity(0.45)],
                                   startPoint: .topLeading, endPoint: .bottomTrailing),
                    lineWidth: 5)
                    .blur(radius: 3)
                    .clipShape(shape)
                shape.strokeBorder(LinearGradient(colors: palette.rim, startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1)
            }
            .compositingGroup()
            .shadow(color: palette.shadow, radius: 7, x: 0, y: 4)
        )
    }
}

private extension View {
    func glass<S: InsettableShape>(_ shape: S, _ palette: Palette) -> some View { modifier(Glass(shape: shape, palette: palette)) }
}

/// Diz se o iPhone está desenhando o widget em Claro ou Tonalizado (iOS 16+).
@available(iOS 16.0, *)
private struct TintReader<Content: View>: View {
    @Environment(\.widgetRenderingMode) private var mode
    let content: (Bool) -> Content

    var body: some View { content(mode != .fullColor) }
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

    let state: WidgetState
    let size: Size
    /// nil = pergunta ao iPhone; os testes fixam.
    var tinted: Bool?

    var body: some View {
        if let tinted = tinted {
            AgendaContent(state: state, size: size, tinted: tinted)
        } else if #available(iOS 16.0, *) {
            TintReader { AgendaContent(state: state, size: size, tinted: $0) }
        } else {
            AgendaContent(state: state, size: size, tinted: false)
        }
    }
}

private struct AgendaContent: View {
    @Environment(\.colorScheme) private var scheme
    let state: WidgetState
    let size: AgendaScreen.Size
    let tinted: Bool

    private var palette: Palette { .of(scheme, tinted: tinted) }
    private var panelShape: RoundedRectangle { RoundedRectangle(cornerRadius: 18, style: .continuous) }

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
            pill(state.right).padding(.top, 5).padding(.leading, -3)
        }
        .padding(.horizontal, 16)
        .padding(.top, 14)
        .padding(.bottom, 12)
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
                    corner(bolha)
                } else {
                    lines(padding: 6, service: false)
                }
                if !state.lines.isEmpty { Spacer(minLength: 0) }
            }
            .padding(12)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .glass(panelShape, palette)
        }
        .padding(10)
    }

    private var large: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                text(state.label, 13, palette.label)
                Spacer()
                pill(state.right)
            }
            hour(56)
            text(state.client, 20, palette.text).padding(.top, 2).privacySensitive()
            text(state.service, 14, palette.secondary).padding(.top, 2).privacySensitive()
            if !state.lines.isEmpty {
                lines(padding: 10, service: true)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 4)
                    .glass(panelShape, palette)
                    .padding(.top, 14)
                Spacer(minLength: 0)
            } else {
                corner(bolha).frame(maxHeight: 170).frame(maxHeight: .infinity, alignment: .bottom)
            }
            text(state.footer, 13, palette.secondary).privacySensitive()
        }
        .padding(18)
    }

    /// Sem horário para mostrar: recado e a Bolha.
    private var message: some View {
        // No pequeno o botão e a contagem do dia ocupam a altura toda
        let showsBolha = size != .small || state.kind == .free
        return ZStack(alignment: .bottomTrailing) {
            VStack(alignment: .leading, spacing: 4) {
                if !state.label.isEmpty { text(state.label, 12, palette.label) }
                text(state.title, size == .small ? 17 : 20, palette.text).lineLimit(2).minimumScaleFactor(0.8)
                text(state.footer, 13, palette.secondary).lineLimit(4).privacySensitive(state.kind == .free)
                if size == .small && showsBolha { corner(bolha) } else { Spacer(minLength: 0) }
                if state.kind == .signedOut {
                    text("Abrir o Bubbly", 13, palette.label)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .glass(Capsule(style: .continuous), palette)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .padding(.trailing, size == .medium ? 116 : 0)
            if showsBolha && size != .small {
                bolha
                    .frame(width: size == .large ? 180 : 116)
                    .offset(x: 6, y: 8)
            }
        }
        .padding(16)
    }

    private var bolha: some View {
        let image = Image(state.kind == .done ? "bolha-feliz" : "bolha", bundle: Bundle(for: BundleToken.self)).resizable()
        return Group {
            // Em Claro e Tonalizado a Bolha continua com as cores dela
            if #available(iOS 18.0, *) { image.widgetAccentedRenderingMode(.fullColor).scaledToFit() } else { image.scaledToFit() }
        }
        .accessibilityHidden(true)
    }

    /// Encosta no canto de baixo e ocupa só a altura que sobrar.
    private func corner<V: View>(_ view: V) -> some View {
        view.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
    }

    private func pill(_ value: String) -> some View {
        text(value, 12, palette.label)
            .minimumScaleFactor(0.8)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .glass(Capsule(style: .continuous), palette)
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
