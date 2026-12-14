# 慧生活 1.2.7 · 可编译工程（带快捷指令）

基于仓库 `ios/` 的 Swift 壳（0.61.0），网页层用慧生活 1.2.7（0.61.1 + 之前所有补丁），
加上了 **快捷指令**：可以做到**不打开 App 直接接水 / 停止接水**。

## 一、快捷指令怎么用

安装后打开「快捷指令」App，搜「慧生活」或「接水」，会出现两个动作：

| 动作 | 行为 |
|---|---|
| **开始接水** | 后台请求 `/dev/start`，**不打开 App**。默认接上次用的那台；没有记录时用设备列表第一台 |
| **停止接水** | 后台请求 `/dev/end`，停上次接水的那台 |

触发方式：快捷指令里搜到直接加；也可以绑到「轻点背面」、主屏幕小组件、Siri（说「用慧生活接水」）或自动化。

前提：

- 系统 iOS 16 及以上（App Intents）。
- 先在 App 里登录过饮水账号（登录态在钥匙串里，后台直接读）。
- 建议先手动接一次水，让它记住设备；用快捷指令接成功后也会记。
- 快捷指令后台接水后，再打开 App 会看到那台设备显示「**停止**」（网页启动时从原生同步会话）。
- iOS 15 及以下没有 App Intents；保留了 URL Scheme 作为备用（会打开 App 再执行）：
  - `huilife://water/start`
  - `huilife://water/start?did=设备编号`
  - `huilife://water/stop`

## 二、改动的文件

| 文件 | 改动 |
|---|---|
| `HangYuanTong/QuickWater.swift` | **新增**。`WaterQuick`（读钥匙串账号册 → 直接发接水/停止请求，含 91→21 通道回退与错误文案）+ 两个 App Intent + `AppShortcutsProvider`（快捷指令里的短语、标题、图标） |
| `HangYuanTong/SceneDelegate.swift` | 接住系统送来的 `huilife://` 链接（冷启动 `connectionOptions` + 前台 `openURLContexts`），转给 `WebViewController` |
| `HangYuanTong/WebViewController.swift` | 新增 `handleDeepLink()`：页面 `didFinish` 后调 `window.hlDeepLink(动作, 设备号)`，脚本未就位时每 0.4 秒重试（最多 25 次） |
| `HangYuanTong/Bridge.swift` | 新增 `saveLastDid / loadLastDid / saveLive / clearLive / loadLive`（UserDefaults，网页与快捷指令共用「上次设备 / 正在接水」） |
| `HangYuanTong/Shim.swift` | 上面 5 个方法的 JS 桥接 |
| `HangYuanTong/Info.plist` | 加 `CFBundleURLTypes`（scheme `huilife`）；显示名改「慧生活」 |
| `app/project.yml` | Bundle ID `com.hobson.huilife`、版本 1.2.7 (build 12) |
| `HangYuanTong/Assets.xcassets/AppIcon.appiconset`、根目录 `AppIcon60x60@*.png` | 换成慧生活图标 |
| `HangYuanTong/web/` | 慧生活 1.2.7 网页层（`huilife.js` 新增 `hlDeepLink`、上次设备、接水会话与原生同步） |

`changes.patch` 是**不含网页与图标**的文本补丁（对照仓库原 `ios/app`），方便核对改动。

## 三、怎么编译（二选一）

### A. 有 Mac（推荐）

```bash
brew install xcodegen          # 没装过才需要
cd huilife-ios/app
xcodegen generate
open HangYuanTong.xcodeproj
```

1. Xcode 里选 `HangYuanTong` target → Signing & Capabilities → Team 选自己的 Apple ID（免费账号即可）。
2. Bundle Identifier 如果不想用 `com.hobson.huilife`（或与你已装的 1.2.6 不同），改成唯一的值，例如 `com.你的名字.huilife`。
3. 手机连电脑 → 选设备 → Run。首次安装要在手机「设置 → 通用 → VPN 与设备管理」里信任开发者。
4. 免费账号 7 天后失效：重跑一次，或改用 SideStore 续签（见下）。

要出**未签名 ipa** 给 SideStore / Sideloadly 用：

```bash
cd huilife-ios/app
xcodegen generate
xcodebuild -project HangYuanTong.xcodeproj -scheme HangYuanTong \
  -configuration Release -sdk iphoneos -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
APP=$(find build/Build/Products/Release-iphoneos -maxdepth 1 -name "*.app" | head -1)
rm -rf Payload Huilife-1.2.7.ipa && mkdir Payload && cp -R "$APP" Payload/
zip -qry Huilife-1.2.7.ipa Payload && rm -rf Payload
```

### B. 没有 Mac：Codemagic 云构建

1. 把整个 `huilife-ios/` 文件夹推到任一 Git 仓库（极狐 / GitHub 私有都可以）。
2. 用 Codemagic 注册（免费个人 500 分钟/月）→ Add application → 选这个仓库。
3. 根目录已带 `codemagic.yaml`，直接 Start new build。
4. 构建完成后在 Artifacts 下载 `Huilife-1.2.7.ipa`（未签名）。
5. 用 SideStore / Sideloadly / AltStore 以自己的 Apple ID 签名安装。

## 四、副本（慧生活 2 / 3）怎么改

复制一份工程，改两处：

- `app/project.yml`：`PRODUCT_BUNDLE_IDENTIFIER: com.hobson.huilife2`
- `app/HangYuanTong/Info.plist`：`CFBundleDisplayName` 改成「慧生活 2」；
  `CFBundleURLTypes` 里的 scheme 改成 `huilife2`（同一台手机两个 App 共用一个 scheme，系统会随机给其中一个）
- 图标如果要角标：把 `icon-b2.png` 按 `AppIcon.appiconset/Contents.json` 的尺寸缩一遍替换（可选）

## 五、没在这边验证的部分

- 这边是 Linux 沙箱，**没有 Xcode**：Swift 编译、真机安装、快捷指令实际触发都没跑过。
  Swift 代码按仓库现有接口（`CredStore`、`UserDefaults`、`URLSession`）编写并逐行核对过。
  编出来后建议先跑一次「开始接水」，看是否返回「已经启动了，接完记得停止」。
- AppIntent 走原生直连接口（不经过网页），协议字段与 `native.js` 的 `WATER.start / end` 一致；
  平台若改接口，`QuickWater.swift` 与 `native.js` 要一起改。
- 后台执行受系统调度：锁屏时也能跑（钥匙串是 AfterFirstUnlock），但系统给的后台时间有限；
  单个请求通常 1–2 秒，够用。系统如果低电量模式或后台刷新被关，可能延迟或失败。
