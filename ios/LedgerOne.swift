import SwiftUI
import WebKit
import LocalAuthentication
import AppIntents
import UniformTypeIdentifiers
import UserNotifications

@main
struct LedgerOneApp: App {
    @UIApplicationDelegateAdaptor(ReleaseDelegate.self) private var releaseDelegate
    @StateObject private var ledger = PhoneLedger.shared
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ZStack {
                if ledger.loaded {
                    PhoneWebView(model: ledger)
                        .safeAreaInset(edge: .bottom) {
                            NavigationDock(model: ledger).padding(.horizontal, 13).padding(.bottom, 6)
                        }
                }
                if ledger.locked || phase != .active {
                    Color(uiColor: .systemBackground).ignoresSafeArea()
                    if phase == .active {
                        Button("Unlock Ledger One App", systemImage: "lock.open") { ledger.unlock() }
                            .buttonStyle(.borderedProminent)
                    }
                }
            }
            .tint(ledger.dark ? Color(red:0.43,green:0.9,blue:0.7) : Color(red:0,green:0.41,blue:0.32))
            .preferredColorScheme(ledger.loaded ? (ledger.dark ? .dark : .light) : nil)
            .onChange(of: phase, initial: true) { _, next in
                if next == .background { ledger.protect() }
                if next == .active { ledger.unlock(); ReleaseAlerts.resume() }
            }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.protectedDataWillBecomeUnavailableNotification)) { _ in
                ledger.expire()
            }
            .fileExporter(isPresented: $ledger.exporting, document: ledger.document,
                          contentType: ledger.fileType, defaultFilename: ledger.filename) { result in
                if case .failure(let error) = result { ledger.notice = error.localizedDescription }
                ledger.document = nil
            }
            .alert("Ledger One App", isPresented: Binding(
                get: { ledger.notice != nil }, set: { if !$0 { ledger.notice = nil } }
            )) {
                Button("OK", role: .cancel) {}
            } message: { Text(ledger.notice ?? "") }
        }
    }
}

struct LocalExport: FileDocument {
    static var readableContentTypes: [UTType] { [.data] }
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws {
        guard let content = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        data = content
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}

struct NavigationDock: View {
    @ObservedObject var model: PhoneLedger
    let tabs = [("home","Home","house"), ("activity","Activity","list.bullet.rectangle"),
                ("invest","Invest","chart.line.uptrend.xyaxis"), ("more","More","square.grid.2x2")]
    var body: some View {
        HStack(spacing: 12) {
            HStack(spacing: 0) {
                ForEach(tabs, id: \.0) { tab in
                    let selected = model.tab == tab.0
                    Button {
                        model.tap()
                        model.invoke("actions.go(destination)", ["destination": tab.0])
                    } label: {
                        VStack(spacing: 3) {
                            Image(systemName: tab.2).font(.system(size: 19))
                            Text(tab.1).font(.caption2.bold())
                        }
                        .frame(maxWidth: .infinity, minHeight: 48)
                        .foregroundStyle(selected ? Color.accentColor : Color.primary)
                        .background(selected ? Color.accentColor.opacity(0.15) : .clear, in: Capsule())
                    }
                }
            }.padding(5).ledgerGlass()
            Button { model.tap(); model.invoke("actions.add()") } label: {
                Image(systemName: "plus").font(.title2).frame(width: 56,height: 56)
            }.accessibilityLabel("Add transaction").ledgerGlass()
        }.buttonStyle(.plain)
    }
}

extension View {
    @ViewBuilder func ledgerGlass() -> some View {
        if #available(iOS 26.0, *) {
            self.glassEffect(.regular.interactive(), in: Capsule())
        } else {
            self.background(.thinMaterial, in: Capsule())
        }
    }
}

struct PhoneWebView: UIViewRepresentable {
    let model: PhoneLedger
    func makeUIView(context: Context) -> WKWebView { model.web }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

@MainActor
final class PhoneLedger: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate, UNUserNotificationCenterDelegate {
    static let shared = PhoneLedger()
    private var reminderTarget: String?
    private var releaseTag: String?
    private var reminderTasks: [String:Task<Void,Never>] = [:]
    private override init() {
        super.init()
        UNUserNotificationCenter.current().delegate = self
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
        willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .list]
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse) async {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let target = response.notification.request.content.userInfo["target"] as? String,
              ["activity","invest","release"].contains(target) else { return }
        let tag = response.notification.request.content.userInfo["tag"] as? String
        await MainActor.run {
            if target == "release" { self.releaseTag = tag }
            else { self.reminderTarget = target }
            self.flushAlerts()
        }
    }
    private func reminder(_ key: String, _ command: String) {
        guard ["activity","invest"].contains(key) else { return }
        if command == "settings" {
            if let url = URL(string: UIApplication.openNotificationSettingsURLString) {
                UIApplication.shared.open(url)
            }
            return
        }
        let taskID = command == "test" ? "test" : key
        let previous = reminderTasks[taskID]
        previous?.cancel()
        reminderTasks[taskID] = Task {
            await previous?.value
            guard !Task.isCancelled else { return }
            let center = UNUserNotificationCenter.current()
            let ids = (0...7).map { "ledger.\(key).\($0)" }
            if command != "test" {
                center.removePendingNotificationRequests(withIdentifiers: ids)
                center.removeDeliveredNotifications(withIdentifiers: ids)
                if command == "disable" { return }
            }
            do {
                let allowed = try await center.requestAuthorization(options: [.alert,.sound])
                guard !Task.isCancelled else { return }
                guard allowed else {
                    self.notice = "Notifications are off. Enable them in Settings and save your reminder again."
                    return
                }
                let content = UNMutableNotificationContent()
                content.title = "Ledger One App"
                content.sound = .default
                content.userInfo = ["target":key]
                if command == "test" {
                    content.body = "Test reminder. Tap to review your entries."
                    try await center.add(UNNotificationRequest(identifier:"ledger.test",content:content,trigger:nil))
                    return
                }
                let json = try self.read("ledger")
                guard let record = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String:Any],
                      let prefs = record["prefs"] as? [String:Any],
                      let rules = prefs["reminders"] as? [String:[String:Any]],
                      let rule = rules[key], rule["enabled"] as? Bool == true,
                      let time = rule["time"] as? String, let mode = rule["mode"] as? String,
                      let day = rule["day"] as? Int, (1...28).contains(day),
                      let weekdays = rule["days"] as? [Int] else { throw CocoaError(.fileReadCorruptFile) }
                let clock = time.split(separator:":").compactMap { Int($0) }
                let days = mode == "weekly" ? weekdays.filter { (1...7).contains($0) } : [0]
                guard clock.count == 2, !days.isEmpty else { throw CocoaError(.fileReadCorruptFile) }
                content.body = key == "invest" ? "Time to update your investment values." : "Time to review your transactions."
                for weekday in days {
                    guard !Task.isCancelled else { return }
                    var parts = DateComponents()
                    parts.hour = clock[0]
                    parts.minute = clock[1]
                    if weekday > 0 { parts.weekday = weekday % 7 + 1 }
                    if mode == "monthly" { parts.day = day }
                    let trigger = UNCalendarNotificationTrigger(dateMatching:parts,repeats:true)
                    try await center.add(UNNotificationRequest(identifier:ids[weekday],content:content,trigger:trigger))
                }
            } catch {
                if command != "test" { center.removePendingNotificationRequests(withIdentifiers:ids) }
                if !Task.isCancelled { self.notice = "Could not set the reminder. Check notification settings and try again." }
            }
        }
    }
    @Published var tab = "home"
    @Published var dark = UITraitCollection.current.userInterfaceStyle == .dark
    @Published var locked = true
    @Published var loaded = false
    @Published var exporting = false
    @Published var document: LocalExport?
    @Published var notice: String?
    var filename = ""
    var fileType = UTType.data
    var alerts: [[String:String]] = []
    private var ready = false
    private var authenticating = false
    private var context: LAContext?
    private var resumeUntil: ContinuousClock.Instant?
    private let feedback = UIImpactFeedbackGenerator(style: .light)
    private let prefs = UserDefaults.standard
    private let directory = URL.applicationSupportDirectory.appendingPathComponent("Ledger", isDirectory: true)
    private var page: URL? { Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") }
    lazy var web: WKWebView = {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "ledger")
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.scrollView.contentInsetAdjustmentBehavior = .never
        return view
    }()

    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.standardizedFileURL == page?.standardizedFileURL ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
        ready = false
        view.reload()
    }
    func invoke(_ script: String, _ args: [String: Any] = [:]) {
        guard !locked else { return }
        web.callAsyncJavaScript(script, arguments: args, in: nil, in: .page) { [weak self] result in
            if case .failure(let error) = result { self?.notice = error.localizedDescription }
        }
    }
    func tap() {
        guard !locked, prefs.object(forKey:"haptics") as? Bool != false else { return }
        feedback.impactOccurred()
    }
    func protect() {
        guard prefs.bool(forKey:"lock"), !locked else { return }
        let delay = prefs.object(forKey:"lockMinutes") as? Int ?? 5
        locked = true
        resumeUntil = [1,2,5,10,15].contains(delay) && UIApplication.shared.isProtectedDataAvailable
            ? ContinuousClock.now.advanced(by: .seconds(delay * 60)) : nil
    }
    func expire() {
        resumeUntil = nil
        if prefs.bool(forKey:"lock") { locked = true }
        context?.invalidate()
        context = nil
        authenticating = false
    }
    private func authenticate(_ done: @escaping () -> Void) {
        guard !authenticating else { return }
        authenticating = true
        let context = LAContext()
        self.context = context
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Access your financial records") { ok, _ in
            Task { @MainActor in
                guard self.context === context else { return }
                self.context = nil
                self.authenticating = false
                if ok && UIApplication.shared.isProtectedDataAvailable { done() }
            }
        }
    }
    func unlock() {
        guard UIApplication.shared.isProtectedDataAvailable else { expire(); return }
        let fresh = resumeUntil.map { ContinuousClock.now < $0 } ?? false
        resumeUntil = nil
        if locked && prefs.bool(forKey:"lock") && !fresh { authenticate { self.showBook() } }
        else { showBook() }
    }
    private func showBook() {
        locked = false
        if !loaded {
            guard let page else { notice = "App resources missing."; return }
            loaded = true
            web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        } else { flushAlerts() }
    }
    func flushAlerts() {
        if !locked, ready, let tag = releaseTag {
            releaseTag = nil
            invoke("iosReleaseNotice(tag)", ["tag":tag])
        }
        if !locked, ready, let target = reminderTarget {
            reminderTarget = nil
            invoke("openReminder(target)", ["target":target])
        }
        guard !locked, ready, !alerts.isEmpty else { return }
        let batch = alerts
        alerts.removeAll()
        invoke("const allowed = batch.filter(event => acceptsEmail(db.prefs, event)); if (allowed.length) { queueAlerts(allowed); navigate('inbox'); }",["batch":batch])
    }
    func read(_ key: String) throws -> String {
        let url = directory.appendingPathComponent(key)
        if !FileManager.default.fileExists(atPath:url.path) { return "" }
        return try String(contentsOf:url,encoding:.utf8)
    }
    private func save(_ json: String) throws {
        let record = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String:Any]
        guard let settings = record?["prefs"] as? [String:Any] else { throw CocoaError(.fileReadCorruptFile) }
        var folder = directory
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try folder.setResourceValues(flags)
        let day = Calendar.current.startOfDay(for: Date())
        if settings["daily"] as? Bool == true && prefs.object(forKey: "day") as? Date != day {
            let previous = try read("ledger")
            try Data((previous.isEmpty ? json : previous).utf8).write(to: folder.appendingPathComponent("recovery"), options: [.atomic,.completeFileProtection])
            prefs.set(day,forKey:"day")
        }
        try Data(json.utf8).write(to: folder.appendingPathComponent("ledger"), options: [.atomic,.completeFileProtection])
        prefs.set(settings["lock"] as? Bool ?? false,forKey:"lock")
        prefs.set(settings["lockMinutes"] as? Int ?? 5, forKey:"lockMinutes")
        prefs.set(settings["haptics"] as? Bool ?? true, forKey:"haptics")
    }
    private func checkUpdates() async {
        var json = ""
        do {
            let tags = try await ReleaseAlerts.tags()
            json = String(decoding: try JSONEncoder().encode(tags), as: UTF8.self)
        } catch {}
        invoke("showUpdates(json)", ["json":json])
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, !locked,
              message.frameInfo.request.url?.standardizedFileURL == page?.standardizedFileURL,
              let body = message.body as? [String: Any] else { return }
        do {
            switch body["action"] as? String {
            case "tap": tap()
            case "reminder":
                reminder(body["key"] as? String ?? "", body["command"] as? String ?? "")
            case "lockNow": expire()
            case "checkUpdates":
                Task { await self.checkUpdates() }
            case "releaseAlerts":
                let enabled = body["enabled"] as? Bool ?? false
                Task { await ReleaseAlerts.configure(enabled) }
            case "project":
                let root = URL(string: "https://github.com/synxius/ledger-one-app")!
                let target = body["page"] as? String
                var url = target == "repo" ? root : root.appendingPathComponent("releases")
                if target == "guide" { url = root.appendingPathComponent("blob/main/docs/guide.md") }
                if target == "notes", let tag = body["tag"] as? String,
                   tag.range(of: #"^v[0-9]+\.[0-9]+\.[0-9]+(-(alpha|beta|rc)\.[0-9]+)?$"#, options:.regularExpression) != nil {
                    url = url.appendingPathComponent("tag").appendingPathComponent(tag)
                }
                UIApplication.shared.open(url)
            case "ready":
                let json = try read("ledger")
                invoke("start(json)", ["json":json])
                ready = true
                flushAlerts()
            case "save":
                if let json = body["json"] as? String { try save(json) }
            case "tab":
                let value = body["tab"] as? String ?? "more"
                tab = ["home","activity","invest"].contains(value) ? value : "more"
                dark = body["night"] as? Bool ?? false
            case "recover":
                invoke("receiveLocalCopy(json)",["json":try read("recovery")])
            case "lock":
                authenticate { self.invoke("lockChanged(enabled)",["enabled":body["enabled"] as? Bool ?? false]) }
            case "export":
                guard let name = body["name"] as? String, let encoded = body["base64"] as? String,
                      let bytes = Data(base64Encoded: encoded) else { return }
                filename = name
                fileType = UTType(filenameExtension:(name as NSString).pathExtension) ?? .data
                document = LocalExport(data:bytes)
                exporting = true
            default: break
            }
        } catch {
            notice = "Storage error. " + error.localizedDescription
            if ready { web.reload() }
        }
    }
}

struct ReviewPaymentIntent: AppIntent {
    static var title: LocalizedStringResource = "Review a payment alert"
    static var openAppWhenRun: Bool = true
    @Parameter(title:"Alert text") var text: String
    @MainActor func perform() async throws -> some IntentResult {
        PhoneLedger.shared.alerts.append(["text":String(text.prefix(1600)), "source":"Shortcuts"])
        PhoneLedger.shared.flushAlerts()
        return .result()
    }
}

struct ReviewEmailIntent: AppIntent {
    static var title: LocalizedStringResource = "Review a transaction email"
    static var openAppWhenRun: Bool = true
    @Parameter(title:"Receiving email address") var inbox: String
    @Parameter(title:"Payment text") var text: String
    @MainActor func perform() async throws -> some IntentResult {
        guard inbox.count <= 254 else { return .result() }
        PhoneLedger.shared.alerts.append(["text":String(text.prefix(1600)),"source":"Email preview","inbox":inbox])
        PhoneLedger.shared.flushAlerts()
        return .result()
    }
}
