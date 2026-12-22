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
    private var debounceOrdersWorkItem: DispatchWorkItem?
    private var currentUserId: String?
    private var currentAccessToken: String?
    private var refCounter = 1

    private init() {}

    func connect(userId: String, accessToken: String) {
        disconnect()
        currentUserId = userId
        currentAccessToken = accessToken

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
        receiveLoop()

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
        heartbeatTimer?.invalidate()
        heartbeatTimer = nil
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
        sendJSON([
            "topic": "phoenix",
            "event": "heartbeat",
            "payload": [:],
            "ref": nextRef()
        ])
    }

    private func sendJSON(_ object: [String: Any]) {
        guard let socketTask,
              let data = try? JSONSerialization.data(withJSONObject: object),
              let str = String(data: data, encoding: .utf8) else {
            return
        }
        socketTask.send(.string(str)) { _ in }
    }

    private func receiveLoop() {
        socketTask?.receive { [weak self] result in
            Task { @MainActor [weak self] in
                guard let self else { return }
                switch result {
                case .success(let message):
                    if case .string(let text) = message {
                        self.handleIncoming(text)
                    }
                    self.receiveLoop()
                case .failure:
                    break
                }
            }
        }
    }

    private func handleIncoming(_ text: String) {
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
