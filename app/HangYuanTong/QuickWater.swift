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
    static let ua = "Android_ilife798_3.1.11"
    static let version = "3.1.11"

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

    /// 从钥匙串那本账里取「当前账号」的设备 token + uid。
    /// 老格式（顶层 token / 顶层 device）也认，和 `native.js` 的 wLoad 一样。
    static func deviceAccount() -> (token: String, uid: String)? {
        let raw = CredStore.loadText(.water)
        guard !raw.isEmpty,
              let d = raw.data(using: .utf8),
              let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
        else { return nil }

        func pick(_ dev: [String: Any]) -> (token: String, uid: String)? {
            guard let t = dev["token"] as? String, !t.isEmpty else { return nil }
            let u = (dev["uid"] as? String) ?? ""
            return (token: t, uid: u)
        }
        if let list = o["list"] as? [[String: Any]], !list.isEmpty {
            let cur = (o["cur"] as? String) ?? ""
            let e = list.first(where: { ($0["key"] as? String) == cur }) ?? list[0]
            if let dev = e["device"] as? [String: Any], let p = pick(dev) { return p }
        }
        if let dev = o["device"] as? [String: Any], let p = pick(dev) { return p }
        if let t = o["token"] as? String, !t.isEmpty {
            return (token: t, uid: (o["uid"] as? String) ?? "")
        }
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

    // MARK: - 3.1.10+ 签名（keyed BLAKE3，和 native.js 的 wOctSign 同一套）
    //
    // 3.1.9 之后启停接口必须带 `sign=`：payload 是排序后的 query 拼上
    // 时间桶(30s) + token 后 8 位 + uid 后 8 位，key 是
    // "Ys3yx=j7" + 桶后8位 + token中段8位 + 端点后8位，做 keyed BLAKE3 取前 16 字节。
    // ⚠️ 与 native.js 逐字节一致，改一边必须改另一边。

    static func pad8(_ s: String) -> String {
        var x = s
        while x.count < 8 { x = "0" + x }
        if x.count > 8 { x = String(x.suffix(8)) }
        return x
    }

    static func suffix8(_ s: String) -> String {
        let a = Array(s)
        if a.count <= 8 { return pad8(s) }
        return String(a[(a.count - 8)...])
    }

    static func mid8(_ s: String) -> String {
        let a = Array(s)
        if a.count >= 8 {
            let start = (a.count - 8) / 2
            return String(a[start..<(start + 8)])
        }
        return pad8(s)
    }

    static func endpoint8(_ ep: String) -> String {
        let lower = ep.lowercased()
        var clean = ""
        for u in lower.unicodeScalars {
            let v = u.value
            if (v >= 97 && v <= 122) || (v >= 48 && v <= 57) {
                clean.unicodeScalars.append(u)
            }
        }
        return pad8(clean)
    }

    static func rotr32(_ x: UInt32, _ n: UInt32) -> UInt32 {
        return (x >> n) | (x << (32 - n))
    }

    static func b3Words(_ bytes: [UInt8], _ off: Int, _ len: Int) -> [UInt32] {
        var out = [UInt32](repeating: 0, count: 16)
        if len <= 0 { return out }
        for i in 0..<len {
            let b = UInt32(bytes[off + i])
            out[i >> 2] |= b << ((i & 3) * 8)
        }
        return out
    }

    static func b3G(_ st: inout [UInt32], _ a: Int, _ b: Int, _ c: Int, _ d: Int,
                    _ x: UInt32, _ y: UInt32) {
        st[a] = st[a] &+ st[b] &+ x
        st[d] = rotr32(st[d] ^ st[a], 16)
        st[c] = st[c] &+ st[d]
        st[b] = rotr32(st[b] ^ st[c], 12)
        st[a] = st[a] &+ st[b] &+ y
        st[d] = rotr32(st[d] ^ st[a], 8)
        st[c] = st[c] &+ st[d]
        st[b] = rotr32(st[b] ^ st[c], 7)
    }

    static func b3Compress(_ cvIn: [UInt32], _ blockIn: [UInt32],
                           _ counterLo: UInt32, _ counterHi: UInt32,
                           _ len: UInt32, _ flags: UInt32) -> [UInt32] {
        let iv: [UInt32] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
                            0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
        var st = [UInt32](cvIn[0..<8])
        st.append(contentsOf: [iv[0], iv[1], iv[2], iv[3],
                               counterLo, counterHi, len, flags])
        var m = blockIn
        let perm = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8]
        for _ in 0..<7 {
            b3G(&st, 0, 4, 8, 12, m[0], m[1])
            b3G(&st, 1, 5, 9, 13, m[2], m[3])
            b3G(&st, 2, 6, 10, 14, m[4], m[5])
            b3G(&st, 3, 7, 11, 15, m[6], m[7])
            b3G(&st, 0, 5, 10, 15, m[8], m[9])
            b3G(&st, 1, 6, 11, 12, m[10], m[11])
            b3G(&st, 2, 7, 8, 13, m[12], m[13])
            b3G(&st, 3, 4, 9, 14, m[14], m[15])
            var nm = [UInt32](repeating: 0, count: 16)
            for i in 0..<16 { nm[i] = m[perm[i]] }
            m = nm
        }
        var out = [UInt32](repeating: 0, count: 16)
        for j in 0..<16 {
            out[j] = j < 8 ? (st[j] ^ st[j + 8]) : (st[j] ^ cvIn[j - 8])
        }
        return out
    }

    static func b3KeyedHex16(key: String, payload: String) -> String {
        let kb = Array(key.utf8)
        let input = Array(payload.utf8)
        guard kb.count == 32 else { return "" }
        var cv = Array(b3Words(kb, 0, 32)[0..<8])
        let blocks = max(1, (input.count + 63) / 64)
        for bi in 0..<blocks {
            let off = bi * 64
            let blen = min(64, input.count - off)
            let block = blen > 0 ? b3Words(input, off, blen)
                                 : [UInt32](repeating: 0, count: 16)
            var flags: UInt32 = 16 | (bi == 0 ? 1 : 0) | (bi == blocks - 1 ? 2 : 0)
            if bi == blocks - 1 { flags |= 8 }
            let out = b3Compress(cv, block, 0, 0, UInt32(blen), flags)
            if bi == blocks - 1 {
                var hex = ""
                for k in 0..<4 {
                    for b in 0..<4 {
                        let byte = (out[k] >> (8 * b)) & 0xff
                        hex += String(format: "%02x", byte)
                    }
                }
                return hex
            }
            cv = Array(out[0..<8])
        }
        return ""
    }

    static func octSign(payload: String, token: String, uid: String,
                        endpoint: String, nowMs: Double) -> String {
        // 🔴 官方 OctUtil 的时间桶是「秒」：floor(ms / 30000) * 30。
        //    原来写成 floor(ms / 30000) * 30000，得到的是 13 位毫秒时间戳，
        //    key 后 8 位和 payload 里的桶全错 ⇒ 启停必报「验签失败」。
        let bucketSec = Int64(floor(nowMs / 30000.0)) * 30
        let bstr = String(bucketSec)
        let key = "Ys3yx=j7" + pad8(bstr) + mid8(token) + endpoint8(endpoint)
        let full = payload + bstr + suffix8(token) + suffix8(uid)
        return b3KeyedHex16(key: key, payload: full)
    }

    /// 读一次账户信息：拿 uid（签名要后 8 位）并顺手用响应里的 `time` 校准服务器时间。
    static func accountInfo(token: String) async -> (uid: String, offsetMs: Double) {
        guard let r = try? await req("/acc/view-info", token: token),
              r.status == 200, codeOf(r.json) == 0,
              let data = r.json["data"] as? [String: Any] else {
            return ("", 0)
        }
        var uid = ""
        if let s = data["id"] as? String { uid = s }
        else if let n = data["id"] as? NSNumber { uid = n.stringValue }
        if uid.isEmpty {
            if let s = data["uid"] as? String { uid = s }
            else if let n = data["uid"] as? NSNumber { uid = n.stringValue }
        }
        var off = 0.0
        if let t = r.json["time"] as? NSNumber {
            var ms = t.doubleValue
            if ms > 0 && ms < 1e11 { ms *= 1000 }
            if ms > 0 {
                let d = ms - Date().timeIntervalSince1970 * 1000
                if abs(d) < 30 * 86400000 { off = d }
            }
        }
        return (uid, off)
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
        guard let acct = deviceAccount() else {
            return "还没登录饮水账号，先在慧生活里登录一次"
        }
        let token = acct.token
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
        // 签名要 uid + 服务器时间；/acc/view-info 一次把两样都补上（读不到就用本机存的/本机时间）
        let info = await accountInfo(token: token)
        let uid = info.uid.isEmpty ? acct.uid : info.uid
        if uid.count < 8 {
            return "账号信息不全，请打开慧生活重新登录一次"
        }
        let enc = id.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? id
        // 91 = 商家钱包，21 = 支付宝免密代扣（和 native.js 一样两条通道轮着试）
        let plan = [91, 21]
        let switchable: Set<Int> = [-88, -87, -82]
        var lastMsg = "启动失败"
        for (i, ptype) in plan.enumerated() {
            let nowMs = Date().timeIntervalSince1970 * 1000 + info.offsetMs
            // 与官方 DevControlHelper 一致：payload 按 key 排序 cnt,did,ptype,rcp,upgrade
            let payload = "cnt=1&did=\(id)&ptype=\(ptype)&rcp=false&upgrade=true"
            let sig = octSign(payload: payload, token: token, uid: uid,
                              endpoint: "/api/v1/dev/start", nowMs: nowMs)
            if sig.isEmpty { return "无法计算签名" }
            let path = "/dev/start?did=\(enc)&upgrade=true&ptype=\(ptype)"
                + "&rcp=false&cnt=1&sign=\(sig)"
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
        guard let acct = deviceAccount() else {
            return "还没登录饮水账号，先在慧生活里登录一次"
        }
        let token = acct.token
        var id = did ?? ""
        if id.isEmpty {
            id = UserDefaults.standard.string(forKey: lastDidKey) ?? ""
        }
        if id.isEmpty {
            return "不知道哪台在接水，先打开慧生活看看"
        }
        let info = await accountInfo(token: token)
        let uid = info.uid.isEmpty ? acct.uid : info.uid
        if uid.count < 8 {
            return "账号信息不全，请打开慧生活重新登录一次"
        }
        let enc = id.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? id
        let nowMs = Date().timeIntervalSince1970 * 1000 + info.offsetMs
        let payload = "did=\(id)&rcp=false"
        let sig = octSign(payload: payload, token: token, uid: uid,
                          endpoint: "/api/v1/dev/end", nowMs: nowMs)
        if sig.isEmpty { return "无法计算签名" }
        do {
            let r = try await req("/dev/end?did=\(enc)&rcp=false&sign=\(sig)", token: token)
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
