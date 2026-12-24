import UIKit
import BackgroundTasks
import UserNotifications

final class ReleaseDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey:Any]? = nil) -> Bool {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: ReleaseAlerts.identifier, using: .main) { task in
            let work = Task { @MainActor in
                ReleaseAlerts.schedule()
                let ok = await ReleaseAlerts.check()
                task.setTaskCompleted(success: ok && !Task.isCancelled)
            }
            task.expirationHandler = { work.cancel() }
        }
        return true
    }
}

// Only public GitHub project news. There is no iOS binary distribution through this endpoint.
@MainActor
enum ReleaseAlerts {
    nonisolated static let identifier = "app.ledgerone.mobile.releases"
    static let installed = "v0.1.4-alpha.1"
    static let interval: TimeInterval = 12 * 60 * 60
    static let prefs = UserDefaults.standard
    static var enabled: Bool { prefs.bool(forKey: "watchReleases") }
    static var busy = false
    static var generation = 0

    static func schedule() {
        guard enabled else { return }
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: interval)
        try? BGTaskScheduler.shared.submit(request)
    }
    static func configure(_ enable: Bool) async {
        generation += 1
        prefs.set(enable, forKey: "watchReleases")
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier)
        let center = UNUserNotificationCenter.current()
        guard enable else {
            center.removeDeliveredNotifications(withIdentifiers: [identifier])
            return
        }
        let allowed = (try? await center.requestAuthorization(options: [.alert,.sound])) ?? false
        guard enabled else { return }
        if !allowed { PhoneLedger.shared.notice = "Allow notifications in Settings for release alerts." }
        schedule()
        _ = await check()
    }
    static func rank(_ tag: String) -> [Int]? {
        guard tag.range(of: #"^v[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}(-(alpha|beta|rc)\.[0-9]{1,5})?$"#, options:.regularExpression) != nil else { return nil }
        let parts = tag.dropFirst().split(whereSeparator: { $0 == "." || $0 == "-" })
        let core = parts.prefix(3).compactMap { Int($0) }
        guard parts.count == 5 else { return core + [3,0] }
        return core + [["alpha","beta","rc"].firstIndex(of: String(parts[3])) ?? 0,Int(parts[4]) ?? 0]
    }
    static func tags() async throws -> [String] {
        let url = URL(string:"https://api.github.com/repos/synxius/ledger-one-app/releases?per_page=30")!
        var request = URLRequest(url: url, timeoutInterval: 12)
        request.setValue("Ledger-One-iOS", forHTTPHeaderField: "User-Agent")
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (bytes, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, bytes.count <= 1048576,
              let releases = try JSONSerialization.jsonObject(with: bytes) as? [[String:Any]]
        else { throw URLError(.badServerResponse) }
        return releases.compactMap { release in
            guard release["draft"] as? Bool == false, let tag = release["tag_name"] as? String, rank(tag) != nil else { return nil }
            return tag
        }
    }
    static func resume() {
        guard enabled else { return }
        let last = prefs.object(forKey: "lastReleaseCheck") as? Date ?? .distantPast
        if Date().timeIntervalSince(last) >= interval { Task { _ = await check() } }
    }
    static func check() async -> Bool {
        guard enabled, !busy, !Task.isCancelled else { return true }
        busy = true
        defer { busy = false }
        let revision = generation
        do {
            let center = UNUserNotificationCenter.current()
            let settings = await center.notificationSettings()
            guard settings.authorizationStatus == .authorized, enabled, revision == generation else { return true }
            let versions = try await tags()
            guard enabled, !Task.isCancelled, revision == generation else { return false }
            var best = rank(installed) ?? []
            if let old = rank(prefs.string(forKey: "lastReleaseNotice") ?? ""), best.lexicographicallyPrecedes(old) { best = old }
            var winner: String?
            for candidate in versions {
                if let score = rank(candidate), best.lexicographicallyPrecedes(score) {
                    best = score
                    winner = candidate
                }
            }
            if let tag = winner {
                let content = UNMutableNotificationContent()
                content.title = "New Ledger One release"
                content.body = "\(tag) · View project changes on GitHub"
                content.userInfo = ["target":"release","tag":tag]
                content.sound = .default
                try await center.add(UNNotificationRequest(identifier: identifier,content: content,trigger:nil))
                prefs.set(tag,forKey:"lastReleaseNotice")
            }
            prefs.set(Date(),forKey:"lastReleaseCheck")
            return true
        } catch { return false }
    }
}
