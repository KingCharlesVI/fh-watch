import Foundation
import Observation

/// A just-recorded event the umpire can take back with one tap for a few seconds.
struct UndoOffer: Equatable {
    let seq: Int
    let label: String
    let untilElapsedMs: Int64
}

/// The match in progress: applies the umpire's actions through the engine and writes
/// every change to storage before anything else sees it. A timer logs suspensions as
/// they end and gives alerts, with the wrist down too (the workout session keeps the
/// app running). It fires only when the next one is due, not every second.
@MainActor
@Observable
final class MatchController {
    static let undoWindowMs: Int64 = 10_000
    /// How long a shoot-out lasts (FIH).
    static let shootoutMs: Int64 = 8_000
    /// How often the match goes to the dugout display when nothing has changed.
    static let liveEveryMs: Int64 = 30_000
    /// How soon to try again when the display's server couldn't be reached.
    static let liveRetryMs: Int64 = 5_000

    /// The match being played, or nil.
    private(set) var active: MatchRecord?
    private(set) var undoOffer: UndoOffer?
    /// A match whose final whistle has just gone, for its summary.
    var finishedId: String?
    /// Why the last action wasn't allowed.
    var refused: String?
    /// A setup that just arrived from the phone, until the setup screen opens with it.
    var phoneSetup: Setup?
    /// Bumped when the stored matches change, so lists reload.
    private(set) var storeVersion = 0
    /// When the running shoot-out timer started (elapsed ms), or nil. Not saved: it lasts 8 seconds.
    private(set) var shootoutTimerStart: Int64?

    let store: MatchStore
    let prefs: Prefs
    let sync: PhoneSync
    let workout = WorkoutRecorder()
    @ObservationIgnored private var createdAt: Int64 = 0
    @ObservationIgnored private var timer: Timer?
    @ObservationIgnored private var shootoutTimer: Task<Void, Never>?
    @ObservationIgnored private var liveTask: Task<Void, Never>?

    init(store: MatchStore, prefs: Prefs, sync: PhoneSync) {
        self.store = store
        self.prefs = prefs
        self.sync = sync
        sync.onSetup = { [weak self] setup in
            self?.prefs.lastSetup = setup
            self?.phoneSetup = setup
        }
        sync.onSynced = { [weak self] _ in self?.storeVersion += 1 }
    }

    /// Picks up a match that was in progress when the app last stopped.
    func restore() {
        store.deleteSyncedBefore(nowMs - 30 * 24 * 60 * 60 * 1000)
        guard let row = store.active() else { return }
        createdAt = row.createdAt
        active = row.record
        sendLive()
        tick()
        if row.record.clock.phase != .ready { Task { await workout.recover() } }
    }

    func create(settings: MatchSettings, teams: Teams, venue: String?, competition: String? = nil) throws {
        let now = currentMoment()
        createdAt = now.wallMs
        let record = try Engine.newMatch(settings: settings, teams: teams, venue: venue, now: now, competition: competition)
        save(record)
        active = record
        sendLive()
    }

    /// Throws away a match that never started.
    func discard() {
        guard let record = active, record.clock.phase == .ready else { return }
        store.delete(record.id)
        active = nil
        stopTicking()
        sendLive()
    }

    /// Applies an action to the match. With `undoLabel`, the event it records can be
    /// taken back from the match screen for `undoWindowMs`.
    func perform(_ undoLabel: String? = nil, _ action: (MatchRecord, Moment) throws -> MatchRecord) {
        guard let current = active else { return }
        let now = currentMoment()
        let next: MatchRecord
        do {
            next = try action(current, now)
        } catch let e as MatchRuleError {
            refused = e.message
            return
        } catch {
            refused = String(describing: error)
            return
        }
        guard next != current else { return }
        save(next)
        active = next
        sendLive()
        // The clock may have started or stopped, or a suspension begun.
        scheduleTick()
        if next.document.events.dropFirst(current.document.events.count).contains(where: { if case .shootoutAttempt = $0 { return true } else { return false } }) {
            stopShootoutTimer()
        }
        // One buzz whenever the clock starts or stops, however it was done.
        if next.clock.running != current.clock.running { Haptics.buzz() }
        // The workout starts with the first period.
        if current.clock.phase == .ready && next.clock.phase != .ready { Task { await workout.start() } }
        if let undoLabel {
            let recorded = next.document.events.dropFirst(current.document.events.count).last { $0.isUndoable }
            undoOffer = recorded.map { UndoOffer(seq: $0.seq, label: undoLabel, untilElapsedMs: now.elapsedMs + Self.undoWindowMs) }
        }
        if next.clock.phase == .ended { finish(next) }
    }

    func undo(_ offer: UndoOffer) {
        undoOffer = nil
        perform { try $0.undo(seq: offer.seq, now: $1) }
    }

    /// The 8 s button in a shootout: starts the 8 seconds a shoot-out lasts, with the
    /// period-end haptic when they're up, or stops them early. Recording the attempt stops them too.
    func toggleShootoutTimer() {
        let running = shootoutTimerStart != nil
        stopShootoutTimer()
        if running { return }
        shootoutTimerStart = currentMoment().elapsedMs
        shootoutTimer = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(Self.shootoutMs))
            guard !Task.isCancelled, let self else { return }
            self.shootoutTimerStart = nil
            Haptics.shootoutTimeUp()
        }
    }

    private func stopShootoutTimer() {
        shootoutTimer?.cancel()
        shootoutTimer = nil
        shootoutTimerStart = nil
    }

    /// Moves time on: logs suspensions that ran out and gives alerts.
    private func tick() {
        guard let current = active else { return }
        let now = currentMoment()
        if let offer = undoOffer, now.elapsedMs > offer.untilElapsedMs { undoOffer = nil }
        let result = current.tick(now)
        if result.record != current {
            save(result.record)
            active = result.record
            sendLive()
        }
        Haptics.alert(result.alerts)
        scheduleTick()
    }

    /// Sets the timer for when the next alert or suspension end is due. Nothing is
    /// timed with the clock stopped, so then there's no timer at all.
    private func scheduleTick() {
        stopTicking()
        guard let wait = active?.untilNextTick(currentMoment()) else { return }
        let t = Timer(timeInterval: Double(wait) / 1000, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    /// The dugout display: the match as it stands, to the API, now and every `liveEveryMs` until
    /// it next changes, so the display catches up after a dropout. A change cancels the wait (and a
    /// request still going), so each one goes at once. With the display off, this only looks at
    /// the iPhone's settings now and then.
    private func sendLive() {
        liveTask?.cancel()
        liveTask = nil
        guard let record = active else { return }
        liveTask = Task {
            while !Task.isCancelled {
                guard let json = record.liveJSON(currentMoment()) else { return }
                let result = await LiveSender.send(matchId: record.id, json: json)
                try? await Task.sleep(for: .milliseconds(result == .retry ? Self.liveRetryMs : Self.liveEveryMs))
            }
        }
    }

    private func stopTicking() {
        timer?.invalidate()
        timer = nil
    }

    private func save(_ record: MatchRecord) {
        let ended = record.clock.phase == .ended
        let existing = store.get(record.id)
        store.save(StoredMatch(
            record: record,
            sync: ended ? .pending : .none,
            createdAt: createdAt,
            updatedAt: nowMs,
            syncedAt: nil,
            fitness: existing?.fitness
        ))
    }

    private func finish(_ record: MatchRecord) {
        active = nil
        undoOffer = nil
        stopTicking()
        sendLive()
        // The final whistle, for the display: the match stops being active, so nothing else sends it.
        if let json = record.liveJSON(currentMoment()) {
            Task {
                if await LiveSender.send(matchId: record.id, json: json) == .retry {
                    try? await Task.sleep(for: .milliseconds(Self.liveRetryMs))
                    _ = await LiveSender.send(matchId: record.id, json: json)
                }
            }
        }
        finishedId = record.id
        storeVersion += 1
        Task {
            let fitness = await workout.finish(keep: prefs.recordWorkout)
            if let fitness, var row = store.get(record.id) {
                row.fitness = fitness
                store.save(row)
            }
            sync.send(record.document, fitness: fitness)
        }
    }

    /// Deletes a match from the watch. One the phone already has stays on the phone; one
    /// still queued for it is withdrawn, so it doesn't turn up there later (the Wear OS app
    /// does the same with its Data Layer item).
    func delete(_ id: String) {
        sync.cancelPending(id)
        store.delete(id)
        storeVersion += 1
    }

    func resend(_ id: String) {
        guard let row = store.get(id) else { return }
        sync.send(row.record.document, fitness: row.fitness)
    }
}
