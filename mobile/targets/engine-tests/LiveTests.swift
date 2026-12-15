import Foundation
import XCTest
@testable import MatchEngine

/// The dugout display's snapshot: the same cases as the Wear OS app's LiveStateTest.kt.
final class LiveTests: XCTestCase {
    var t = FakeTime()

    override func setUp() {
        t = FakeTime()
    }

    private func newMatch() throws -> MatchRecord {
        try Engine.newMatch(settings: quarters, teams: teams, venue: "Pitch 1", now: t.now, competition: "South Men's Division 2")
    }

    /// The snapshot as the phone gets it: JSON, read back.
    private func json(_ m: MatchRecord) throws -> [String: Any] {
        let text = try XCTUnwrap(m.liveJSON(t.now))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any])
    }

    func testBeforeTheStartTheSnapshotIsTheSetup() throws {
        let s = try json(newMatch())
        XCTAssertEqual(s["phase"] as? String, "ready")
        XCTAssertEqual(s["periodLengthMs"] as? Int64, 15 * MIN)
        XCTAssertEqual(s["periods"] as? Int, 4)
        XCTAssertEqual(s["running"] as? Bool, false)
        XCTAssertTrue(s["breakRemainingMs"] is NSNull)
        XCTAssertTrue(s["shootout"] is NSNull)
        XCTAssertEqual((s["teams"] as? [String: [String: String]])?["home"]?["name"], "Oxford Hawks M1")
        XCTAssertEqual(s.keys.count, 17)
    }

    func testInPlayItHasTheClockTheScoreAndTheSuspensions() throws {
        var m = try newMatch().startPeriod(t.now)
        t.advance(3 * MIN)
        m = try m.goal(team: .home, player: 9, method: .field, now: t.now)
            .card(team: .away, player: 4, kind: .green, now: t.now)
            .card(team: .home, player: 3, kind: .red, now: t.now)
        t.advance(MIN)
        m = try m.stopClock(t.now)
        t.advance(MIN)
        let s = try json(m)
        XCTAssertEqual(s["phase"] as? String, "playing")
        XCTAssertEqual(s["running"] as? Bool, false)
        XCTAssertEqual(s["periodElapsedMs"] as? Int64, 4 * MIN)
        XCTAssertEqual(s["score"] as? [String: Int], ["home": 1, "away": 0])
        let goals = try XCTUnwrap(s["goals"] as? [[String: Any]])
        XCTAssertEqual(goals.count, 1)
        XCTAssertEqual(goals[0]["player"] as? Int, 9)
        XCTAssertEqual(goals[0]["clockMs"] as? Int64, 3 * MIN)
        // The red card isn't a suspension that ends.
        let suspensions = try XCTUnwrap(s["suspensions"] as? [[String: Any]])
        XCTAssertEqual(suspensions.count, 1)
        XCTAssertEqual(suspensions[0]["team"] as? String, "away")
        XCTAssertEqual(suspensions[0]["color"] as? String, "green")
        XCTAssertEqual(suspensions[0]["remainingMs"] as? Int64, MIN)
        XCTAssertEqual(suspensions[0]["totalMs"] as? Int64, 2 * MIN)
        XCTAssertEqual(s["at"] as? String, t.now.iso)
    }

    func testInABreakItCountsTheBreakDown() throws {
        var m = try newMatch().startPeriod(t.now)
        t.advance(15 * MIN)
        m = try m.endPeriod(t.now)
        t.advance(30_000)
        let s = try json(m)
        XCTAssertEqual(s["phase"] as? String, "break")
        XCTAssertEqual(s["breakRemainingMs"] as? Int64, 90_000)
        XCTAssertEqual(s["periodElapsedMs"] as? Int64, 15 * MIN)
    }

    func testAShootoutIsShownAsItGoes() throws {
        var m = try newMatch()
        for p in 1...4 {
            m = try m.startPeriod(t.now)
            t.advance(15 * MIN)
            m = try m.endPeriod(t.now)
            if p < 4 { m = try m.nextPeriod() }
        }
        m = try m.startShootout()
            .shootoutAttempt(team: .home, player: 7, scored: true, now: t.now)
            .shootoutAttempt(team: .away, player: 2, scored: false, now: t.now)
        let s = try json(m)
        XCTAssertEqual(s["phase"] as? String, "shootout")
        XCTAssertEqual(s["shootout"] as? [String: [Bool]], ["home": [true], "away": [false]])
    }
}
