# 慧生活 iOS（独立版）

从开源项目「航院通」里拆出来的**慧生活798 饮水 + 积分**独立 iOS 包。
WebView 壳 + 原生 Swift 扩展，提供多账号管理、一键做积分任务、昨日消费 / 积分统计，
以及 **Siri / 快捷指令免打开 App 接水**（App Intents）。

- 版本：**1.3.0.3**（build 18）
- Bundle ID：`com.hobson.huilife`
- 最低系统：iOS 15.0（App Intents / Siri 快捷指令需要 iOS 16+）
- 形态：未签名 IPA，自行用 SideStore / Sideloadly / AltStore 签名安装

> 非官方项目：与慧生活798（长沙云多啦）官方、郑州航空工业管理学院均无关。
> 接水会真实出水扣费，积分任务会操作你的账号（存在平台风控风险），仅供学习交流，风险自负。

---

## 功能

**饮水**

- 饮水余额、充值入口、接水 / 停止（与原版一致，会真实扣费）
- 今日消费 / 今日接水 / 今日用水 三列统计（用水量无真数时按 ¥0.32/升估算，带 `≈`）
- 消费记录：今日笔数 + 每笔明细（含充值与历史账单）
- 我的饮水机：添加、扫码、隐藏

**积分**

- 积分 / 累计 / 可兑
- 今日获得 / 今日兑换 / 还能领
- 一键完成每日积分任务，做完自动兑换成余额
- 任务间隔可选 30 / 15 / 8 / 5 秒 / 自动

**多账号**

- 多个饮水 / 积分账号登录、一键切换、改名、删除
- 账号管理开关勾选参与任务，支持全选 / 全不选
- 「全部做」按账号顺序逐个执行，可随时停下
- 长按拖动调整账号顺序，顺序同时决定任务执行顺序

**快捷指令 / Siri（1.2.7 新增）**

- 快捷指令动作：**开始接水**、**停止接水**（不打开 App 直接请求）
- App 内置 Siri 短语：「用慧生活接水」「慧生活开始接水」「慧生活停水」
- URL Scheme（iOS 15 备用，会打开 App）：
  - `huilife://water/start`
  - `huilife://water/start?did=设备编号`
  - `huilife://water/stop`
- 自动记住上次接水的设备；后台接水后再打开 App 会同步显示「停止」

---

## 版本历史

- **1.3.0.3**：饮水卡「昨日消费」旁新增小三角展开面板，可查看 **今日消费 / 昨日消费 / 近 7 天 / 近 30 天**（本地自然日、含今天，自动翻页补齐，读不全标 `≥`）；
- **1.3.0.2**：饮水卡新增「昨日消费」——按手机本地日期统计昨天 00:00–24:00 花出去的钱与笔数（充值 / 兑换 / 退款不算；昨天的记录不在第一页时会自动往后翻页）；读不到写「没读到」，昨天没花钱写 `¥0.00`
- **1.3.0.1**：修复快捷指令 / Siri 接水「验签失败」——签名时间桶误用毫秒（应为秒）导致 key 与 payload 全错；现与 native.js / 官方 3.1.11 一致
- **1.3.0**（自 1.2.9 起修改，含原 1.3.0–1.3.3 全部改动）：适配官方 3.1.11 协议（全请求固定 App 通道 1,1 + keyed BLAKE3 签名），修复「版本过低」；自动跳过已改为广告平台 SSV 服务端回调的观看视频任务（refId 1705776998，该任务客户端无解）；任务间隔新增「5 秒」「自动」档；用响应 `time` 校准服务器时间；修复快捷指令 / Siri 接水仍用 3.1.9 头且缺签名的问题
- **1.2.9**：今日获得 / 今日兑换改为按账号分开记录，并新增全部账号合计（积分卡底部与批量结果面板各一行）
- **1.2.8**：修复 iOS 15 / 16.0–16.3 上 native.js 正则语法不兼容导致「校园数据没读上来」「没取到图形验证码」（NativeApi 未加载）的问题
- **1.2.7**：快捷指令 / Siri 免开 App 接水；`huilife://` URL Scheme；记住上次接水设备
- **1.2.6**：饮水卡第三列「今日充值」改为「今日用水」（有真实毫升数用真数，否则按 ¥0.32/升估算并带 `≈`）
- **1.2.5**：饮水余额、充值、消费记录合并为一张卡；新增「今日消费 / 今日接水 / 今日用水」三列；消费记录显示「今天 N 笔」并可看明细
- **1.2.4**：积分卡新增「还能领」（分值 × 剩余次数 + 签到，数据不全时显示 `≥`）
- **1.2.3**：账号支持拖动排序，排序同时决定「全部做」的执行顺序
- **1.2.2**：移除 iOS 上无效的「每天自己跑一遍」入口
- **1.2.1**：清理「后台运行」弹层里的学习通移植残留
- **1.2.0**：积分卡新增「今日获得 / 今日兑换」；账号勾选改开关并支持全选 / 全不选

---

## 来源与借鉴

本项目**不是从零写的**，大量代码与协议细节来自以下项目与资料，在此说明并致谢：

| 来源 | 借鉴了什么 |
|---|---|
| [航院通](https://cnb.cool/Hobson2233/hangyuantong)（MIT，Copyright © 2026 Hobson） | **上游项目**。`app/HangYuanTong/` 的 iOS WebView 壳（`AppDelegate`、`SceneDelegate`、`WebViewController`、`Bridge`、`Shim`、`Net`、`CredStore`、`CookieJar`、`LocalStore`、`CxCrypto` 等）与 `web/` 基础网页层（`app.js`、`native.js`、`app.css`、`index.html`）均来自这里；慧生活的界面入口与业务逻辑也是从它里面拆出来的。原项目以 MIT 许可开源，本仓库保留其版权声明（见 [LICENSE](LICENSE)）。 |
| 航院通 `web/native.js` 的 `WATER` 实现 | 慧生活798 饮水接口的路径、参数与错误码（`/dev/start`、`/dev/end`、`/ui/app/master`、`ptype` 通道回退等）。本项目 `QuickWater.swift` 的原生直连请求与它保持字段一致。这些接口行为来自上游项目对慧生活798 公开客户端的整理，本项目不含任何服务端。 |
| [Apple App Intents 文档](https://developer.apple.com/documentation/appintents) | `QuickWater.swift` 中 `StartWaterIntent` / `StopWaterIntent`、`AppShortcutsProvider`、`AppShortcut`、`openAppWhenRun = false` 等写法参照官方文档与示例。 |
| Apple `UIScene` / URL Scheme 文档 | `SceneDelegate` 处理冷启动 `connectionOptions` 与前台 `openURLContexts` 的 `huilife://` 深链。 |
| 慧生活798 官方 App（长沙云多啦） | 只作为界面与接口行为的对照参考；图标、名称等权利归其所有，本项目与官方无关。 |
| [jsQR](https://github.com/cozmo/jsQR)（Apache-2.0）、[qrcode.js](https://github.com/davidshimjs/qrcodejs)（MIT） | `web/jsqr.js`（扫码，许可证见 `web/jsqr-LICENSE.txt`）、`web/qrcode.js`，随上游项目一同引入。 |
| [XcodeGen](https://github.com/yonaskolb/XcodeGen)、[Codemagic](https://codemagic.io)、GitHub Actions | `project.yml` 生成 Xcode 工程；`codemagic.yaml` 与 `.github/workflows/ios-build.yml` 提供云构建未签名 IPA 的配置。 |

**本项目在 1.2.0 – 1.2.7 之间新增 / 修改的内容**（相对上游航院通）：

- 只保留慧生活相关功能入口，隐藏其余校园模块（代码保留）
- 账号管理：开关勾选、全选 / 全不选、拖动排序、任务间隔、批量执行与中途停止
- 今日积分卡（今日获得 / 今日兑换 / 还能领）
- 饮水卡合并（余额 + 充值 + 今日消费 / 今日接水 / 今日用水 + 消费记录明细）
- 清理上游移植残留的学习通 / 后台运行无效入口
- App Intents 快捷指令、Siri 短语、`huilife://` URL Scheme、上次设备记忆

---

## 目录结构

```
.
├── app/
│   ├── project.yml                  # XcodeGen 工程定义
│   └── HangYuanTong/
│       ├── AppDelegate.swift / SceneDelegate.swift
│       ├── WebViewController.swift / WebPageViewController.swift
│       ├── QuickWater.swift         # 新增：App Intents + 原生直连接水 / 停止
│       ├── Bridge.swift / Shim.swift
│       ├── CredStore.swift / CookieJar.swift / LocalStore.swift / Net.swift / CxCrypto.swift
│       ├── Info.plist               # 含 CFBundleURLTypes（huilife）
│       ├── Assets.xcassets / AppIcon*.png
│       └── web/                     # 网页层（app.js、native.js、huilife.js、huilife.css…）
├── .github/workflows/ios-build.yml  # GitHub Actions 云构建（macOS runner）
├── codemagic.yaml                   # Codemagic 云构建配置
├── changes.patch                    # 相对上游 iOS 工程的文本改动补丁（不含网页与图标）
├── README.md
└── LICENSE
```

---

## 编译

### A. GitHub Actions（推荐，自动）

推送到 `main`（或手动触发 workflow）后，`.github/workflows/ios-build.yml` 会在
`macos-15` runner 上用 XcodeGen + xcodebuild 编译出未签名 IPA，
在 Actions 页面的 Artifacts 里下载 `Huilife-1.2.9-unsigned`。

### B. 本地 Mac

```bash
brew install xcodegen
cd app
xcodegen generate
open HangYuanTong.xcodeproj
```

Xcode 里选 `HangYuanTong` target → Signing & Capabilities → Team 选自己的 Apple ID，
连上手机 Run。首次安装需在「设置 → 通用 → VPN 与设备管理」信任开发者。

出未签名 IPA：

```bash
cd app
xcodegen generate
xcodebuild -project HangYuanTong.xcodeproj -scheme HangYuanTong \
  -configuration Release -sdk iphoneos -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
APP=$(find build/Build/Products/Release-iphoneos -maxdepth 1 -name "*.app" | head -1)
rm -rf Payload Huilife-1.2.9.ipa && mkdir Payload && cp -R "$APP" Payload/
zip -qry Huilife-1.2.9.ipa Payload && rm -rf Payload
```

### C. Codemagic

把仓库连到 Codemagic，选 `huilife-unsigned` workflow，根目录已带 `codemagic.yaml`。

---

## 快捷指令怎么用

1. 先在 App 里登录饮水账号，并手动接一次水（让它记住设备）。
2. 打开「快捷指令」App，搜「慧生活」或「接水」，添加 **开始接水** / **停止接水**。
3. 也可直接对 Siri 说「用慧生活接水」「慧生活停水」（iOS 16+）。
4. 自建快捷指令也可以绑语音：在 iOS 16.5 里，如果「添加到 Siri」入口被隐藏，可直接把快捷指令改成不易冲突的名字（如「帮我接水」），然后说「嘿 Siri，帮我接水」。

> 后台执行受系统调度：锁屏时也能跑（钥匙串 AfterFirstUnlock），低电量模式或后台被禁用时可能延迟。

---

## 安装提醒

IPA 未签名，需用 SideStore / Sideloadly / AltStore 等以自己的 Apple ID 重签：
免费证书 7 天有效，到期重签不会丢数据；卸载重装会清掉本机登录态。

---

## 许可证

[MIT](LICENSE)。上游航院通的版权声明（Copyright © 2026 Hobson）与本仓库修改部分一并保留。
