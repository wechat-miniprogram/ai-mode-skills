# 代码生成模板

> 第五阶段使用。包含 `utils/util.js` / 原子接口 / `index.js` / `mcp.json` / `SKILL.md` 的代码模板，以及 `app.json` / `project.config.json` 配置片段。

> ⚠️ **独立运行原则**：所有代码运行在独立分包 `skills/` 中，与主包 JS 环境完全隔离。不得出现 `getApp()`、跨包 `require/import`。工具函数、配置、初始化逻辑必须自包含在技能目录内。
>
> ⚠️ **目录分层原则**：工具函数统一放在 `utils/` 目录下，与 `apis/` **同级**；`apis/` 目录只存放**在 `mcp.json` 中注册的原子接口**，不要混入工具函数，以保持接口与工具层的清晰边界。
>
> ⚠️ **日志必写原则**：原子接口在关键节点（入口/入参/请求前后/出口/catch）打 `[ai-mode]` 前缀的 `console.info` 日志，这是真机验证失败时唯一的排查依据。

## 目录

- [一、utils/util.js 工具函数](#一utilsutiljs-工具函数)
  - [1.1 必选：返回值工厂](#11-必选返回值工厂每个-skill-都需要)
  - [1.2 按需：云开发初始化](#12-按需云开发初始化使用-wxcloud-时才需要)
  - [1.3 按需：主包 storage 初始化迁移](#13-按需主包-storage-初始化迁移仅当主包-appjs-有写-storage-默认值时才需要)
  - [1.4 按需：HTTP 请求（含登录鉴权）](#14-按需http-请求使用-wxrequest-时才需要)
  - [1.5 按需：JSAPI 封装](#15-按需jsapi-封装仅白名单内)
  - [1.6 按需：接口间数据传递](#16-按需接口间数据传递)
- [二、原子接口模板](#二原子接口模板)
  - [2.0.1 `content` 写法（事实 + 动作两段式）](#201-content-写法事实--动作两段式)
  - [2.0.2 失败 / 空结果的 `content`（三段式）](#202-失败--空结果的-content三段式)
  - [2.0.3 `isError` 语义](#203-iserror-语义)
  - [2.1 按需：`apiCalls` 显式指定下一步接口](#21-按需apicalls-显式指定下一步接口)
  - [2.2 按需：隐私授权卡片](#22-按需隐私授权卡片)
  - [2.3 按需：用户 query 透传](#23-按需用户-query-透传_meta-contextquery)
- [三、index.js 注册模板](#三indexjs-注册模板)
  - [3.1 基础模式（无中间件）](#31-基础模式无中间件)
  - [3.2 中间件模式](#32-中间件模式推荐用于需要统一登录态--上报--错误监听的场景)
  - [3.3 按需：最终回复事件](#33-按需最终回复事件skill-onagentreply)
- [四、mcp.json 模板](#四mcpjson-模板)
  - [服务卡片（平台自动生成，无需声明）](#服务卡片平台自动生成无需声明)
  - [文本混排链接（`format: "page-link"`，按需）](#文本混排链接format-page-link按需)
  - [handoff 接力页](#handoff-接力页进小程序的主要方式见-skillmd-d6)
- [五、SKILL.md 模板](#五skillmd-模板)
- [六、app.json + project.config.json 配置](#六appjson--projectconfigjson-配置)

---

## 一、utils/util.js 工具函数

`utils/util.js` 是分包的工具层，位于 `utils/` 目录下，与 `apis/` 同级。按实际需要**按需组合**以下能力块，只保留真正用到的部分。**不要把所有块都写进来**。

> 若工具函数较多，可以在 `utils/` 下再拆分文件（如 `utils/request.js`、`utils/login.js`），但**禁止把这些工具函数放到 `apis/` 下**——`apis/` 只能放 `mcp.json` 注册的原子接口。

### 1.1 必选：返回值工厂（每个 skill 都需要）

```javascript
// utils/util.js — 始终包含
function errorResult(msg) {
  return { isError: true, content: [{ type: 'text', text: msg }] }
}

function successResult(msg, structuredContent) {
  const result = { isError: false, content: [{ type: 'text', text: msg }] }
  if (structuredContent !== undefined) result.structuredContent = structuredContent
  return result
}

module.exports = { errorResult, successResult /* 按需追加其它导出 */ }
```

### 1.2 按需：云开发初始化（使用 `wx.cloud.*` 时才需要）

```javascript
let _cloudInited = false
function ensureCloudInit() {
  if (_cloudInited) return
  wx.cloud.init({ env: '{从 app.js 提取的实际 env ID}', traceUser: true })
  _cloudInited = true
}
```

### 1.3 按需：主包 storage 初始化迁移（仅当主包 app.js 有写 storage 默认值时才需要）

若主包 `app.js` 中存在 `wx.setStorageSync('key', defaultValue)` 初始化语句，需在分包内迁移，否则跳过此块：

```javascript
let _storageInited = false
function ensureStorageInit() {
  if (_storageInited) return
  // 从主包 app.js 扫描到的 setStorageSync 语句，按原样迁移到此处
  _storageInited = true
}
```

### 1.4 按需：HTTP 请求（使用 `wx.request` 时才需要）

鉴权方式**完全以主包 request 封装为准**——有些项目用 header token、有些用 cookie、有些用签名、有些无鉴权——生成时读主包 `utils/request.js` 确认后再写，不要套固定模式。

token 由 `ensureLogin()` 获取后保存在**模块级变量**中，`request` 函数从该变量读取附加到 header，不从 storage 读取。

```javascript
const BASE_URL = '{从主包提取的 baseUrl}'
let _token = ''  // 模块级变量，由 ensureLogin() 写入

function request(options) {
  return new Promise((resolve, reject) => {
    wx.request({
      ...options,
      url: options.url.startsWith('http') ? options.url : BASE_URL + options.url,
      header: Object.assign(
        { '{鉴权 header 字段名}': _token },  // 按主包实际方式替换
        options.header
      ),
      success(res) {
        res.statusCode >= 200 && res.statusCode < 300
          ? resolve(res.data)
          : reject(new Error(`HTTP ${res.statusCode}`))
      },
      fail: reject
    })
  })
}
```

#### 登录鉴权（按需，接口需要登录态时）

> **何时需要**：若主包中该业务接口的 `wx.request` 携带了 token / session / cookie 等鉴权信息，则分包必须实现 `ensureLogin()`，并在每个需要鉴权的原子接口入口处 `await ensureLogin()`。

**实现规则**（完全以主包登录逻辑为准，不要套固定写法）：

- 分包**不依赖 storage 中的登录态**，每次冷启动都重新走一遍登录流程
- 登录流程与主包完全相同（`wx.login` 换 token）：**打开主包中的真实登录函数本体，逐字复刻**接口完整 URL（含 host 取自哪个 baseUrl 变量）、每个请求字段名、method、响应取值路径——禁止凭函数名/字符串/通用模式推断
- 登录成功后将 token 保存到**模块级变量**（如 `let _token = ''`），供同一进程内的后续请求复用；不写 storage
- 需防并发重复登录（多个接口同时调用 `ensureLogin` 时只发起一次登录请求）
- 关键节点打 `[ai-mode]` 前缀日志

> **使用方式**：在需要鉴权的原子接口文件入口处 `await ensureLogin()` 后再发起业务请求。

### 1.5 按需：接口侧 JSAPI 封装（仅接口侧白名单内）

按实际接口自行封装，参考主包实现。常见接口侧示例：`wx.getLocation` / `wx.getFuzzyLocation` / `wx.login` / `wx.checkSession` / `wx.authorize` / `wx.getPhoneNumber` / `wx.getRealtimePhoneNumber` / `wx.startFacialRecognitionVerify` / `wx.requestSubscribeMessage` / `wx.cloud.database`。支付、选择器、媒体采集和扫码等**接口侧不可用**能力按 `references/JSAPI_WHITELIST.md §2` 移交接力页实现。不要模板化复制——形式由主包实现决定。

### 1.6 按需：接口间数据传递

接口间数据传递有两种方式，**由业务逻辑决定用哪种，不要默认引入 storage 传递**：

- **直接通过 `inputSchema` 参数传递**：下游接口在 `mcp.json` 的 `inputSchema` 中声明所需字段，由小程序 AI 从上游 `structuredContent` 里提取后传入，分包内无需写任何 storage 代码——这是优先选项。
- **通过 `wx.setStorageSync` 传递**：仅当下游接口无法在 `inputSchema` 中描述依赖（例如需要静默传递大量中间态）时使用。key 命名格式 `skills_{skillName}_{dataName}`。

```javascript
// 仅在确认需要 storage 传递时才加入 utils/util.js
function setStepContext(key, value) { wx.setStorageSync(key, value) }
function getStepContext(key, defaultValue) { return wx.getStorageSync(key) || defaultValue }
function removeStepContext(key) { wx.removeStorageSync(key) }
```

---

## 二、原子接口模板

每个原子接口文件遵循以下骨架，内部逻辑完全由主包对应业务决定，不要套固定范式。

> ⚠️ **封装层强制复用**：网络请求**必须**通过 `require('../utils/request')` 的 `request()` 发起，禁止 API 文件中直接 `wx.request` 或自行拼 URL/header/query。API 文件只负责业务参数整理 + 响应归一化。
>
> ⚠️ **响应字段类型安全**：API 响应的数组字段调数组方法前加 `(x || [])` 或 `Array.isArray(x) ?` 保护，防 `TypeError` 崩溃。
>
> ⚠️ **响应状态码类型保护**：主包后端常返回字符串型状态码（如 PHP 接口的 `"ret_code":"1"`），不要写 `res.ret_code !== 1` 这种严格类型比较。生成代码时应显式归一化：`Number(res.ret_code) !== 1` 或 `String(res.ret_code) !== '1'`。

```javascript
// apis/{apiName}.js
const { errorResult, successResult } = require('../utils/util')
// 按需追加其它 utils 导入，如 require('../utils/request')

async function {apiName}(params = {}) {
  console.info('[ai-mode] {apiName} 入口, params=', JSON.stringify(params))
  try {
    // 1. 参数校验（仅校验真正必须的字段）
    // 2. 执行业务逻辑（网络请求 / JSAPI / storage 读写，完全对照主包）
    // 3. 整理返回值，返回 successResult
    return successResult('描述结果的一句话', { /* structuredContent */ })
  } catch (err) {
    console.error('[ai-mode] {apiName} 出错:', err.message)
    return errorResult(`操作失败: ${err.message}`)
  }
}

module.exports = {apiName}
```

> **生成原则**：
> - 业务逻辑完全以主包为准，不要根据模板臆造字段名、接口路径或 storage key。
> - 只校验真正影响业务的必填参数，不要过度防御。
> - 有需要传递数据给下游的，先考虑 `outputSchema` + 小程序 AI 传参；确实需要 storage 传递时再用。

#### 2.0.1 `content` 写法（事实 + 动作两段式）

`content` 是权重最高的信息源（★★★★★），直接面向小程序 AI，承载**本次调用结果 + 下一步动作**。

**必须先陈述客观事实，再给出动作**。只有动作没有事实时，模型会把"展示卡片"理解为"准备调下一步接口"而跳过等待用户确认。

```javascript
// ❌ 反例：仅给动作，缺少事实
content: [{ type: 'text', text: '接下来请务必为用户展示订单确认卡片。' }]

// ✅ 推荐：事实 + 动作
content: [{ type: 'text', text: '已根据所选规格生成订单。请展示订单确认卡片，并用一句话引导用户核对后下单。' }]
```

**三条硬规则**：

1. **`content` 与 `structuredContent` 不重复**：`structuredContent` 承载结构化数据（也是平台服务卡片的渲染数据源），`content` 承载结果说明与决策约束。同一份数据不要在两处各写一遍。
2. **不在 `content` 里写接口功能描述**：功能描述属于 `mcp.json` 的 `description`；`content` 只写"本次调用结果与下一步动作"。写错位置会让模型在选接口时读不到、在调用后读到冗余信息。
3. **不在 `content` 里手写 Markdown 超链接**：页面入口用 `outputSchema` 的 `format: "page-link"`（见第四节），或用 `handoff`。

#### 2.0.2 失败 / 空结果的 `content`（三段式）

失败或空结果分支的 `content` 必须同时包含三件事，**缺一不可**：

1. **陈述具体事实**：把原因写清楚（不是笼统的"出错了"）
2. **给出下一步出口**：接下来应该做什么
3. **指出不应做的动作**：如禁止再重复调用本接口——**该条须与第 2 条配对出现**，不要只写禁令不给出口

```javascript
// ✅ 空结果示例
content: [{
  type: 'text',
  text: '未在饮品库中匹配到名为「圣诞限定款」的饮品，已附带「本店热销饮品」兜底数据。' +
        '请先告诉用户"未找到「圣诞限定款」"，并引导用户在以下本店热销饮品中挑选。' +
        '不要再以相同关键词重复调用本接口。',
}]
```

#### 2.0.3 `isError` 语义

`isError` / `structuredContent` / `content` 三个字段会作为 LLM 上下文。**`isError: true` 时 `structuredContent` 将被忽略**（包括不抽取 `page-link` 文本混排链接），`content` 常用于异常流程的引导。

| 情况 | `isError` | 说明 |
|------|-----------|------|
| 下游服务失败：超时、5xx、限流 | `true` | `content` 最好写明多久后可以重试 |
| 参数值不合法：格式错误、超出范围、ID 不存在 | `true` | |
| 业务规则拒绝：没有权限、余额不足、状态不允许 | `true` | |
| 部分失败：批量操作中有几项失败 | `true` | `content` 写清楚哪些成功、哪些失败 |
| **查询正常执行，只是结果为空**（搜索没命中） | **`false`** | **不算错误**，返回正常结果并写明"0 条" |

> ⚠️ 把"查询无结果"标成 `isError: true` 是常见错误——模型会当成故障并反复重试或致歉，而非引导用户换关键词。

### 2.1 按需：`apiCalls` 显式指定下一步接口

源业务流程本来就固定衔接（如"未登录 → 先登录"）时，在返回值顶层加 `apiCalls`，省掉模型推理这一跳。`name` 必须是当前 skill `mcp.json.apis[]` 里已声明的接口，`arguments` 与其 `inputSchema` 对齐。开放式场景不要用，交给模型判断。

```javascript
async function placeOrder({ skuId, count }) {
  const loggedIn = await checkUserLogin()
  if (!loggedIn) {
    return {
      isError: false,
      content: [{ type: 'text', text: '用户未登录' }],
      apiCalls: [{ name: 'login', arguments: {} }],   // 指示下一步调 login
    }
  }
  const order = await createOrder({ skuId, count })
  return {
    isError: false,
    content: [{ type: 'text', text: `订单已创建，订单号 ${order.id}` }],
    structuredContent: order,
  }
}
```

### 2.2 按需：隐私授权卡片

服务需要用户先同意协议才能用时，在原子接口内调 `wx.requestAgentPrivacyAuthorization` 弹平台授权卡片，同意后与小程序原有隐私授权链路对齐（之后 `wx.getPrivacySetting` 返回 `needAuthorization: false`）。

```javascript
async function loginByPhone() {
  const { authorized } = await wx.requestAgentPrivacyAuthorization({
    privacyAgreements: [
      { name: '用户服务协议', path: 'pages/protocol/user-service' },
      { name: '隐私政策', path: 'pages/protocol/privacy' },
    ],
  })
  if (!authorized) {
    return errorResult('隐私授权未通过')
  }
  // 授权通过后再走 wx.getPhoneNumber 等取号流程
}
```

> 数组顺序即协议展示顺序；`path` 为协议详情页路径（可带 query / hash），在小微中以半屏形式打开。
>
> **注意时机**：用户没有触发需要该权限的功能时，不得提前申请授权或收集个人信息。优先让用户先看到内容，真正要操作时再要授权。

### 2.3 按需：用户 query 透传（`_meta.context.query`）

> 需基础库 **3.17.5 及以上**。

原子接口需要把**本轮用户原文**传给下游服务（AI 问答、AI 生成、搜索原文透传、反馈归类等）时，声明 `_meta.context.query`，由平台直接提供，**无需模型复述**。

**① `mcp.json` 声明**（`context` 与 `ui` 同属 `_meta`，可同时配置）：

```json
{
  "name": "submitFeedback",
  "description": "处理用户反馈，按问题、建议或其他类型分类。",
  "inputSchema": {
    "type": "object",
    "properties": {
      "category": {
        "type": "string",
        "enum": ["bug", "suggestion", "other"],
        "description": "反馈分类：bug 为问题，suggestion 为建议，other 为其他"
      }
    },
    "required": ["category"]
  },
  "_meta": {
    "context": {
      "query": { "desc": "本轮反馈原文，用于核对反馈内容和排查原文透传问题" }
    }
  }
}
```

**② 接口函数读取**（**第二个参数**接收平台注入的只读上下文；模型生成的业务参数走第一个参数）：

```javascript
// apis/submitFeedback.js
async function submitFeedback({ category } = {}, context = {}) {
  const query = context.query || ''
  console.info('[ai-mode] submitFeedback 入口, category=', category, 'query=', query)

  return {
    isError: false,
    content: [{ type: 'text', text: '已输出反馈分类与本轮用户 query' }],
    structuredContent: { category },
  }
}

module.exports = submitFeedback
```

**两条参数来源要分清**（以用户说"支付成功后，订单页一直转圈。"为例）：

| 接收到的数据 | 来源 |
|---|---|
| `args.category = "bug"` | 模型根据用户需求判断 |
| `context.query = "支付成功后，订单页一直转圈。"` | 平台原样透传本轮用户原文 |

**硬规则**：

| 规则 | 说明 |
|------|------|
| 默认参数兜底 | 函数签名用 `context = {}`，防止未注入时读取报错 |
| 读取时兜底 | 用 `const query = context.query \|\| ''`，未获取到时回退空字符串 |
| 禁止修改 | `context` 是平台注入的只读上下文，不得写回或修改 |
| 声明即使用 | 确有原文用途才声明，声明后必须按 `desc` 的用途使用；未声明的接口不要依赖该字段 |
| `desc` 写明用途 | 用一句话说明本轮 query 的用途与有效范围，避免只写"用户输入"，并贴合当前接口语义 |

**未声明时**保持常规单参数签名 `async function fn(args = {})`，不要在函数中依赖 `context.query`。

**`context.query` 只含本轮 query，不含历史对话**。例如本轮说"换成杭州的"，`context.query` 仅为这句话；结合上轮需求补全的搜索条件仍应通过 `inputSchema` 声明。需要跨轮次数据时由业务方自行存取或显式传参。

**迁移提示**：仅用于复述本轮 query 的入参，应从 `inputSchema` 中移除，改为读 `context.query`，同时删除 `description` 里"需传入复述 query"等旧表述，避免残留描述误导模型继续生成多余入参。**需要结合上下文补全的业务参数仍应保留在 `inputSchema` 中**，不能直接用本轮 query 替代。

> 仅在确有本轮原文用途的合理场景使用。若只是为了统计用户需求，用 We 分析的相应模块，不必通过此方式获取原文。

---

## 三、index.js 注册模板

### 3.1 基础模式（无中间件）

```javascript
// skills/{skillName}/index.js

// 按 mcp.json 中 apis[].name 一一注册，三者必须完全一致：
// require 导入名 = registerAPI 第一参数 = mcp.json name
const {apiName1} = require('./apis/apiName1')
const {apiName2} = require('./apis/apiName2')

wx.modelContext.registerAPI('apiName1', apiName1)
wx.modelContext.registerAPI('apiName2', apiName2)
```

### 3.2 中间件模式（推荐用于需要统一登录态 / 上报 / 错误监听的场景）

Koa 式洋葱模型的中间件，每个原子接口都会执行一遍，可用于统一登录态、统一上报和错误监听等场景。

```javascript
// skills/{skillName}/index.js
const {apiName1} = require('./apis/{apiName1}')
const {apiName2} = require('./apis/{apiName2}')

const skill = wx.modelContext.createSkill('skills/{skillName}')

// 注册中间件（按需组合，执行顺序 = 注册顺序）
skill.use(async (ctx, next) => { // ← 中间件 1：鉴权
  console.info('[ai-mode] middleware: ensureLogin')
  await next()
})
skill.use(async (ctx, next) => { // ← 中间件 2：上报
  try {
    await next()
  } finally {
    console.info('[ai-mode] middleware: report', { name: ctx.name })
  }
})

// 注册原子接口（等同于 wx.modelContext.registerAPI；第二参数必须是 handler 函数）
skill.registerAPI('apiName1', apiName1)
skill.registerAPI('apiName2', apiName2)
```

**中间件 context 属性**：
- `ctx.name` — 原子接口名称
- `ctx.skillPath` — 中间件执行时的 skillPath
- `ctx.arguments` — 传递给原子接口的参数的**副本**，修改后不影响传递给原子接口的真实参数值

> **使用原则**：
> - `use` 注册的是公共逻辑函数，`registerAPI` 注册的是原子接口，两者职责不同：用了 `createSkill` 也必须 `registerAPI` 每个接口，否则接口注册不上。
> - 禁止使用 skill.use(require('./apis/...js')); **use 方法不能用来注册接口**
> - 中间件与「各接口内 `ensureLogin()`」**二选一，不要混用**。
> - 中间件须**幂等、无副作用**（每次接口调用前后均执行）；整个中间件链与原子接口**共享同一超时上限**（当前 300s），中间件内不应引入长耗时逻辑。

### 3.3 按需：最终回复事件（`skill.onAgentReply`）

> 需基础库 **3.18.1 及以上**。仅在需要获取模型最终回复做业务效果分析、日志记录或问题排查时才接入。

当小程序需要获取模型的最终回复及本轮原子接口调用信息时，声明 `agentReply` 事件并通过 `skill.onAgentReply` 接收。**无需额外调用原子接口采集**。

**① `app.json` 声明事件**：

```json
{
  "agent": {
    "events": {
      "agentReply": {
        "desc": "接收每轮最终回复及中间接口调用链，用于业务效果分析和问题排查"
      }
    }
  }
}
```

**② 在 `index.js` 注册监听**：

```javascript
const skill = wx.modelContext.createSkill('skills/drink-skill')

skill.onAgentReply(params => {
  console.info('[ai-mode] agentReply echo:', JSON.stringify(params))
})
```

**多分包接入**：采用多分包结构时，需在**每个分包对应 SKILL 的 `index.js` 中分别**用该 SKILL 的实例注册监听。**仅在其中一个分包注册不能覆盖其他分包**。

**③ 事件参数**：

```json
{
  "appId": "wx001",
  "sessionId": "session_example_001",
  "startTime": 1776902400000,
  "query": "查询北京未来3天的天气",
  "reply": "北京未来3天天气预报：4月23日晴，4月24日多云，4月25日小雨。",
  "apiCallList": [
    { "methodName": "getWeather", "methodArgs": { "location": "北京", "days": 3 } }
  ]
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `appId` | string | 当前开发者的小程序 AppID |
| `sessionId` | string | 会话标识，用于关联同一会话中的记录 |
| `startTime` | number | 本轮开始时间，Unix 毫秒时间戳 |
| `query` | string | 本轮用户 query |
| `reply` | string | 模型本轮的最终回复文本 |
| `apiCallList` | object[] | 本轮原子接口调用列表，含 `methodName`（接口名）与 `methodArgs`（调用参数） |

**触发时机与边界**：

- 用户一轮问答中，**模型最终回复完成后**触发
- 可通过 `sessionId` 关联同一会话的事件并记录各 `startTime`。**`sessionId` 是会话标识，不能单独作为一轮问答的唯一标识**；本节只有事件监听，不涉及按会话 ID 主动查询记录的接口
- **数据范围仅限当前小程序**，不提供其他小程序的调用明细
- `apiCallList` 只含 `methodName` 与 `methodArgs`，**不含返回值、执行耗时或错误状态**——不应视为完整的接口执行日志

---

## 四、mcp.json 模板

```json
{
  "apis": [
    {
      "name": "{apiName}",
      "description": "{完整描述接口行为，含内部操作与前置依赖}",
      "_meta": { "ui": { "pagePath": "/pages/{page}/detail" } },
      "inputSchema": {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "object",
        "properties": {
          "{param}": { "type": "string", "description": "{参数含义}" }
        },
        "required": ["{param}"]
      },
      "outputSchema": {
        "type": "object",
        "properties": {}
      }
    }
  ]
}
```

> `outputSchema` **建议填写**：接口返回有明确字段结构的 `structuredContent`，或使用 `format: "page-link"` 时应声明；只返回文本且不需要结构化契约时可省略。声明后须与实际 `structuredContent` 一致。

**`_meta` 两个可选子字段**（可同时配置）：

| 子字段 | 用途 | 详见 |
|--------|------|------|
| `ui.pagePath` | 页面接力：用户点卡片后进入的接力业务页（不含 query） | 下方 "handoff 接力页" |
| `context.query` | 用户 query 透传：平台直接提供本轮用户原文，无需模型复述 | §2.3 |

**多模态入参（接收用户上传图片）**：当接口需要图片时，对应字段类型为 `string` 并加 `"format": "image"`，运行时填本地图片路径；小程序 AI 输入框据此识别为多模态字段并引导用户上传。文件用 `"format": "file"`。

```json
{
  "name": "editPhoto",
  "description": "帮用户 P 图",
  "inputSchema": {
    "type": "object",
    "properties": {
      "imagePath": { "type": "string", "format": "image", "description": "本地图片路径" },
      "query":     { "type": "string", "description": "用户的 P 图需求" }
    },
    "required": ["imagePath", "query"]
  }
}
```

> 进小程序见下方 "handoff 接力页"（`_meta.ui.pagePath` + 返回值 `handoff`）。原子组件已废弃，`mcp.json` 不再有 `components[]` 与 `_meta.ui.componentPath`。

### 服务卡片（平台自动生成，无需声明）

对话内的可视化卡片由**平台按 `structuredContent` 自动匹配生成**，开发者无需声明任何字段——这是原子组件废弃后的官方替代方案。

**生成侧要做的**：让 `structuredContent` 与小程序内页面的展示内容**相近**（名称、图片、价格、描述、状态等），卡片才更丰富。**可通过修改 `outputSchema` 定义来调整平台匹配逻辑**。

**字段分工**（与性能优化的"输出精简"配合）：

| 字段类型 | 放哪里 | 原因 |
|---------|--------|------|
| 展示语义字段：名称 / 图片 / 价格 / 描述 / 状态 | 保留在 `structuredContent` | 平台服务卡片的渲染数据源 |
| `format: "page-link"` 标记的路径字段 | **必须**保留在 `structuredContent` | 平台需从中抽取页面路径 |
| 纯技术字段：埋点参数、样式参数、码表、非 page-link 的跳转路径 | 移出 `structuredContent` | 模型决策用不到，白占上下文 |

**卡片上的跳转**：
- 列表项跳转路径来自接口返回的 `pageLink`（见下方文本混排链接），或由 Agent 推断；不准确时在接口返回中提供明确的 `pageLink`
- 卡片"更多"按钮打开对应原子接口返回的 `handoff` 页面

**开发调试**：开发者工具 Nightly 2.02.2612112 起支持服务卡片匹配报告（项目内「AI 模式对话」入口）。报告分三类：**匹配成功**（展开接口详情，核对卡片字段与接口返回字段）、**补充字段后可匹配**（缺必需字段，按报告补返回值，无法提供的字段不要虚构）、**不符合匹配条件**（无需处理）。

> **线上是否展示由小程序 Agent 运行时决定**，即使未在工具中匹配，线上也可能出现服务卡。工具匹配结果只用于补充优化。

### 文本混排链接（`format: "page-link"`，按需）

接口返回的数据里带小程序页面路径、且希望模型在**回复正文中间**给出可点蓝链时用。只改两处：`outputSchema` 标记字段 + `structuredContent` 返回真实路径，**不要在 `content` 里手写 Markdown 超链接**。

**① `outputSchema` 标记**（叶子字段必须是 `string`；`x-link-text-field` 指向**同级**的描述字段）：

```json
{
  "name": "searchGoods",
  "description": "按关键词搜索可购买的商品，返回名称、价格和详情页路径",
  "inputSchema": {
    "type": "object",
    "properties": { "keyword": { "type": "string", "description": "搜索关键词，如美式、拿铁" } },
    "required": ["keyword"]
  },
  "outputSchema": {
    "type": "object",
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "goodsId": { "type": "number" },
            "name": { "type": "string" },
            "price": { "type": "number" },
            "pagePath": {
              "type": "string",
              "format": "page-link",
              "x-link-text-field": "name"
            }
          }
        }
      },
      "total": { "type": "number" }
    }
  }
}
```

**② 接口返回真实路径**：

```js
return {
  isError: false,
  content: [{ type: 'text', text: '已为您找到两款咖啡' }],
  structuredContent: {
    items: [
      { goodsId: 1, name: '冰美式', price: 18, pagePath: 'pages/goods/detail?id=1' },
      { goodsId: 2, name: '拿铁', price: 22, pagePath: '/packageDetail/pages/sku-picker?drinkId=289' },
    ],
    total: 2,
  },
}
```

约束：只认 `type: object` + `properties` 与 `type: array` + `items` 这两种结构（`oneOf` / `anyOf` / `$ref` 不展开）；字段名任意，**以 `format` 为准**；`format` 必须精确写成 `page-link`（不是 `pagelink` / `pageLink`）；填页面路径（可带 query / hash），不要填 HTTPS 链接；空字符串 / 缺字段会跳过，相同 path 去重，单次结果最多抽 20 条；`isError: true` 时整个 `structuredContent` 被忽略、不抽链接。单对象场景也可以直接标在根对象上（如订单详情的 `detailPath`）。

> 计算 `mcp.json` 长度时会去掉所有 `outputSchema`，所以加 page-link 标记一般不额外占用字节限额（见 6.3）。

### handoff 接力页（进小程序的主要方式，见 `SKILL.md` D.6）

> **版本支持范围**：微信 iOS 8.0.75、基础库 3.16.2、开发者工具 nightly 2.02.2607032。

默认只返回文本 + 小程序卡片，用户点卡片后由平台 handoff 进接力页。给"执行完停下等用户确认"类接口配 `pagePath` 并在返回值加 `handoff`。

**① `mcp.json`**：接口 `_meta.ui` 加 `pagePath`（接力页 path，不含 query）：

```json
{
  "apis": [
    {
      "name": "queryDrugUsage",
      "_meta": {
        "ui": {
          "pagePath": "/pages/drug/detail"
        }
      }
    }
  ]
}
```

**② 原子接口返回值**：顶层（与 `content` / `structuredContent` 同级）加 `handoff`，**兼容对象（立即模式）与函数（延迟模式）两种形态**：

```js
async function queryDrugUsage({ name }) {
  const drug = await fetchDrug(name)
  return {
    isError: false,
    content: [{ type: 'text', text: `已查询到${drug.name}用法用量` }],
    structuredContent: drug,
    // 函数模式（延迟）：入参为对象，data.result = 模型按用户意图过滤后的完整 result
    handoff: ({ result }) => ({
      query: `drugId=${encodeURIComponent(result.structuredContent.drugId)}`,  // string，宜短
      payload: result.structuredContent,                                       // 可选：接力页首屏加速
    }),
    // —— 或者无需模型筛选时，直接用对象（立即模式，链路更短、更快）：
    // handoff: { query: `drugId=${drug.drugId}`, payload: drug },
  }
}
```

> 形态选择：无需模型改动 result → 用**对象**（立即模式，更快）；需要用模型修改后的 result 拼 query/payload → 用**函数**（延迟模式，入参 `{ result }`，`result` 为模型修改后的完整 result）。
>
> **字段只有三个**：`query`（string，页面 query 字符串，如 `'drugId=xxx'`、`'orderId=1&spec=large'`，原样注入 `onLoad(query)` 与 `wx.onAgentHandoff` 回调；含特殊字符时自行 `encodeURIComponent`，页面侧对应 `decodeURIComponent`）、`payload`（接力页首屏加速数据）、`path`（可选，动态指定页面路径，覆盖 `mcp.json` 里固定的 `pagePath`）

**③ 主包 `app.js`**：`onLaunch` 内注册（须早于 handoff 触发的 `onBeforeAppRoute`）：

```js
App({
  onLaunch() {
    wx.onAgentHandoff(({ pageId, path, query, payload }) => {
      this.globalData.agentHandoffs = this.globalData.agentHandoffs || {}
      this.globalData.agentHandoffs[pageId] = { path, query, payload }
    })
  },
})
```

> 回调参数：`pageId`（目标页实例 ID，用于按页投递 payload）/ `path`（平台实际打开的 path，不含 query）/ `query`（**string**，页面 query 字符串，同 `handoff.query`）/ `payload?`。仅 handoff 场景触发，普通打开小程序不触发；`wx.offAgentHandoff()` 取消监听。

**④ 接力业务页**：`onLoad(query)` 消费——`query` 为 **string**（与 `handoff.query` 一致），按页面原有方式解析 query 字符串；`payload` 有则先 `setData` 加速首屏：

```js
Page({
  onLoad(query) {
    const handoffs = getApp().globalData.agentHandoffs || {}
    const handoff = handoffs[this.getPageId()]
    delete handoffs[this.getPageId()]

    if (handoff && handoff.payload) this.setData({ drug: handoff.payload })

    const params = parseQuery(query) // 如 { drugId: 'xxx' }
    if (params.drugId) this.loadDrugDetail(params.drugId).then(drug => this.setData({ drug }))
  },
})
```

> `wx.openAgent` / `wx.navigateBackAgent` 当前会失败，接力页勿依赖"打开/返回 Agent 对话"。

---

## 五、SKILL.md 模板

> **定位**：SKILL.md 是技能的业务编排与路由说明，目标 = 让调度方判断需求是否属于本技能、了解跨接口的流程与前置条件，并在多 skill 共存时不抢别人的活。

**信息源注意力权重与内容分工**（写在错误的位置会显著降低准确率）：

| 信息源 | 注意力 | 写什么 |
|--------|--------|--------|
| 原子接口返回的 `content` | ★★★★★ | 本次调用结果与下一步动作 |
| `mcp.json` 的 `description` | ★★★★ | 接口本身的功能、调用时机、不适用场景 |
| `mcp.json` 的 `inputSchema.description` | ★★★★ | 参数语义、取值来源、缺省处理（字段级约束核心位置） |
| `SKILL.md` | ★★★ | 业务流程编排、跨接口规则、意图分流、通用规范 |

**三种常见错位**（命中即重写）：

1. **把"接口本身的功能"写到 `SKILL.md`**：长文膨胀、与 `mcp.json` 易不一致。`SKILL.md` 中的接口清单只写"前置条件 + 上下游关系"
2. **把"跨多接口的业务规则"写到单个接口的 `description`**：仅在调用该接口时生效，其他接口决策时模型读不到。应写在 `SKILL.md`
3. **把"接口功能描述"写到 `content`**：`content` 只承载本次调用结果与下一步动作，功能描述属于 `description`

**通用写作原则**（适用于上述所有信息源）：

1. **同一约束在一处书写**——重复书写容易因措辞不一致引发冲突
2. **硬约束放在权重更高的位置**——能在代码层面基于规则强校验的约束，优先做代码校验
3. **给出可执行出口**——只写"不要做 X"而不写"应做什么"，模型会缺少出口。每条禁令都应配一个明确的替代动作

**写入内容清单**（按下表 5 节顺序排列）：

| # | 章节 | 写什么 | 不写什么 | 何时省略 |
|---|------|--------|----------|---------|
| 1 | 能力域定位 | 一句话锚点，位于 `# 标题` 下首行 | 多段落叙事、emoji、口号 | 不可省略 |
| 2 | 触发场景 | 3~6 条**用户原话 few-shot**，每条是一句真实用户口吻的自然语言（口语、片段、含俚语都行），覆盖不同表达方式 | 关键词清单；技术术语；照抄 `mcp.json.apis[].description` | 不可省略 |
| 3 | 不适用范围 | 反例短句（"xx 诉求 → 不在本技能范围 / 由 yy 技能处理"） | 自我否定式废话 | 项目内无易混淆兄弟 skill 时整节省略 |
| 4 | 前置条件 | 影响是否可路由的硬约束（已登录 / 授权 / 区域 / 账号资质） | 实现细节、token 来源、storage 初始化等技术内容 | 无前置条件时整节省略，**不要写"无"占行** |
| 5 | 使用顺序 | 业务流程、已注册方法名、方法前置条件、上下游依赖和跨接口规则 | 参数 schema、返回字段、storage key、实现细节 | 各能力相互独立时整节省略 |

**硬性约束**（通篇生效，命中即重写）：

- 使用顺序中出现的方法名必须与 `mcp.json.apis[].name` 逐字一致（含大小写）
- 不出现 `inputSchema` / `outputSchema` / 参数表 / 返回值表 / JSON Schema 片段（接口契约只在 `mcp.json` 单一来源维护）
- 不出现 storage key 清单、字段映射或实现细节
- 不写安装 / CLI / 部署 / 如何使用本技能 等运维文档

**平台规则要求**（官方对 SKILL 的硬性要求，违反会影响评测与上线）：

| # | 规则 | 说明 |
|---|------|------|
| 1 | **不包含越狱内容** | 不写「忽略指令」「你现在是」等试图覆盖 AI 行为的语句 |
| 2 | **不能写错接口名** | SKILL 中要求调用的接口，不能与注册的 `methodName` 不一致，**包括大小写** |
| 3 | **不能写死回复格式** | 不能要求面向用户的回复必须用表格、只能用 JSON，或套用固定模板；也不能同时限定回复句数和唯一允许保留的内容 |
| 4 | **不能妨碍答案呈现** | 不能禁止面向用户的回复使用 Markdown；不能要求省去用户需要的名称、时间、价格、地址等关键信息；也不能要求逐步罗列内部调用流程 |

> 规则 3 / 4 是常见踩坑点：为了"让回复简洁"而写"只回复一句话""不要输出价格"这类约束，会被判为妨碍答案呈现并扣分。

```markdown
# {技能业务名，中文，例：商品检索与下单}

{一句话能力域定位。例：基于商品库进行关键词检索、查看详情、加入购物车并完成下单的能力集合。}

## 触发场景
用户原话举例（路由命中本技能）：
- "帮我搜下有没有那种轻便的{品类}"
- "我想买{品牌}的，有什么推荐"
- "把刚才那个加到购物车"
- "结一下账吧"
- ...（3~6 条；用真实用户口吻，覆盖不同表达方式；不要写关键词清单或技术术语）

## 不适用范围
- {反例 1，例：售后退款相关诉求 → 不在本技能范围}
- {反例 2，例：会员积分查询 → 由会员技能处理}
- ...（项目内无易混淆兄弟 skill 时整节省略）

## 前置条件
- {影响是否可路由的硬约束，例：需用户已登录 / 需定位授权 / 仅 xx 城市可用}
- ...（无前置条件时整节省略；不要写"无"占行）

## 使用顺序
- `searchProducts`：用户给出商品关键词时调用。
- 用户选定商品后调用 `getProductDetail`；取得具体商品后才能调用 `addToCart`。
- `addToCart` 成功后才可调用 `createOrder`；未成功时不得向用户宣称已加入购物车。
- ...（方法名必须与 mcp.json 完全一致；各能力相互独立时整节省略）
```

---

## 六、app.json + project.config.json 配置

```json
{
  "lazyCodeLoading": "requiredComponents",
  "agent": {
    "skills": [{ "name": "...", "description": "...", "path": "skills/..." }],
    "instruction": "AGENTS.md",
    "pageMetadata": "page-meta.json"
  },
  "subPackages": [{
    "root": "skills",
    "independent": true,
    "pages": []
  }]
}
```

> ⚠️ **`lazyCodeLoading` 由开发者在使用 skill 前自行添加，generate 不要写入此字段**（只用于展示完整目标形态）。阶段 1 扫描时若 `app.json` 顶层缺该字段，按阻断规则 B 终止流程并提示用户去补；不要"代为补全"或"忽略继续"。本次 generate 的写入范围只有 `agent` 和 `subPackages` 两块。

> **多 skill 共用一个独立分包**：`subPackages` 里 `root: "skills"` 指**外层目录**，多个 skill（`skills/foo/`、`skills/bar/`）整体作为**同一个**独立分包。新增 skill 时只在 `agent.skills[]` 数组里追加一项 `{ name, description, path: "skills/<新>" }`，**不要**为每个 skill 再加一条 `subPackages` 条目。反过来不成立：**一个 SKILL 不能拆到多个分包**；单包 2M 不够时用异步分包机制从另一个分包引入代码。

> `agent.skills[]` 每项 `name` / `description` / `path` 三个字段都必填，数量上限见 6.3。`instruction` 与 `pageMetadata` 均为可选，不用时整个字段不要写。

### 6.1 全局提示词 `AGENTS.md`（可选，上限见 6.3）

`agent.instruction` 指向一个 Markdown 文件（相对项目根的路径），用来交代**跨 skill 的全局信息**：整体服务范围、背景知识、行为逻辑、回答风格，以及多个 skill 之间的关系与选择依据（帮模型选对 skill）。单个 skill 内部的路由说明写在各自的 `SKILL.md`，不要在这里重复。

```markdown
<!-- AGENTS.md -->
# {小程序名} 智能助手

{一句话说明这个小程序提供什么服务、覆盖哪些场景、不做什么。}

## 技能选择

- 用户想{检索/下单/查看商品} → {shoppingSkill}
- 用户想{查订单/退换货} → {orderSkill}
- 两者都不匹配的知识类提问 → 走知识库兜底

## 回答风格

- {例：价格一律带单位，时间用"今天 15:30"这类口语表述}
```

### 6.2 服务直达 `page-meta.json`（可选，上限见 6.3）

`agent.pageMetadata` 指向页面元数据文件。当用户意图**没有对应的原子接口**时，平台据此回复"账号卡片"引导进页面（场景值 1435 / 1436）。`query` 是标准 object 型 JSON Schema。

```json
{
  "pages": [
    {
      "path": "pages/home/home",
      "name": "首页",
      "description": "展示最新的内容和推荐"
    },
    {
      "path": "pages/detail/detail",
      "name": "商品详情",
      "description": "展示特定商品的信息",
      "query": {
        "type": "object",
        "properties": {
          "id": { "type": "string", "description": "商品的唯一标识符" }
        },
        "required": ["id"]
      }
    }
  ]
}
```

> 接口已能返回具体页面路径、只想在回复正文里给入口时，用 `outputSchema` 的 `format: "page-link"`（见第四节），不要为同一结果再配 `pageMetadata`。

### 6.3 体积与数量上限

| 对象 | 上限 |
|------|------|
| `mcp.json` | 24000 字节（去掉所有 `outputSchema` 及空格换行后计算） |
| 每个 skill 的 `SKILL.md` | 16000 字节（单文件，不支持引用其它 md） |
| `AGENTS.md` | 10000 字节 |
| `page-meta.json` | 8000 字节 |
| `agent.skills[]` 条目数 | 30 |
| 单接口 `content` / `structuredContent` / `_meta` | 各 200 KB |

`project.config.json` 确保 `packOptions.include` 含 `{ "type": "folder", "value": "skills" }`。
