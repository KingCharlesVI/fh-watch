import Foundation

/// The match as it stands, for the dugout display: the same contract as LiveState in
/// packages/shared/src/live.ts (and the Wear OS app's Live.kt). The watch sends one to the API
/// (LiveSender) whenever something changes, and every so often besides; the display counts on from
/// `at` by itself in between. A dictionary, so every field is written, nulls included, as the
/// API's schema wants.
extension MatchRecord {
    private static let maxMs: Int64 = 24 * 60 * 60 * 1000

    private static func ms(_ value: Int64) -> Int64 { min(max(value, 0), maxMs) }

    private static func text(_ value: String?, _ max: Int) -> Any {
        guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else { return NSNull() }
        return String(trimmed.prefix(max))
    }

    private static func team(_ team: Team) -> [String: Any] {
        ["name": text(team.name, 80) as? String ?? "Team", "color": team.color]
    }

    private static func player(_ value: Int?) -> Any { value.map { $0 as Any } ?? NSNull() }

    func liveState(_ now: Moment) -> [String: Any] {
        let c = clock
        let so = shootout
        let inShootout = c.phase == .shootout || !so.home.isEmpty || !so.away.isEmpty
        let goals: [Goal] = activeEvents.compactMap { if case let .goal(g) = $0 { return g } else { return nil } }
        let s = score
        return [
            "matchId": id,
            "at": now.iso,
            // The display's phases are the engine's, in lower case (ready, playing, next_period, ...).
            "phase": c.phase.rawValue.lowercased(),
            "period": c.period,
            "periods": settings.periods,
            "periodLengthMs": Self.ms(settings.periodLengthMs),
            "running": c.running,
            "periodElapsedMs": Self.ms(periodElapsedMs(now)),
            "breakRemainingMs": c.phase == .breakTime ? Self.ms(breakRemainingMs(now)) as Any : NSNull(),
            "teams": ["home": Self.team(document.teams.home), "away": Self.team(document.teams.away)],
            "score": ["home": s.home, "away": s.away],
            "suspensions": suspensions(now).suffix(24).map { sus -> [String: Any] in
                [
                    "team": sus.team.rawValue,
                    "player": Self.player(sus.player),
                    "color": sus.color == .green ? "green" : "yellow",
                    "remainingMs": Self.ms(sus.remainingMs),
                    "totalMs": Self.ms(sus.totalMs),
                ]
            },
            "goals": goals.suffix(60).map { g -> [String: Any] in
                ["team": g.team.rawValue, "player": Self.player(g.player), "period": g.period, "clockMs": Self.ms(g.clockMs)]
            },
            "shootout": inShootout ? ["home": Array(so.home.prefix(40)), "away": Array(so.away.prefix(40))] as Any : NSNull(),
            "venue": Self.text(document.venue, 120),
            "competition": Self.text(document.competition, 120),
        ]
    }

    /// The snapshot as JSON, as the phone passes it on.
    func liveJSON(_ now: Moment) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: liveState(now), options: [.sortedKeys]) else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}
