import XCTest

/// Os mesmos casos do Android (WidgetViewTest.java), mais a decisão da resposta, a guarda por conta e a linha do tempo.
final class WidgetStateTests: XCTestCase {
    private typealias Item = WidgetAgenda.Item
    private typealias Day = WidgetAgenda.Day

    private static let min: Int64 = 60_000
    private static let hour: Int64 = 60 * min
    // Meia-noite de 15/12/2026 em -03:00, fixa para não depender do fuso da máquina
    private let d0: Int64 = 1_797_303_600_000
    private var d1: Int64 { d0 + 24 * Self.hour }
    private var d2: Int64 { d1 + 24 * Self.hour }

    private func t(_ day: Int64, _ h: Int64, _ m: Int64 = 0) -> Int64 { day + h * Self.hour + m * Self.min }
    private func item(_ i: Int64, _ f: Int64, _ hora: String, _ fim: String, _ cliente: String, _ servico: String = "Corte", aberto: Bool = true) -> Item {
        Item(i: i, f: f, hora: hora, fim: fim, cliente: cliente, servico: servico, aberto: aberto)
    }
    private func agenda(_ vistoEm: Int64, _ visto: String, _ a: [Item], _ b: [Item]) -> WidgetAgenda {
        WidgetAgenda(v: 1, visto: visto, vistoEm: vistoEm, dias: [Day(de: d0, ate: d1, itens: a), Day(de: d1, ate: d2, itens: b)])
    }
    private func of(_ agenda: WidgetAgenda?, _ now: Int64) -> WidgetState { .of(linked: true, agenda: agenda, now: now) }

    private var marina: Item { item(t(d0, 14, 30), t(d0, 15, 30), "14h30", "15h30", "Marina") }
    private var julia: Item { item(t(d0, 16), t(d0, 17), "16h", "17h", "Júlia", "Escova") }
    private var carla: Item { item(t(d0, 17), t(d0, 18), "17h", "18h", "Carla", "Manicure") }
    private var renata: Item { item(t(d0, 18, 30), t(d0, 19, 30), "18h30", "19h30", "Renata", "Coloração") }
    private var paula: Item { item(t(d1, 9), t(d1, 10), "9h", "10h", "Paula") }
    private func full(_ vistoEm: Int64, _ visto: String = "13h10") -> WidgetAgenda {
        agenda(vistoEm, visto, [marina, julia, carla, renata], [paula])
    }

    func testProximo() {
        let now = t(d0, 13, 10)
        let v = of(full(now), now)
        XCTAssertEqual(v, WidgetState(
            kind: .next, label: "Próximo", hour: "14h30", client: "Marina", service: "Corte", right: "Faltam 4 hoje",
            footer: "Amanhã começa às 9h, com Paula",
            lines: [
                .init(hour: "16h", client: "Júlia", service: "Escova"),
                .init(hour: "17h", client: "Carla", service: "Manicure"),
                .init(hour: "18h30", client: "Renata", service: "Coloração")
            ],
            nextChange: t(d0, 14, 30)))
    }

    func testProximoEUltimo() {
        let now = t(d0, 18, 10)
        let v = of(full(now), now)
        XCTAssertEqual(v.client, "Renata")
        XCTAssertEqual(v.right, "Último de hoje")
        XCTAssertTrue(v.lines.isEmpty)
    }

    func testAgora() {
        var now = t(d0, 14, 45)
        var v = of(full(now), now)
        XCTAssertEqual(v.kind, .now)
        XCTAssertEqual(v.label, "Agora, até 15h30")
        XCTAssertEqual(v.right, "Depois, faltam 3")
        XCTAssertEqual(v.nextChange, t(d0, 15, 30))
        now = t(d0, 19)
        v = of(full(now), now)
        XCTAssertEqual(v.right, "Último de hoje")
        now = t(d0, 17, 10)
        XCTAssertEqual(of(full(now), now).right, "Depois, falta 1")
    }

    func testViradasExatas() {
        XCTAssertEqual(of(full(t(d0, 14, 30)), t(d0, 14, 30)).kind, .now)
        let v = of(full(t(d0, 15, 30)), t(d0, 15, 30))
        XCTAssertEqual(v.kind, .next)
        XCTAssertEqual(v.client, "Júlia")
    }

    func testDoisAoMesmoTempo() {
        let now = t(d0, 14, 45)
        let lia = item(t(d0, 14, 30), t(d0, 15), "14h30", "15h", "Lia")
        let v = of(agenda(now, "14h45", [marina, lia, julia], []), now)
        XCTAssertEqual(v.client, "Marina")
        XCTAssertEqual(v.lines.map(\.client), ["Júlia"])
        XCTAssertEqual(v.right, "Depois, falta 1")
    }

    func testFechadoNaoEProximo() {
        let now = t(d0, 14, 45)
        let closed = item(t(d0, 14, 30), t(d0, 15, 30), "14h30", "15h30", "Marina", aberto: false)
        XCTAssertEqual(of(agenda(now, "14h45", [closed, julia], []), now).client, "Júlia")
    }

    func testVistoAs() {
        XCTAssertEqual(of(full(t(d0, 13, 10)), t(d0, 14, 20)).right, "Visto às 13h10")
        XCTAssertEqual(of(full(t(d0, 13, 10)), t(d0, 14, 10)).right, "Faltam 4 hoje")
        XCTAssertEqual(of(full(d0 - 2 * Self.hour, "22h"), t(d0, 8)).right, "Visto ontem")
    }

    func testLivre() {
        let now = t(d0, 10)
        let v = of(agenda(now, "10h", [], [paula]), now)
        XCTAssertEqual(v.kind, .free)
        XCTAssertEqual(v.title, "Agenda livre")
        XCTAssertEqual(v.footer, "Amanhã começa às 9h, com Paula")
        XCTAssertEqual(of(agenda(now, "10h", [], []), now).footer, "Amanhã sem cliente marcado")
    }

    func testTudoAtendido() {
        let now = t(d0, 20)
        let v = of(full(now), now)
        XCTAssertEqual(v.kind, .done)
        XCTAssertEqual(v.title, "Tudo atendido")
        XCTAssertEqual(v.footer, "Foram 4 atendimentos. Amanhã começa às 9h.")
        XCTAssertEqual(v.nextChange, d1)
        XCTAssertEqual(of(agenda(now, "20h", [marina], []), now).footer, "Foi 1 atendimento. Amanhã sem cliente marcado.")
    }

    func testAmanhaIgnoraFechado() {
        let now = t(d0, 13, 10)
        let closed = item(t(d1, 8), t(d1, 9), "8h", "9h", "Zé", aberto: false)
        XCTAssertEqual(of(agenda(now, "13h10", [marina], [closed, paula]), now).footer, "Amanhã começa às 9h, com Paula")
    }

    func testViradaDoDiaSemInternet() {
        let v = of(full(t(d0, 13, 10)), t(d1, 8))
        XCTAssertEqual(v.client, "Paula")
        XCTAssertEqual(v.right, "Visto ontem")
        XCTAssertEqual(v.footer, "")
        XCTAssertEqual(of(full(t(d0, 13, 10)), t(d2, 8)).kind, .empty)
    }

    func testSemContaESemAgenda() {
        XCTAssertEqual(WidgetState.of(linked: false, agenda: full(d0), now: d0).title, "Entre para ver sua agenda")
        // Falha nunca pode virar "agenda livre"
        XCTAssertEqual(of(nil, d0).kind, .empty)
        XCTAssertNil(of(nil, d0).nextChange)
    }

    func testLinhaDoTempo() {
        let now = t(d0, 13, 10)
        let all = WidgetState.moments(agenda: full(now), now: now)
        XCTAssertEqual(all, Array(Set(all)).sorted())
        XCTAssertEqual(all.first, now)
        XCTAssertLessThanOrEqual(all.count, 96)
        let turns = [
            t(d0, 14, 10) + 1, t(d0, 14, 30), t(d0, 15, 30), t(d0, 16), t(d0, 17), t(d0, 18), t(d0, 18, 30),
            t(d0, 19, 30), d1, t(d1, 9), t(d1, 10), d2
        ]
        XCTAssertTrue(Set(turns).isSubset(of: all))
        // Uma hora antes de Marina começa a contagem, que anda a cada 5 minutos
        XCTAssertTrue(Set([t(d0, 13, 30), t(d0, 13, 35), t(d0, 13, 40)]).isSubset(of: all))
        XCTAssertFalse(all.contains(t(d0, 13, 25)))
        XCTAssertEqual(WidgetState.moments(agenda: nil, now: now), [now])
        XCTAssertEqual(WidgetState.moments(agenda: full(now), now: t(d2, 8)), [t(d2, 8)])
    }

    func testContagem() {
        var v = of(full(t(d0, 13, 20)), t(d0, 13, 20))
        XCTAssertNil(v.countdown)
        XCTAssertNil(v.progress)
        v = of(full(t(d0, 14)), t(d0, 14))
        XCTAssertEqual(v.countdown, t(d0, 14, 30))
        XCTAssertEqual(v.progress, 0.5)
        v = of(full(t(d0, 14, 45)), t(d0, 14, 45))
        XCTAssertEqual(v.countdown, t(d0, 15, 30))
        XCTAssertEqual(v.progress, 0.25)
        // Agenda velha não promete minutos
        v = of(full(t(d0, 12)), t(d0, 14))
        XCTAssertNil(v.countdown)
        XCTAssertNil(v.progress)
    }

    private func withTurno(_ itens: [Item], _ livres: [WidgetAgenda.Span]) -> WidgetAgenda {
        let turno = WidgetAgenda.Turno(i: t(d0, 9), f: t(d0, 19), livres: livres)
        return WidgetAgenda(v: 1, visto: "14h", vistoEm: t(d0, 14), dias: [
            Day(de: d0, ate: d1, itens: itens, turno: turno), Day(de: d1, ate: d2, itens: [])
        ])
    }

    func testLinhaDoDia() throws {
        let done = item(t(d0, 9), t(d0, 10), "9h", "10h", "Lia", aberto: false)
        let livres: [WidgetAgenda.Span] = [.init(i: t(d0, 10), f: t(d0, 12)), .init(i: t(d0, 13), f: t(d0, 14, 30)), .init(i: t(d0, 18), f: t(d0, 19))]
        let day = try XCTUnwrap(of(withTurno([done, marina], livres), t(d0, 14)).day)
        // O livre da manhã passou; o das 13h só vale a partir de agora
        XCTAssertEqual(day.segments, [
            .init(kind: .done, start: 0, end: 0.1, hour: "9h"), .init(kind: .next, start: 0.55, end: 0.65, hour: "14h30"),
            .init(kind: .free, start: 0.5, end: 0.55, hour: ""), .init(kind: .free, start: 0.9, end: 1, hour: "")
        ])
        XCTAssertEqual(day.now, 0.5)
        XCTAssertEqual(day.spoken, "Livre das 14h às 14h30, das 18h às 19h")
        XCTAssertEqual(day.ticks.map(\.label), ["9h", "11h", "13h", "15h", "17h", "19h"])
        // Faltando menos de meia hora, deixa de ser livre
        XCTAssertEqual(of(withTurno([marina], livres), t(d0, 14, 5)).day?.segments.filter { $0.kind == .free }.count, 1)
    }

    func testLinhaDoDiaForaDoExpediente() throws {
        // Renata termina 19h30 e o expediente, 19h
        let day = try XCTUnwrap(of(withTurno([marina, renata], []), t(d0, 8)).day)
        XCTAssertEqual(day.segments.last?.end, 1)
        XCTAssertNil(day.now)
        XCTAssertEqual(day.spoken, "Sem horário livre hoje")
        XCTAssertNil(of(full(t(d0, 14)), t(d0, 14)).day)
    }

    func testAgendaComExpediente() {
        let json = #"{"v":1,"visto":"10h","vistoEm":1,"dias":[{"de":0,"ate":1,"itens":[],"turno":{"i":0,"f":1,"livres":[{"i":0,"f":1}]}},{"de":1,"ate":2,"itens":[]}]}"#
        let agenda = WidgetAgenda.parse(Data(json.utf8))
        XCTAssertEqual(agenda?.dias[0].turno?.livres.count, 1)
        XCTAssertNotNil(agenda)
        XCTAssertNil(agenda?.dias[1].turno)
    }

    func testRespostaDoServidor() {
        let good = Data(#"{"v":1,"visto":"10h","vistoEm":1,"dias":[{"de":0,"ate":1,"itens":[]},{"de":1,"ate":2,"itens":[]}]}"#.utf8)
        func decide(_ status: Int, _ body: String) -> WidgetClient.Outcome { WidgetClient.decide(status: status, body: Data(body.utf8)) }
        XCTAssertEqual(WidgetClient.decide(status: 200, body: good), .save)
        XCTAssertEqual(decide(200, "<html>Wi-Fi</html>"), .keep)
        XCTAssertEqual(decide(200, ""), .keep)
        XCTAssertEqual(decide(200, #"{"v":2}"#), .keep)
        XCTAssertEqual(decide(401, #"{"erro":"desligado"}"#), .unlink)
        XCTAssertEqual(decide(401, "<html>"), .keep)
        for status in [302, 429, 500] { XCTAssertEqual(WidgetClient.decide(status: status, body: good), .keep) }
        XCTAssertEqual(WidgetClient.decide(status: 200, body: good + Data(repeating: 32, count: 256 * 1024)), .keep)
    }

    func testAgendaGuardadaSoValeParaAMesmaConta() throws {
        let defaults = try XCTUnwrap(UserDefaults(suiteName: "teste-widget"))
        defaults.removePersistentDomain(forName: "teste-widget")
        let body = Data(#"{"v":1,"visto":"10h","vistoEm":1,"dias":[{"de":0,"ate":1,"itens":[]},{"de":1,"ate":2,"itens":[]}]}"#.utf8)
        WidgetClient.remember(body, owner: "t1:u1", in: defaults)
        XCTAssertNotNil(WidgetClient.cached(owner: "t1:u1", in: defaults))
        XCTAssertNil(WidgetClient.cached(owner: "t2:u2", in: defaults))
        WidgetClient.forget(in: defaults)
        XCTAssertNil(WidgetClient.cached(owner: "t1:u1", in: defaults))
    }
}
