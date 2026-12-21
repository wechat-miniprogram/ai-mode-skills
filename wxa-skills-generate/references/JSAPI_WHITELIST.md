# wx JSAPI 白名单（权威清单）

> **本文件是 `SKILL.md` D 节白名单的权威详表**。SKILL.md 主文档只列高频部分，做完整对照（阶段 1 鉴权扫描 / 阶段 3 JSAPI 提取 / 阶段 5 代码生成）时按需读取本文件。
>
> 三大表：
>
> 1. **接口侧白名单** —— §1 完整列表（原子接口内可调用）
> 2. **接口侧不可用（接力页可用）** —— §2 完整列表（原子接口内禁用，改为在 handoff 接力页实现）
> 3. **不可迁移 JSAPI** —— §3 完整列表（两侧都禁用，无替代）
>
> Taro 项目同样适用本清单（与源框架无关，源码里以 `Taro.xxx` 出现的同名 API 一并比对，生成 `skills/**` 时统一改写为 `wx.xxx`）。

---

## 1. 接口侧白名单（原子接口内可用）

> 适用范围：通过 `wx.modelContext.registerAPI()` / `skill.registerAPI()` 注册的处理函数、中间件及其依赖的纯 JS 模块；不限定目录名。
>
> 支付、系统选择器/采集（`choose*` / `scanCode` / `saveImageToPhotosAlbum`）、主动打开原生页/面板（`openLocation` / `makePhoneCall` / `openDocument` / `shareAppMessage` / `openSetting` / `openPrivacyContract`）、界面反馈（`showToast` / `hideToast`）**不在接口侧**——见 §2，改为在 handoff 接力页实现。

| 分类 | 接口 |
|------|------|
| 小程序 AI | `wx.modelContext.registerAPI('name', handler)`、`wx.modelContext.createSkill(skillPath)`（创建 skill 实例，返回 `{ use, registerAPI, onAgentReply }`）、`wx.modelContext.getSessionId()`（获取会话 ID） |
| 基础 | `wx.env` |
| 登录 | `wx.login`、`wx.checkSession` |
| 网络 | `wx.request`、`wx.onNetworkWeakChange` / `onNetworkStatusChange` / `offNetworkWeakChange` / `offNetworkStatusChange` / `getNetworkType` / `getLocalIPAddress` |
| 云开发 | `wx.cloud.init`、`wx.cloud.callFunction`、`wx.cloud.database` |
| 位置 | `wx.getLocation`、`wx.getFuzzyLocation` |
| 加密 | `wx.getUserCryptoManager` |
| 系统 | `wx.getDeviceInfo`、`wx.getAppBaseInfo`、`wx.getWindowInfo` |
| 数据缓存 | `wx.getStorage` / `setStorage` / `batchGetStorage` / `batchSetStorage` / `getStorageInfo` / `removeStorage` / `clearStorage` / `setStorageSync` / `getStorageSync` |
| 手机号 | `wx.getPhoneNumber`、`wx.getRealtimePhoneNumber` |
| 上传 | `wx.uploadFile`、`UploadTask.*`（`abort` / `onHeadersReceived` / `offHeadersReceived` / `onProgressUpdate` / `offProgressUpdate`） |
| 下载 | `wx.downloadFile`、`DownloadTask.*`（`abort` / `onHeadersReceived` / `offHeadersReceived` / `onProgressUpdate` / `offProgressUpdate`） |
| 图片 | `wx.getImageInfo` |
| 人脸核身 | `wx.startFacialRecognitionVerify`、`wx.startFacialRecognitionVerifyAndUploadVideo` |
| 人脸检测 | `wx.checkIsSupportFacialRecognition`、`wx.requestFacialVerify` |

> **人脸检测的官方文档自相矛盾**：官方「API 支持列表」页把 `wx.requestFacialVerify` 列在"人脸核身"下标为支持，另有独立的"人脸检测 → 全部不支持"行。**生成前须实测确认**；若实测报 `wx.requestFacialVerify is not a function`，按 §2 处理（交互移交接力页），不要用 `if (wx.x)` 兜底掩盖。
| 订阅消息 | `wx.requestSubscribeMessage` |
| 授权 | `wx.authorize` |
| 隐私授权卡片 | `wx.requestAgentPrivacyAuthorization({ privacyAgreements, success?, fail?, complete? })` —— 弹平台隐私授权卡片，`privacyAgreements` 为 `[{ name, path }]`（数组顺序即展示顺序，`path` 为协议详情页路径，可带 query/hash），返回 `{ authorized: boolean }`。用户同意后再调 `wx.getPrivacySetting` 会得到 `needAuthorization: false` |
| 微信运动 | `wx.getWeRunData` |
| 账号信息 | `wx.getAccountInfoSync` |
| 设置 | `wx.getSetting` |
| 隐私信息授权 | `wx.getPrivacySetting` |
| 第三方平台 | `wx.getExtConfigSync` / `wx.getExtConfig` |
| WiFi | `wx.startWifi` / `stopWifi` / `setWifiList` / `getWifiList` / `getConnectedWifi` / `connectWifi`、`wx.onWifiConnected` / `onWifiConnectedWithPartialInfo` / `onGetWifiList`（含对应 `off*`） |
| 蓝牙（通用） | `wx.openBluetoothAdapter` / `closeBluetoothAdapter` / `getBluetoothAdapterState`、`wx.startBluetoothDevicesDiscovery` / `stopBluetoothDevicesDiscovery`、`wx.getBluetoothDevices` / `getConnectedBluetoothDevices`、`wx.makeBluetoothPair` / `isBluetoothDevicePaired`、`wx.onBluetoothDeviceFound` / `onBluetoothAdapterStateChange`（含对应 `off*`） |
| 蓝牙（BLE 中心） | `wx.createBLEConnection` / `closeBLEConnection`、`wx.getBLEDeviceServices` / `getBLEDeviceCharacteristics` / `getBLEDeviceRSSI`、`wx.readBLECharacteristicValue` / `writeBLECharacteristicValue` / `notifyBLECharacteristicValueChange`、`wx.getBLEMTU` / `setBLEMTU`、`wx.onBLEMTUChange` / `onBLEConnectionStateChange` / `onBLECharacteristicValueChange`（含对应 `off*`） |
| 蓝牙（BLE 外围） | `wx.createBLEPeripheralServer`、`wx.onBLEPeripheralConnectionStateChanged`（含对应 `off*`）、`BLEPeripheralServer.*`（`addService` / `removeService` / `startAdvertising` / `stopAdvertising` / `writeCharacteristicValue` / `close` 及 `on/offCharacteristicReadRequest` / `Subscribed` / `Unsubscribed` / `WriteRequest`） |
| WebSocket | `wx.connectSocket` / `closeSocket` / `sendSocketMessage`、`wx.onSocketOpen` / `onSocketMessage` / `onSocketError` / `onSocketClose`、`SocketTask.*`（`send` / `close` / `on{Open,Message,Error,Close}`） |
| mDNS | `wx.startLocalServiceDiscovery` / `stopLocalServiceDiscovery`、`wx.onLocalServiceFound` / `onLocalServiceLost` / `onLocalServiceResolveFail` / `onLocalServiceDiscoveryStop`（含对应 `off*`） |
| 传感器 | `wx.startAccelerometer` / `stopAccelerometer` + `on/offAccelerometerChange`、`wx.startCompass` / `stopCompass` + `on/offCompassChange`、`wx.startDeviceMotionListening` / `stopDeviceMotionListening` + `on/offDeviceMotionChange`、`wx.startGyroscope` / `stopGyroscope` + `on/offGyroscopeChange` |
| TCP | `wx.createTCPSocket`、`TCPSocket.*`（`connect` / `write` / `close` / `bindWifi` / `on{Connect,Message,Error,Close,BindWifi}` 及对应 `off*`） |
| UDP | `wx.createUDPSocket`、`UDPSocket.*`（`bind` / `connect` / `send` / `write` / `close` / `setTTL` / `on{Listening,Message,Error,Close}` 及对应 `off*`） |

---

## 2. 接口侧不可用（接力页可用）

> **原子组件已废弃**，本 skill 不再生成 GUI 卡片。下列 API **在原子接口内调用会失败**，但 **handoff 接力页是普通小程序页面，全部可用**。
>
> **标准处理方式**（不是阻断）：原子接口照常生成——负责拉数据、返回 `structuredContent` 与 `handoff`；把必须依赖这些 API 的**用户交互**放到接力页（`_meta.ui.pagePath` + 返回值 `handoff`，见 `SKILL.md` D.6）。典型如支付：接口侧调预下单接口拿到支付参数，通过 `handoff.query` / `handoff.payload` 传给接力页，由接力页调 `wx.requestPayment`。
>
> 不要在 `apis/*.js` 里写 `if (wx.x) wx.x()` / `try { wx.x() } catch {}` 兜底——运行时会直接失败且掩盖问题。
>
> **与官方文档不一致处的取舍**：官方「API 支持列表」页（最后更新 2026-06-29）把 `wx.chooseAddress` 标为"原子接口支持"，但「更新日志」2026-07-03 明确把它列入"不再支持在原子接口内调用"。**以更新日志为准**（时间更近且是变更声明），故归入本表。若实测发现可用，可回退到 §1。

| 分类 | 接口 | 原子接口内 | 接力页 |
|------|------|-----------|--------|
| 支付 | `wx.requestPayment`、`wx.requestVirtualPayment`、`wx.verifyPaymentPassword`、`wx.requestJointPayment`、`wx.openPublicServicePayment`、`wx.openBusinessView`（含微信支付分各 `businessType`） | ❌ | ✅ |
| 系统选择器 | `wx.chooseLocation`、`wx.chooseAddress`、`wx.chooseInvoice`、`wx.chooseInvoiceTitle` | ❌ | ✅ |
| 媒体采集 | `wx.chooseMedia`、`wx.chooseMessageFile`、`wx.saveImageToPhotosAlbum` | ❌ | ✅ |
| 扫码 | `wx.scanCode` | ❌ | ✅ |
| 界面 | `wx.previewMedia`、`wx.previewImage`、`wx.showToast`、`wx.hideToast` | ❌ | ✅ |
| 主动打开原生页/面板 | `wx.openLocation`、`wx.makePhoneCall`、`wx.openDocument`、`wx.openSetting`、`wx.openPrivacyContract` | ❌ | ✅ |
| 分享 | `wx.shareAppMessage` | ❌ | ✅（需在用户 tap 事件回调中调用） |
| 振动 | `wx.vibrateShort`、`wx.vibrateLong` | ❌ | ✅ |
| 地图 | `MapContext.*`（除 `openMapApp`） | ❌ | ✅ |

> **注意区分"接口侧不可用（§2）"与"两侧都禁用（§3）"**：§2 的能力有正规出口——移到接力页；§3 才是真的没有替代。

---

## 3. 不可迁移 JSAPI（原子接口与接力页均禁用）

| 不可用 API | 替代策略 |
|-----------|---------|
| `wx.showModal` / `showLoading` / `hideLoading` / `showActionSheet` | 结果通过 `content` / `structuredContent` 回馈，小程序 AI 无 loading/modal 概念 |
| `wx.navigateTo` / `redirectTo` / `switchTab` / `reLaunch` / `navigateBack` | 原子接口内删除；页面跳转由平台 handoff 完成，业务页内导航走接力页自身逻辑 |
| `wx.chooseImage` / `wx.chooseVideo`（老） | 接力页改用 `wx.chooseMedia`（见 §2） |
| `wx.setClipboardData` / `getClipboardData` | 跳过 |
| `wx.createSelectorQuery` / `createCanvasContext` / `createAnimation` | 原子接口内不适用（无渲染层）；接力页按普通小程序页面用法 |
| `wx.pageScrollTo` | 原子接口内不适用 |
| `wx.getUserInfo` / `getUserProfile` | 改用登录 + 后端资料接口 |

> Taro 源码里这些 JSAPI 同样可能以 `Taro.xxx` 出现，识别后按上表替代策略处理。

### Taro 特有不可迁移（仅 Taro 项目）

| 不可用 | 替代策略 |
|-------|---------|
| `useRouter()` / `getCurrentInstance().router.params` | 改用 `inputSchema` 显式声明 query 参数 |
| `useShareAppMessage()` Hook | 接力页调 `wx.shareAppMessage`（见 §2） |
| `usePullDownRefresh()` / `useReachBottom()` | 原子接口内删除（无页面生命周期） |
| `useDidShow()` / `useDidHide()` | 原子接口内删除（无页面生命周期） |
| `<Navigator url="...">` 组件跳页 | 原子接口内不适用；接力页按普通页面处理 |
| Pinia `useXxxStore()` / Vuex `mapState` | 字段从 `inputSchema` 入参或 `wx.getStorageSync` 读 |

---

## 4. 判定规则

1. 能力核心逻辑可用网络请求实现 → 生成纯网络请求版本，丢掉不可迁移的 JSAPI 调用
2. 能力依赖 **§2 接口侧不可用** API（支付、选择器、扫码、原生面板等）→ **不阻断**：原子接口照常生成（返回数据 + `handoff`），把该交互放到接力页实现
3. 能力**仅能**通过 **§3 不可迁移** JSAPI 实现且无白名单内替代 → 触发阻断规则 B
4. 老接口有白名单内新接口替代（`chooseImage` → `chooseMedia`、`previewImage` → `previewMedia`）→ 自动替换，并确认替代接口所在位置（§1 接口内可用 / §2 须移到接力页）
