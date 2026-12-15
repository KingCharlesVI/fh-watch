import Foundation
import WatchConnectivity

/// Sends the match as it stands straight to the API, for the dugout display (see docs/design.md),
/// so the iPhone app needn't be open. The watch goes online through the iPhone's connection when
/// it's in reach, or its own Wi-Fi or cellular; the workout session keeps the app running.
///
/// The iPhone puts what it needs in the application context when the umpire turns the display
/// on: `liveEnabled`, `liveApiUrl` and `liveToken`, a send token that can do nothing but this.
/// WatchConnectivity keeps the last context on the watch, so it's there for every match.
enum LiveSender {
    enum Result {
        case sent
        /// The display is off, or the iPhone hasn't set it up.
        case off
        /// No connection, or the server had a problem: worth trying again soon.
        case retry
        /// The server said no (the token was replaced, say): trying again soon won't help.
        case refused
    }

    struct Config {
        let apiUrl: String
        let token: String
    }

    static var config: Config? {
        guard WCSession.isSupported() else { return nil }
        let context = WCSession.default.receivedApplicationContext
        guard context["liveEnabled"] as? Bool == true,
              let url = (context["liveApiUrl"] as? String)?.trimmingCharacters(in: CharacterSet(charactersIn: "/")),
              url.hasPrefix("https://") || url.hasPrefix("http://"),
              let token = context["liveToken"] as? String, !token.isEmpty else { return nil }
        return Config(apiUrl: url, token: token)
    }

    static func send(matchId: String, json: String) async -> Result {
        guard let config, let url = URL(string: "\(config.apiUrl)/v1/live/matches/\(matchId)") else { return .off }
        var request = URLRequest(url: url, timeoutInterval: 10)
        request.httpMethod = "PUT"
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.setValue(config.token, forHTTPHeaderField: "x-live-token")
        request.httpBody = Data(json.utf8)
        do {
            let (_, response) = try await URLSession.shared.data(for: request)
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            switch code {
            case 200 ..< 300: return .sent
            case 408, 429, 500...: return .retry
            default:
                NSLog("FH: the server refused the live match (%d)", code)
                return .refused
            }
        } catch {
            return .retry
        }
    }
}
