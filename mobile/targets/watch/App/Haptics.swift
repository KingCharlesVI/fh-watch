import WatchKit

/// Distinct patterns, so the umpire can tell alerts apart without looking. watchOS has a
/// fixed set of haptics rather than custom vibrations, so they're built from those, as
/// close as it allows to the Wear OS app's:
///
/// - clock started or stopped: one buzz
/// - two minutes left in the period: two buzzes
/// - one minute left: three buzzes
/// - 10 seconds left of a suspension: two falling buzzes, slower
/// - a suspension over: three falling buzzes, slower
/// - end of the period, and the 8 seconds of a shoot-out: strong, light, light, strong
/// - end of a break: four quick taps
enum Haptics {
    static func alert(_ alerts: [Alert]) {
        for a in alerts {
            switch a {
            case .twoMinutesLeft: buzzes(2)
            case .oneMinuteLeft: buzzes(3)
            case .timeUp: timeUp()
            // A different haptic and a slower beat, to tell them from the period's two- and one-minute alerts.
            case .suspensionEnding: play([.directionDown, .directionDown], gap: 0.9)
            case .suspensionOver: play([.directionDown, .directionDown, .directionDown], gap: 0.9)
            case .breakOver: play([.click, .click, .click, .click], gap: 0.25)
            }
        }
    }

    /// The clock started or stopped, whichever way it was done.
    static func buzz() { buzzes(1) }

    /// A shoot-out's 8 seconds are up.
    static func shootoutTimeUp() { timeUp() }

    private static func timeUp() {
        play([.notification, .directionUp, .directionUp, .notification], gap: 0.45)
    }

    private static func buzzes(_ n: Int) {
        play(Array(repeating: .notification, count: n), gap: 0.6)
    }

    private static func play(_ pattern: [WKHapticType], gap: TimeInterval) {
        for (i, type) in pattern.enumerated() {
            DispatchQueue.main.asyncAfter(deadline: .now() + gap * Double(i)) {
                WKInterfaceDevice.current().play(type)
            }
        }
    }
}
