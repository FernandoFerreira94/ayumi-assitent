import Foundation

/// Agenda devolvida pelo servidor (WidgetPayload v1, features/widget/core.ts). Horas em ms.
struct WidgetAgenda: Decodable, Equatable {
    struct Item: Decodable, Equatable {
        let i: Int64
        let f: Int64
        let hora: String
        let fim: String
        let cliente: String
        let servico: String
        let aberto: Bool
    }

    struct Day: Decodable, Equatable {
        let de: Int64
        let ate: Int64
        let itens: [Item]
        /// Falta em agenda guardada por versão antiga, sem expediente no dia ou com vários profissionais.
        var turno: Turno?
    }

    struct Span: Decodable, Equatable {
        let i: Int64
        let f: Int64
    }

    /// Expediente e livres do dia inteiro; quem corta o que já passou é o aparelho.
    struct Turno: Decodable, Equatable {
        let i: Int64
        let f: Int64
        let livres: [Span]
    }

    let v: Int
    let visto: String
    let vistoEm: Int64
    let dias: [Day]

    /// nil para tudo que não é a agenda (ex.: página de login do Wi-Fi devolvida com 200).
    static func parse(_ data: Data) -> WidgetAgenda? {
        guard let agenda = try? JSONDecoder().decode(WidgetAgenda.self, from: data),
              agenda.v == 1, agenda.dias.count == 2 else { return nil }
        return agenda
    }
}
