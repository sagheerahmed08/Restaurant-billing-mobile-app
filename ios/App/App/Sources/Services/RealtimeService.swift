import Foundation

@MainActor
@Observable
final class RealtimeService {
    static let shared = RealtimeService()

    var onOrdersChanged: (() -> Void)?
    var onMenuChanged: (() -> Void)?
    var onStaffDeactivated: ((String) -> Void)?

    private var socketTask: URLSessionWebSocketTask?
    private var heartbeatTimer: Timer?
    private var heartbeatWatchdogTask: Task<Void, Never>?
    private var pendingHeartbeatRef: String?
    private var reconnectTask: Task<Void, Never>?
    private var debounceOrdersWorkItem: DispatchWorkItem?
    private var currentUserId: String?
    private var currentAccessToken: String?
    private var reconnectAttempts = 0
    private var isManuallyDisconnected = false
    private var refCounter = 1

    private init() {}

    func connect(userId: String, accessToken: String) {
        if currentUserId == userId, currentAccessToken == accessToken, socketTask != nil {
            return
        }
        teardownSocket()
        isManuallyDisconnected = false
        currentUserId = userId
        currentAccessToken = accessToken
        openSocket(userId: userId, accessToken: accessToken)
    }

    private func openSocket(userId: String, accessToken: String) {
        teardownSocket()
        guard let base = AppConfig.shared.supabaseURL,
              let scheme = base.scheme == "https" ? "wss" : "ws",
              var comps = URLComponents(url: base, resolvingAgainstBaseURL: false) else {
            return
        }
        comps.scheme = scheme
        comps.path = "/realtime/v1/websocket"
        comps.queryItems = [
            URLQueryItem(name: "apikey", value: AppConfig.shared.supabaseAnonKey),
            URLQueryItem(name: "vsn", value: "1.0.0")
        ]
        guard let wsURL = comps.url else { return }

        let task = URLSession.shared.webSocketTask(with: wsURL)
        socketTask = task
        task.resume()
        receiveLoop(for: task)

        joinChannel(topic: "realtime:public:orders", table: "orders", filter: nil, accessToken: accessToken)
        joinChannel(topic: "realtime:public:menu_items", table: "menu_items", filter: nil, accessToken: accessToken)
        joinChannel(topic: "realtime:public:menu_item_variants", table: "menu_item_variants", filter: nil, accessToken: accessToken)
        joinChannel(topic: "realtime:public:menu_categories", table: "menu_categories", filter: nil, accessToken: accessToken)
        joinChannel(topic: "realtime:public:staff", table: "staff", filter: "id=eq.\(userId)", accessToken: accessToken)

        heartbeatTimer = Timer.scheduledTimer(withTimeInterval: 25, repeats: true) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.sendHeartbeat()
            }
        }
    }

    func updateToken(_ token: String) {
        guard currentAccessToken != token else { return }
        currentAccessToken = token
        let topics = [
            "realtime:public:orders",
            "realtime:public:menu_items",
            "realtime:public:menu_item_variants",
            "realtime:public:menu_categories",
            "realtime:public:staff"
        ]
        for topic in topics {
            sendJSON([
                "topic": topic,
                "event": "access_token",
                "payload": ["access_token": token],
                "ref": nextRef()
            ])
        }
    }

    func disconnect() {
        isManuallyDisconnected = true
        reconnectTask?.cancel()
        reconnectTask = nil
        reconnectAttempts = 0
        currentUserId = nil
        currentAccessToken = nil
        teardownSocket()
    }

    private func teardownSocket() {
        heartbeatTimer?.invalidate()
        heartbeatTimer = nil
        heartbeatWatchdogTask?.cancel()
        heartbeatWatchdogTask = nil
        pendingHeartbeatRef = nil
        debounceOrdersWorkItem?.cancel()
        debounceOrdersWorkItem = nil
        socketTask?.cancel(with: .goingAway, reason: nil)
        socketTask = nil
    }

    private func nextRef() -> String {
        defer { refCounter += 1 }
        return String(refCounter)
    }

    private func joinChannel(topic: String, table: String, filter: String?, accessToken: String) {
        var change: [String: Any] = [
            "event": "*",
            "schema": "public",
            "table": table
        ]
        if let filter {
            change["filter"] = filter
        }
        sendJSON([
            "topic": topic,
            "event": "phx_join",
            "payload": [
                "config": [
                    "broadcast": ["self": false],
                    "presence": ["key": ""],
                    "postgres_changes": [change]
                ],
                "access_token": accessToken
            ],
            "ref": nextRef()
        ])
    }

    private func sendHeartbeat() {
        guard let activeTask = socketTask else { return }
        let ref = nextRef()
        pendingHeartbeatRef = ref
        heartbeatWatchdogTask?.cancel()
        heartbeatWatchdogTask = Task { [weak self] in
            // Force reconnect promptly (~10s) if Phoenix fails to ack heartbeat,
            // instead of waiting ~3 minutes for a silent TCP socket timeout.
            try? await Task.sleep(nanoseconds: 10_000_000_000)
            guard !Task.isCancelled else { return }
            await MainActor.run {
                guard let self, self.pendingHeartbeatRef == ref else { return }
                self.scheduleReconnectIfNeeded(failedTask: activeTask)
            }
        }
        sendJSON([
            "topic": "phoenix",
            "event": "heartbeat",
            "payload": [:],
            "ref": ref
        ])
    }

    private func sendJSON(_ object: [String: Any]) {
        guard let task = socketTask,
              let data = try? JSONSerialization.data(withJSONObject: object),
              let str = String(data: data, encoding: .utf8) else {
            return
        }
        task.send(.string(str)) { [weak self] error in
            if error != nil {
                Task { @MainActor [weak self] in
                    self?.scheduleReconnectIfNeeded(failedTask: task)
                }
            }
        }
    }

    private func receiveLoop(for task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            Task { @MainActor [weak self] in
                guard let self, self.socketTask === task else { return }
                switch result {
                case .success(let message):
                    self.reconnectAttempts = 0
                    if case .string(let text) = message {
                        self.handleIncoming(text)
                    }
                    self.receiveLoop(for: task)
                case .failure:
                    self.scheduleReconnectIfNeeded(failedTask: task)
                }
            }
        }
    }

    private func scheduleReconnectIfNeeded(failedTask: URLSessionWebSocketTask) {
        guard !isManuallyDisconnected,
              socketTask === failedTask,
              reconnectTask == nil,
              let userId = currentUserId,
              let token = currentAccessToken else {
            return
        }
        teardownSocket()
        let attempt = reconnectAttempts
        reconnectAttempts += 1
        let delaySeconds = min(30.0, pow(2.0, Double(min(attempt, 4))))
        reconnectTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(delaySeconds * 1_000_000_000))
            guard !Task.isCancelled else { return }
            await MainActor.run {
                guard let self, !self.isManuallyDisconnected else { return }
                self.reconnectTask = nil
                self.openSocket(userId: self.currentUserId ?? userId, accessToken: self.currentAccessToken ?? token)
            }
        }
    }

    private func handleIncoming(_ text: String) {
        // Any inbound frame proves the socket is alive; cancel pending heartbeat watchdog.
        pendingHeartbeatRef = nil
        heartbeatWatchdogTask?.cancel()
        heartbeatWatchdogTask = nil

        guard let data = text.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let event = json["event"] as? String,
              event == "postgres_changes",
              let payload = json["payload"] as? [String: Any],
              let body = payload["data"] as? [String: Any] else {
            return
        }

        let table = (body["table"] as? String) ?? ""
        switch table {
        case "orders":
            debounceOrdersWorkItem?.cancel()
            let work = DispatchWorkItem { [weak self] in
                self?.onOrdersChanged?()
            }
            debounceOrdersWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15, execute: work)

        case "menu_items", "menu_item_variants", "menu_categories":
            onMenuChanged?()

        case "staff":
            let changeType = (body["type"] as? String) ?? ""
            if changeType == "DELETE" {
                onStaffDeactivated?("Your account was deactivated — contact the owner.")
            } else if let record = body["record"] as? [String: Any],
                      let active = record["is_active"] as? Bool,
                      !active {
                onStaffDeactivated?("Your account was deactivated — contact the owner.")
            }

        default:
            break
        }
    }
}
