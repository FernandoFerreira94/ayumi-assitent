import AppIntents

/// Comandos prontos na Siri assim que o app é instalado. A Apple exige o nome do app em toda frase e aceita no máximo 10.
@available(iOS 16.0, *)
struct BubblyShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AgendaHojeIntent(),
            phrases: [
                "Agenda de hoje no \(.applicationName)",
                "O que tenho hoje no \(.applicationName)"
            ],
            shortTitle: "Agenda de hoje",
            systemImageName: "calendar"
        )
        AppShortcut(
            intent: AgendaAmanhaIntent(),
            phrases: [
                "Agenda de amanhã no \(.applicationName)",
                "O que tenho amanhã no \(.applicationName)"
            ],
            shortTitle: "Agenda de amanhã",
            systemImageName: "calendar"
        )
        AppShortcut(
            intent: ProximoIntent(),
            phrases: [
                "Próximo cliente no \(.applicationName)",
                "Próxima cliente no \(.applicationName)",
                "Quem é o próximo no \(.applicationName)"
            ],
            shortTitle: "Próximo cliente",
            systemImageName: "person"
        )
        AppShortcut(
            intent: ConfirmarIntent(),
            phrases: [
                "Quem falta confirmar no \(.applicationName)",
                "Confirmações no \(.applicationName)"
            ],
            shortTitle: "Falta confirmar",
            systemImageName: "checkmark.circle"
        )
        AppShortcut(
            intent: LivresHojeIntent(),
            phrases: [
                "Horários livres hoje no \(.applicationName)",
                "Tenho horário hoje no \(.applicationName)"
            ],
            shortTitle: "Livres hoje",
            systemImageName: "clock"
        )
        AppShortcut(
            intent: LivresAmanhaIntent(),
            phrases: [
                "Horários livres amanhã no \(.applicationName)",
                "Tenho horário amanhã no \(.applicationName)"
            ],
            shortTitle: "Livres amanhã",
            systemImageName: "clock"
        )
        AppShortcut(
            intent: ResumoIntent(),
            phrases: [
                "Resumo do dia no \(.applicationName)",
                "Quanto vou receber hoje no \(.applicationName)"
            ],
            shortTitle: "Resumo do dia",
            systemImageName: "chart.bar"
        )
        AppShortcut(
            intent: NovoAgendamentoIntent(),
            phrases: [
                "Novo agendamento no \(.applicationName)",
                "Agendar no \(.applicationName)"
            ],
            shortTitle: "Novo agendamento",
            systemImageName: "plus.circle"
        )
    }
}
