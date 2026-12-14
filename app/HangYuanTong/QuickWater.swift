import AppIntents
import Foundation

/// 快捷指令的「不打开 App」通道（iOS 16+）。
///
/// ## 为什么单独写一份请求，不复用网页
///
/// 快捷指令要在**后台**跑：不弹界面、不等 WKWebView 加载三兆脚本。
/// 接水这一个调用很简单 —— 读钥匙串里的账号册拿设备 token，直接
/// `GET /dev/start`。字段、请求头、错误码文案照 `native.js` 抄齐；
/// 协议改动时**两边都要改**（`native.js` 的 `WATER.start` 与这里）。
///
/// ## 为什么只有这两步（开始 / 停止）
///
/// 这俩是唯一有副作用、也最常被「一键触发」的动作。余额、设备、任务
/// 那些要看结果，还是让用户打开 App 看界面。
@available(iOS 16.0, *)
enum WaterQuick {

    static let base = "https://i.ilife798.com/api/v1"
    static let ua = "Android_ilife798_3.1.9"
    static let version = "3.1.9"

    /// 「上次用的那台」——网页与快捷指令共用这一格（UserDefaults）。
    static let lastDidKey = "hl.lastDid"

    /// 业务 code 的表，和 `native.js` 的 `WATER.start` 一字不差。
    static let errMap: [String: String] = [
        "-99": "登录已过期，请重新登录",
        "-21": "账号无设备控制权限，先在官方 App 登录设备端",
        "-88": "未签约代扣协议，请到慧生活798 签约",
        "-87": "代扣签约已过期，请到慧生活798 重新签约",
        "-52": "账户欠费了，先充值",
        "-20": "还没绑定一卡通，要先去慧生活798 里绑",
        "-19": "设备正在准备，等几秒再试一次",
        "-82": "需要先支付",
    ]

    /// 从钥匙串那本账里取「当前账号」的设备 token。
    /// 老格式（顶层 token / 顶层 device）也认，和 `native.js` 的 wLoad 一样。
    static func deviceToken() -> String? {
        let raw = CredStore.loadText(.water)
        guard !raw.isEmpty,
              let d = raw.data(using: .utf8),
              let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
        else { return nil }

        if let list = o["list"] as? [[String: Any]], !list.isEmpty {
            let cur = (o["cur"] as? String) ?? ""
            let e = list.first(where: { ($0["key"] as? String) == cur }) ?? list[0]
            if let dev = e["device"] as? [String: Any],
               let t = dev["token"] as? String, !t.isEmpty {
                return t
            }
        }
        if let dev = o["device"] as? [String: Any],
           let t = dev["token"] as? String, !t.isEmpty {
            return t
        }
        if let t = o["token"] as? String, !t.isEmpty { return t }
        return nil
    }

    /// 一次 GET。返回 (状态码, JSON 字典)。
    static func req(_ path: String, token: String) async throws -> (status: Int, json: [String: Any]) {
        guard let url = URL(string: base + path) else {
            throw QuickErr("地址不对")
        }
        var r = URLRequest(url: url)
        r.httpMethod = "GET"
        r.timeoutInterval = 15
        r.setValue(ua, forHTTPHeaderField: "User-Agent")
        r.setValue("application/json, text/plain, */*", forHTTPHeaderField: "Accept")
        r.setValue("zh-Hans-CN;q=1", forHTTPHeaderField: "Accept-Language")
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue("1,1", forHTTPHeaderField: "ApplicationType")
        r.setValue(version, forHTTPHeaderField: "VersionCode")
        r.setValue(token, forHTTPHeaderField: "Authorization")
        let (data, resp) = try await URLSession.shared.data(for: r)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        return (status, obj)
    }

    static func codeOf(_ js: [String: Any]) -> Int {
        if let n = js["code"] as? NSNumber { return n.intValue }
        if let s = js["code"] as? String { return Int(s) ?? -9999 }
        return -9999
    }

    /// 列设备，返回 (编号, 名字)。读不到返回空数组 —— 不猜。
    static func devices(token: String) async -> [(id: String, name: String)] {
        guard let r = try? await req("/ui/app/master", token: token),
              r.status == 200,
              let data = r.json["data"] as? [String: Any],
              let favos = data["favos"] as? [[String: Any]]
        else { return [] }
        var out: [(id: String, name: String)] = []
        for it in favos {
            let id: String
            if let s = it["id"] as? String { id = s.trimmingCharacters(in: .whitespacesAndNewlines) }
            else if let n = it["id"] as? NSNumber { id = n.stringValue }
            else { id = "" }
            if id.isEmpty { continue }
            let name = (it["name"] as? String) ?? ""
            out.append((id: id, name: name))
        }
        return out
    }

    /// 开始接水：指定设备 → 否则上次用的那台 → 否则设备列表第一台。
    static func start(did: String?) async -> String {
        guard let token = deviceToken() else {
            return "还没登录饮水账号，先在慧生活里登录一次"
        }
        var id = did ?? ""
        var name = ""
        if id.isEmpty {
            id = UserDefaults.standard.string(forKey: lastDidKey) ?? ""
        }
        if id.isEmpty {
            guard let first = await devices(token: token).first else {
                return "没读到饮水机，先打开慧生活看看"
            }
            id = first.id
            name = first.name
        }
        let enc = id.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? id
        // 91 = 商家钱包，21 = 支付宝免密代扣（和 native.js 一样两条通道轮着试）
        let plan = [91, 21]
        let switchable: Set<Int> = [-88, -87, -82]
        var lastMsg = "启动失败"
        for (i, ptype) in plan.enumerated() {
            let path = "/dev/start?did=\(enc)&upgrade=true&ptype=\(ptype)&rcp=false&cnt=1&args="
            do {
                let r = try await req(path, token: token)
                if r.status == 202 { return "请求太频繁，等几分钟再试" }
                if r.status != 200 { return "饮水服务没响应" }
                let code = codeOf(r.json)
                if code == 0 {
                    let now = Date().timeIntervalSince1970 * 1000
                    UserDefaults.standard.set(id, forKey: lastDidKey)
                    // 让网页下次打开时知道「有一台在接水」（显示「停止」而不是「接水」）
                    UserDefaults.standard.set(id, forKey: "hl.liveDid")
                    UserDefaults.standard.set(name, forKey: "hl.liveName")
                    UserDefaults.standard.set(now, forKey: "hl.liveAt")
                    return "已经启动了，接完记得停止"
                }
                let msg = (r.json["msg"] as? String) ?? ""
                if code == -99 { return "登录已过期，请重新登录" }
                if let hit = errMap[String(code)] {
                    if i == 0 && switchable.contains(code) { lastMsg = hit; continue }
                    return hit
                }
                // 没见过的 code 换条通道再试一次（和 native.js 的 again=true 一致）
                lastMsg = msg.isEmpty ? "启动失败（code=\(code)）" : msg
                if i == plan.count - 1 { return lastMsg }
            } catch {
                // 网络异常**不换通道**：那一发可能已经生效了（会扣钱）
                return "连不上饮水服务：\(error.localizedDescription)"
            }
        }
        return lastMsg
    }

    static func stop(did: String?) async -> String {
        guard let token = deviceToken() else {
            return "还没登录饮水账号，先在慧生活里登录一次"
        }
        var id = did ?? ""
        if id.isEmpty {
            id = UserDefaults.standard.string(forKey: lastDidKey) ?? ""
        }
        if id.isEmpty {
            return "不知道哪台在接水，先打开慧生活看看"
        }
        let enc = id.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? id
        do {
            let r = try await req("/dev/end?did=\(enc)&rcp=false", token: token)
            if r.status == 202 { return "请求太频繁，等几分钟再试" }
            if r.status != 200 { return "饮水服务没响应" }
            let code = codeOf(r.json)
            if code == 0 { return "停止请求已发出，等设备结束和账单结算" }
            if code == -99 { return "登录已过期，请重新登录" }
            let msg = (r.json["msg"] as? String) ?? ""
            return msg.isEmpty ? "停止失败（code=\(code)）" : msg
        } catch {
            return "连不上饮水服务：\(error.localizedDescription)"
        }
    }
}

struct QuickErr: LocalizedError {
    let text: String
    init(_ t: String) { text = t }
    var errorDescription: String? { text }
}

// MARK: - 快捷指令里的两个动作

@available(iOS 16.0, *)
struct StartWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "开始接水"
    static var description = IntentDescription("不打开 App，直接接上次用的那台饮水机。")
    /// 默认就是 false；写明是为了防止以后有人误改。
    static var openAppWhenRun: Bool = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let msg = await WaterQuick.start(did: nil)
        return .result(dialog: IntentDialog(stringLiteral: msg))
    }
}

@available(iOS 16.0, *)
struct StopWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "停止接水"
    static var description = IntentDescription("不打开 App，停止上次接水的那台饮水机。")
    static var openAppWhenRun: Bool = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let msg = await WaterQuick.stop(did: nil)
        return .result(dialog: IntentDialog(stringLiteral: msg))
    }
}

/// 让这两个动作直接出现在「快捷指令」App 的「慧生活」分组里，
/// 不用手动去搜 App Intent。
@available(iOS 16.0, *)
struct HuilifeShortcuts: AppShortcutsProvider {
    static var shortcutTileColor: ShortcutTileColor = .blue

    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: StartWaterIntent(),
            phrases: [
                "用\(.applicationName)接水",
                "用\(.applicationName)开始接水",
            ],
            shortTitle: "开始接水",
            systemImageName: "drop.fill"
        )
        AppShortcut(
            intent: StopWaterIntent(),
            phrases: [
                "用\(.applicationName)停止接水",
                "用\(.applicationName)停水",
            ],
            shortTitle: "停止接水",
            systemImageName: "stop.fill"
        )
    }
}
