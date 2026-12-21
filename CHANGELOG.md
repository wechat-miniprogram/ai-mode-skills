# Changelog

本文件记录 `wxa-skills-generate` 与 `wxa-skills-validate` 的版本变更。
遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范，版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。

> 项目说明见 [README.md](./README.md)。`wxa-skills-eval` 的版本变更见 [`wxa-skills-eval/CHANGELOG.md`](./wxa-skills-eval/CHANGELOG.md)。

---

## wxa-skills-generate

### [0.4.0] - 2026-12-21

> 对齐微信官方「小程序 AI 开发模式」文档（2026-12 快照）。**原子组件已废弃**，产物形态改为「原子接口 + 页面接力」，对话内展示由平台服务卡片按 `structuredContent` 自动生成。

#### 💥 破坏性变更

- **移除原子组件**（官方 2026-07-03 起组件暂不支持调试，接入方式全文已无组件、API 支持表仅剩原子接口列）：删除 `references/COMPONENT_TEMPLATES.md`、`ATOMIC_COMPONENT_DESIGN.md`、`ATOMIC_COMPONENT_CSS.md`、`HALF_SCREEN.md`（`openDetailPage` 依赖 `getViewContext(this)`，随组件失效）、`STYLE_MIGRATION.md` 共 5 个文件；`SKILL.md` 删除 D.2 组件侧白名单 / D.3 组件配置 / D.4 卡片过期 / D.5 半屏 / D.8 button open-type / E 组件约束、5.1–5.4 组件四个前置，以及阶段 0/2/4/5 的组件项。`mcp.json` 不再有 `components[]` 与 `_meta.ui.componentPath`
- **接口侧不可用 API 改由接力页承载（扩大可用范围，不再阻断）**：`JSAPI_WHITELIST.md §2`「组件侧白名单」改为「接口侧不可用（接力页可用）」。支付（`requestPayment` 系 / `openBusinessView`）、系统选择器（`choose*`）、扫码、媒体采集、主动打开原生页/面板、界面反馈、振动、地图 `MapContext.*` 在原子接口内调用会失败，但 **handoff 接力页是普通小程序页面、全部可用**——原子接口照常生成（返回数据 + `handoff`），交互移到接力页。判定规则由 3 条扩为 4 条，区分「移交接力页」与「真无替代」；阻断规则 B 相应收窄为「仅依赖不可迁移 JSAPI（§3）且无替代」
- **白名单移除已不在官方新增 API 列表的 `expireAllCards`**；`D.7` 替代策略由「组件侧改用 X」改为「接力页改用 X」

#### ✨ 新增

- **服务卡片**（原子组件的官方替代）：卡片由平台按 `structuredContent` 自动匹配生成，**无需声明任何字段**；给出字段分工表（展示语义字段与 `page-link` 字段保留，埋点/样式/码表移出）与开发调试报告三类结果说明。`SKILL.md` 4.2 + `CODE_TEMPLATES.md` 第四节
- **`content` 事实 + 动作两段式**：`content` 是权重最高的信息源（★★★★★），须先陈述客观事实再给下一步动作——只有动作没有事实时，模型会把"展示卡片"理解为"准备调下一步接口"而跳过等待用户确认。含三条硬规则（不与 `structuredContent` 重复 / 不写接口功能描述 / 不手写 Markdown 超链接）。`SKILL.md` 5.7 + `CODE_TEMPLATES.md` §2.0.1
- **失败 / 空结果三段式**：具体事实 + 下一步出口 + 不应做的动作（禁令须与出口配对）。`CODE_TEMPLATES.md` §2.0.2
- **`isError` 语义**：明确「查询正常执行只是结果为空」**不得**标 `isError: true`——标错会让模型当成故障反复重试或致歉，而非引导用户换关键词。`SKILL.md` 5.7 + `CODE_TEMPLATES.md` §2.0.3
- **用户 query 透传 `_meta.context.query`**（需基础库 3.17.5+）：平台直接提供本轮用户原文，无需模型复述；接口函数用**第二个参数**接收（`async function fn(args = {}, context = {})`）。含 5 条硬规则（默认参数兜底 / 读取兜底 / 禁止修改 / 声明即使用 / `desc` 写明用途）与迁移提示。`SKILL.md` 4.2 + `CODE_TEMPLATES.md` §2.3
- **平台 4 条 SKILL 硬规则**：① 不含越狱内容；② 接口名与注册的 `methodName` 一致（含大小写）；③ 不写死回复格式；④ 不妨碍答案呈现。规则 ③/④ 为常见踩坑点——为"让回复简洁"写"只回复一句话""不要输出价格"会被判妨碍答案呈现并扣分。`SKILL.md` 5.7 + `CODE_TEMPLATES.md` 第五节
- **登录与授权体验红线**（平台专项评测，命中直接压分）：新增 `AUTH_MIGRATION.md §1.1`——不得提前申请权限、优先平台授权组件（自建第三方授权页/登录页会被判"未使用官方授权组件"扣分）、文案与页面须一致、公有数据查询不强行登录、同意后页面须有效、不重复要求授权、拒绝分支也要有正确表现；含 4 个推荐方案。`SKILL.md` 5.6 同步
- **性能优化 4 项**：新增 `SKILL.md` 4.5「性能优化（每次设计必过）」——每次原子接口调用对应一段完整往返、通常 1~2 秒额外耗时，按改造成本由低到高：输出精简（建议所有 SKILL 执行）/ `apiCalls` 链式调用 / 公共逻辑下沉为中间件 / 绑定接口合并，各含判定条件与不适用情形
- **`description` 与字段 `description` 写法**：接口 5 条（动词+名词小驼峰 / 首句声明业务对象而非入参 / 不写内部实现细节 / 职责单一不重叠 / 同名字段统一命名）；字段 3 条（优先传 ID 而非自然语言 / 普通字段多样化举例 + 明确缺省处理 / ID 类声明取值来源接口），均附正反例。`SKILL.md` 4.2
- **信息源注意力权重与内容分工**：`content` ★★★★★ > `mcp.json.description` ★★★★ ≈ `inputSchema.description` ★★★★ > `SKILL.md` ★★★，加三种常见错位与三条通用写作原则。`SKILL.md` 5.7 + `CODE_TEMPLATES.md` 第五节
- **最终回复事件 `agent.events.agentReply`**（需基础库 3.18.1+）：`app.json` 声明 + 每个 SKILL 的 `skill.onAgentReply` 注册（**多分包须各自注册**）；含事件参数字段表与触发边界（`apiCallList` 不含返回值与耗时、`sessionId` 非单轮唯一标识）。`SKILL.md` 6.0 + `CODE_TEMPLATES.md` §3.3

#### ♻️ 变更

- **硬性约束 A「依赖主包登录态」与中间件调和**：原「每次执行接口前 `ensureLogin()`」改为「由中间件统一保证（`skill.use()`），**或**各接口入口 `await ensureLogin()`，**二选一不混用**」——与官方"公共前置下沉中间件以省一次往返"的建议一致
- **中间件使用原则补齐**：须幂等无副作用；整个中间件链与原子接口**共享同一超时上限**（当前 300s），中间件内不应引入长耗时逻辑。`CODE_TEMPLATES.md` §3.2
- **handoff 补版本支持范围**：微信 iOS 8.0.75 / 基础库 3.16.2 / 开发者工具 nightly 2.02.2607032
- **API 支持表核对（官方文档冲突取舍）**：`chooseAddress` 在 `api.md`（2026-06-29）标"支持"、但 changelog（2026-07-03）列入"不再支持"——以 changelog 为准归入 §2，附回退条件；人脸检测 `requestFacialVerify` 在官方表内自相矛盾，标注**生成前须实测**，禁止用 `if (wx.x)` 兜底掩盖
- **术语约定与阶段 0 澄清话术**：明确原子组件已废弃，用户要求生成 GUI 卡片时说明该能力已下线并指向「服务卡片 + handoff 接力页」

#### 🐛 修复

- **`D.7` 误列 `previewImage` 为"两侧都禁用"**：该 API 实为接口侧不可用、接力页可用（改用 `previewMedia`），已从 D.7 高频项移除并补说明
- **阶段 2 功能清单字段**：`needsComponent` 改为 `needsHandoff` + `handoffReason`（含必须依赖接口侧不可用 API 的交互，如支付、选地址、扫码）

#### 📝 文档

- 保留 `D.1` / `D.6` / `D.7` / `D.9` 与阶段 6 编号不变，避免打断 `wxa-skills-validate` 的交叉引用
- 交棒文案去掉 `cli agent render` 环节
- `README.md` 去掉渲染验证与组件描述，评测标注为「已废弃，不再维护」

### [0.3.0] - 2026-09-04

> 对齐微信官方「小程序 AI 开发模式」文档（2026-09-04 快照）

#### ✨ 新增

- **`apiCalls` 显式指定下一步接口**：原子接口返回值顶层支持 `apiCalls: [{ name, arguments }]`，在流程固定的场景（如"未登录 → 先登录"）跳过模型推理直接指定下一跳。`SKILL.md` 5.7 + `CODE_TEMPLATES.md` §2.1
- **文本混排链接 `format: "page-link"`**：`outputSchema` 中把页面路径字段标为 `{ type: "string", format: "page-link", "x-link-text-field": "<同级描述字段>" }`，模型会在回复正文里内联 `#小程序：名称/描述` 蓝链。含与 handoff 的分工说明（前者给详情入口，后者整段接力，互不替代）。`SKILL.md` 4.2 + `CODE_TEMPLATES.md` 第四节
- **隐私授权卡片 `wx.requestAgentPrivacyAuthorization`**：接口侧白名单新增，含 `privacyAgreements` 参数说明与"用户未触发相关功能时不得提前申请授权"的时机约束。`SKILL.md` D.1 + `JSAPI_WHITELIST.md §1` + `CODE_TEMPLATES.md` §2.2
- **`viewCtx.updateModelContext({ content })`**：组件侧新增，把用户在卡片上的选择同步给模型（须在 tap 手势回调内同步调用、有节流）。`SKILL.md` D.2 + `JSAPI_WHITELIST.md §2` + `COMPONENT_TEMPLATES.md`
- **`collapsible-view` 半屏原子组件**：加入组件白名单，含"每一项作为直接子节点"的最佳实践、与半屏页面的选择关系。`SKILL.md` E + `COMPONENT_TEMPLATES.md` + `HALF_SCREEN.md`
- **全局提示词 `AGENTS.md`（`agent.instruction`）**：跨 skill 的全局说明，≤10000 字节。`SKILL.md` 6.1 + `CODE_TEMPLATES.md` 6.1
- **小程序服务直达 `page-meta.json`（`agent.pageMetadata`）**：无对应原子接口时以账号卡片引导进页面，≤8000 字节。`SKILL.md` 6.2 + `CODE_TEMPLATES.md` 6.2
- **体积与数量上限清单**：`mcp.json` 24000 / `SKILL.md` 16000 / `AGENTS.md` 10000 / `page-meta.json` 8000 / SKILL ≤30 / 单接口 `content`·`structuredContent`·`_meta` 各 200KB。`SKILL.md` 6.3 + `CODE_TEMPLATES.md` 6.3

#### ♻️ 变更

- **`relatedPage` / `setRelatedPage` 恢复**（撤销 0.2.0 的移除）：官方明确原子组件的"关联小程序页面"为**必填项**，缺失会在 `cli preview` / 上传时被强校验拦下。`components[].relatedPage` 必填（以 `/` 开头、页面真实存在、无对应业务页时兜底首页），运行时用 `setRelatedPage({ path?, query })` 附加参数。`SKILL.md` D.3 + `JSAPI_WHITELIST.md §2` + `CODE_TEMPLATES.md` 第四节 + `COMPONENT_TEMPLATES.md`。校验侧同步恢复 V015
- **`handoff.card` 移除、`handoff.path` 补齐**：`card` 不在官方字段表内（属臆造），删除；新增 `path`（动态指定页面路径，覆盖固定的 `pagePath`）。明确 handoff 只有 `query` / `payload` / `path` 三个字段，并补充 query 的 `encodeURIComponent` / `decodeURIComponent` 约定
- **API 可见性按官方 api.md 修正**：D.7 表原先把 `wx.showToast`、`wx.chooseMedia` 等标为"接口与组件均禁用"或"接口侧可用"，实际是**只是换了一侧**——`showToast` / `hideToast` / `chooseMedia` / `previewMedia` 组件侧可用、接口侧不可用。表头新增"注意区分两侧都不可用与只是换了一侧"的提示；D.8 移除 `button` 改写后调 `wx.getPhoneNumber` 的错误示例（手机号只能在接口侧取）
- **原子组件硬约束补齐**：事件范围补 `image` 的 `load` / `error`（原只写 tap）；`image` 补"仅 png、jpg 格式"；`canvas` 补"仅 2d"；`map` 补"不支持拖动、放大交互"；新增"默认不支持定时器（`setTimeout` / `setInterval`），需声明 `scope.dynamic`"；新增"初始化时即确定卡片高度、之后不可改"。`JSAPI_WHITELIST.md §2.1` 动态组件专属表补入定时器
- **CSS 能力按官方属性表收紧**：`ATOMIC_COMPONENT_CSS.md` 的支持属性表改为对齐官方「运行机制 - WXSS 属性支持范围」全量表（补 `pointer-events` / 遮罩 `mask-*` / `-wx-line-clamp`），并明确"表里没有的一律不支持"。据此移除三类此前被当作可用的写法：
  - **动画**：`transition` / `animation` 全部不支持（原文档写"仅支持 opacity/transform"），原"四、动画限制"节改写为"四、没有动画"，状态变化改为 `setData` 切类名
  - **`overflow`**：`overflow` / `overflow-x` / `overflow-y` 均不在支持表内，组件根节点不再写 `overflow: hidden`，裁剪交给宿主
  - **`-webkit-line-clamp`**：改用官方的 `-wx-line-clamp`（连带 `display: -webkit-box` / `-webkit-box-orient` 三件套一并去掉）
  - 同步修正 `ATOMIC_COMPONENT_DESIGN.md`、`COMPONENT_TEMPLATES.md`
- **多模态入参补 `format: "file"`**：原只写 `image`，官方支持图片与文件两种
- **`HALF_SCREEN.md` 修正错误引用**：`SKILL.md D.8`（button open-type 改写）→ `D.9`（判定规则）

### [0.2.3] - 2026-09-03

#### ♻️ 变更

- **probe 从「默认全探」降为按需**：仅当请求值运行时动态下发、静态读不出，或响应结构无法从源码消费点确定时触发；环境不可用时静态结果照常使用（代码标 `[ai-mode:static]`）。`RUNTIME_PROBE.md` 重写为按需指南
- **分析产物合并为两份**：`analysis-auth.md`（鉴权事实 + 逐字代码片段，阶段 1.2 产、写一次读多次）+ `analysis-apis.md`（逐接口规格 + probe 结果摘要，阶段 3 逐接口追加），替代原五类产物（auth-spec.md / auth-spec.snippets.txt / interface-spec.<cap>.md / merged-result.json / capability-index.json）
- **移除阶段门禁脚本** `scripts/check-artifacts.mjs` 及全部调用——与 `wxa-skills-validate` 静态校验职责重叠
- **强制词降密**：「必须」38→8、「禁止」23→7、「强制」13→2；仅保留违反即产物失效的硬约束（阻断规则 B、白名单对照、request.js 唯一入口、代码不增不减、组件路径严格相等、鉴权 §6 自检）
- **收尾校验 subagent 从强制降为建议**

> 对外兼容性：生成产物形态（skills/ 目录结构、mcp.json 字段、handoff 机制、配置集成）不变；probe 阶段编号沿用 3.7、`probe/plan.json` 路径保留，`probe.mjs` / `probe-lib.mjs` / `miniprogram-automator` 依赖保留。

### [0.2.2] - 2026-07-22

#### ✨ 新增

- **敏感接口安全护栏**：会产生不可逆副作用的接口（注销/删除/解绑/解散/踢出/退出等）默认不收集为原子能力（硬约束）——判定原则（不可逆状态变更 / 资金流出平台；注：支付/下单/购买/充值不算敏感）、关键词提示清单、处理方式（跳过不选并标 `skipped: "destructive"`）。用户明确要求时才收集，destructive 标记落 `probe/plan.json`（`destructive: true` + `destructiveReason`，probe 据此跳过），**不写入 mcp.json**（最终产物纯净）。SKILL.md 阶段 2 功能识别 + 阶段 4.2 + `RUNTIME_PROBE.md` 同步
- **merged-result.json v1 schema**：`references/RUNTIME_PROBE.md` §5.2 新增明确 JSON schema 定义——顶层 `mergedAt`/`project`/`probeExecuted` + `apis` 对象（api_name 为 key，非数组），每个 api 含 `title`/`source`/`verified`/`authRefs`/`request`/`inputSchema`/`response{pendingProbe,fields,sampleSource}`；三种 probe 状态（成功/失败/跳过）的字段取值表；禁止项（apis 数组、中文名 key、outputStructure 旧字段名）。消除此前新旧两种不兼容结构并存的歧义
- **check-artifacts.mjs 结构校验升级**：新增 `checkMergedResult` 函数，阶段 3 merged-result 从"仅验存在+能解析"升级为 v1 schema 结构校验（顶层 `mergedAt` + `apis` 对象非数组 + 每个 api 的 `verified`/`request`/`response`/`pendingProbe`）；阶段 3 新增 `probeExecuted === true` 校验（判断 automator 是否实际运行过，`false`/缺失则报缺失并提示 `probeSkipReason`）；阶段 3 probe run 文件从"仅验存在"升级为内容校验（`results[]` 含至少一个 `ok`/`partial` 状态，防手写空文件/仅静态分析）；阶段 5 新增 mcp.json `apis[].name` 与 merged-result `apis` key 一致性校验（mcp.json 的 name 不在 merged-result 则报缺失）
- **probe.mjs 合并 auto 模式**：将 `run-probe.mjs` 合并进 `probe.mjs`，默认 `--mode auto` 自动完成 `cli open` → `cli auto --auto-port` → 端口检查 → `probe --mode connect`，失败自动重试 3 轮；`--mode connect` 跳过 cli open/auto（需预先拉起）；`--mode launch` 保留。模型只需跑 `node scripts/probe.mjs --project <path> --plan <plan.json>` 一条命令。SKILL.md 阶段 3.7 + `RUNTIME_PROBE.md` §四 同步

#### ♻️ 变更

- **敏感接口关键词清单精简**：移除资金流出类（`withdraw`/提现/`transfer`/转账/`refund`/退款，因支付/下单/购买/充值不算敏感），统一格式去掉下划线后缀（`close_`/`cancel_`/`quit_`/`exit_` → `close`/`cancel`/`quit`/`exit`），新增"移出"/"取消"
- **阶段 5.8 字段忠实自检对齐**：比对对象从模糊的"probe 真实响应字段集"明确为 `merged-result.json` 中该 api 的 `response.fields`
- **handoff.query 类型从对象改为 string**：`handoff.query` 从对象（键值对，如 `{ drugId }`）改为 **string**（query 字符串，如 `'drugId=xxx'`），原样注入接力页 `onLoad(query)` 与 `wx.onAgentHandoff` 回调（宜短）。平台路由逻辑同步更新——`handoff.query`（string）原样注入 `onLoad(query)` 与 `wx.onAgentHandoff` 回调，通过 `wx.onAgentHandoff` 按 `pageId` 投递 `payload`。同步更新 `SKILL.md` D.6（handoff 字段说明 + 阶段 5.2 返回值格式 + 接力页 `onLoad` 消费方式）、`CODE_TEMPLATES.md`（handoff 接力页模板示例 + `wx.onAgentHandoff` 回调 `query` 参数描述）

### [0.2.1] - 2026-07-17

#### ✨ 新增

- **大项目 subagent 分工协议**：新增 `references/SUBAGENT_PROTOCOL.md`，定义五类 subagent（鉴权提取 §2.1 / 鉴权核对 §2.2 / 逐能力接口提取 §2.3 / probe 计划 §2.4 / 校验 §2.6），用于页面 >~30 或多分包的大项目上下文隔离。含源码忠实铁律（interface-spec / plan）、回传纪律（只回结论摘要 + 产物路径，不回源码全文）、能力索引 `capability-index.json` 格式。SKILL.md 阶段 1/3/收尾同步引用
- **鉴权迁移专题**：新增 `references/AUTH_MIGRATION.md`（~189 行），含 auth-spec 契约（§2 事实结构化 + §3 代码 verbatim 拷贝）、`valueSource.kind` 8 类闭合枚举表（literal / computedConstant / computed / appGlobal / storage / dynamic / userInput / upstreamRequest）及对应代码生成策略、`ensureXxx()` 复刻规范、§6 鉴权自检清单、§4 铁律 5（坐标参数必须 `ensureLocation()` + `wx.getLocation`/`getFuzzyLocation`，禁止硬编码/`|| 0`，须在 `app.json` 加 `requiredPrivateInfos`）
- **产物确定性检查脚本**：新增 `scripts/check-artifacts.mjs`（~284 行，零依赖），按阶段 1/3/5/6 检查产物文件存在性 + JSON 可解析 + 目录结构正确，**不校验内容**（内容校验由 validate 负责）。退出码 1 时列出缺失项 + 该回哪个阶段补。SKILL.md 执行清单每个阶段末尾加 `node scripts/check-artifacts.mjs <project-path> --stage N` 勾选项，标注"禁止跳过此检查直接进入下一阶段"
- **阶段契约加"产物校验"行**：阶段 1/2/3/4/6 契约表各加"产物校验"行，显式列出进入下一阶段前必须确认已落盘的文件

#### ♻️ 变更

- **硬性约束 C/D 节重构**：原 C 节拆为 C（代码一致性：C.1 禁止添加 / C.2 禁止丢弃 / 封装层强制复用）+ D（wx API 白名单：D.1 接口侧 / D.2 组件侧 / D.3 组件配置 / D.4 过期态 / D.5 半屏页 / D.6 handoff 接力页 / D.7 不可迁移 / D.8 button open-type / D.9 判定规则）。handoff 从原 C.3.3 升级为 D.6"进小程序的主要方式"
- **阶段 3 细化**：3.3-3.6 从压缩要点展开为完整段落（鉴权依赖确认 / 签名可请求性 / 插件依赖 / 可行性三级校验 + 中置信询问模板）；3.7 probe 节强化"禁止猜测接口返回字段，必须用 automator 捕获真实响应"
- **阶段 5 加 §5.8 字段忠实自检**：每写完一个 `apis/<name>.js` 就地拿 `structuredContent` 字段集与 `merged-result.json` 中该 api 的 probe 真实响应字段集比对，防止臆造字段；缺 probe 产物时重新执行 probe
- **handoff D.6 增强**：明确"何时必须配 pagePath"（执行完停下等用户确认的接口）、四项适配清单（mcp.json pagePath / 返回值 handoff 对象+函数双形态 / app.js wx.onAgentHandoff / 接力页 onLoad 消费）、禁用 `wx.openAgent` / `wx.navigateBackAgent`
- **probe 脚本重构**：`probe-lib.mjs` 精简（删除冗余探测路径，保留 automator 连接 + 真实请求捕获核心）
- **RUNTIME_PROBE.md 扩展**：从 ~80 行扩展至 ~150 行，含完整 SOP（cli open → cli auto → probe.mjs --mode connect）、≥3 轮重试后才可标 UNVERIFIED、禁止手写伪造探测结果

### [0.2.0] - 2026-07-02

#### ♻️ 变更

- **生成规则调整：原子组件默认不生成**：默认只生成原子接口（文本 + `structuredContent` + handoff）；**仅当用户明确要求生成原子组件（GUI 卡片）时**才产出组件目录与 `_meta.ui.componentPath` / `components[]`。同步更新术语约定、职责边界、C.3、阶段 4.2/4.3/4.4、阶段 5.0 前置（整节改为按需）、5.2 与自检清单。
- **`relatedPage` / `setRelatedPage` 移除，进小程序统一走 handoff**：删除 `components[].relatedPage` 配置与 `viewCtx.setRelatedPage()`（从 `JSAPI_WHITELIST.md §2` 白名单、`CODE_TEMPLATES.md` 运行时示例、`SKILL.md` C.3 全部移除）；进小程序改用 `_meta.ui.pagePath` + 返回值 `handoff`（C.3.3 升级为"进小程序的主要方式"）。`CODE_TEMPLATES.md` 的 mcp.json 模板默认改为 `pagePath`，`README.md` 同步。
- **原子接口 wx API 白名单收紧**：`references/JSAPI_WHITELIST.md §1`（接口侧）移除支付类（`requestPayment` / `requestVirtualPayment` / `verifyPaymentPassword` / `requestJointPayment` / `openPublicServicePayment` / `openBusinessView`）、系统选择器与采集（`chooseLocation` / `chooseAddress` / `chooseInvoice` / `chooseInvoiceTitle` / `chooseMedia` / `chooseMessageFile` / `saveImageToPhotosAlbum` / `scanCode`）、主动打开原生页/面板（`openLocation` / `makePhoneCall` / `openDocument` / `shareAppMessage` / `openSetting` / `openPrivacyContract`）；新增 §2.1「动态原子组件专属」表（须声明 `scope.dynamic`，tap 回调触发）。同步更新 `SKILL.md` C.1 / C.2 白名单摘要表。普通（静态）原子组件能力不变。

#### ✨ 新增

- **handoff 接力页生成**：新增 `SKILL.md` C.3.3 节，支持生成 handoff 配置——`mcp.json` 的 `apis[]._meta.ui.pagePath`（接力页 path，不含 query）、原子接口返回值顶层 `handoff`（**兼容对象 `{ query, payload?, card? }`（立即模式）与函数 `({ result }) => ({...})`（延迟模式，`result` 为模型修改后的完整 result）**；`query` 为页面 query 键值对对象、`card` 为卡片展示信息）、主包 `app.js` 注册 `wx.onAgentHandoff`、接力业务页 `onLoad(query)` 消费。配套 `references/CODE_TEMPLATES.md` 新增"handoff 接力页"完整代码模板，`SKILL.md` 4.2（接口字段）/ 5.2（返回值格式）/ 阶段 6（配置集成）同步补充。

### [0.1.20] - 2026-06-15

#### ✨ 新增

- **白名单 API 补齐**：同步官方最新小程序 AI 白名单，在原子接口侧补齐 `getSessionId()`、`getPrivacySetting`、`openPrivacyContract` 等 API 支持；在原子组件侧补齐了 `getWindowInfo`、`openLocation`、`downloadFile`、`showToast`、`hideToast`、`makePhoneCall`、`openSetting`、`shareAppMessage`（需 tap 回调中调用）、振动等 API 的直接调用支持。
- **半屏控制与过期监听能力**：补齐原子组件侧对 `preloadDetailPage()`、`reapplyApiCall()` 以及过期事件监听（`NotificationType.Expire`）的规范支持描述。

### [0.1.18] - 2026-06-08

#### ✨ 新增

- **高度预估与溢出自动决策流程**：在原子组件设计规范（`ATOMIC_COMPONENT_DESIGN.md`）中引入高度预估计算公式（`availableHeight = maxHeight - 97`）与溢出决策流程。当预估高度超出卡片大小时，系统自动决策处理方式（优先换至大比例档位；若仍溢出，则纵向内容转半屏，横向内容转 `scroll-x` 横向滚动），无需中断询问用户。
- **溢出处理代码与模板支持**：在 `COMPONENT_TEMPLATES.md` 中新增“半屏展示（摘要+查看全部按钮）”和“横向滚动（`scroll-view`）”两套标准列表溢出处理模板。规范了卡片内高度动态计算（`maxVisible`）和溢出监听流程。
- **自检及说明细化**：在 `SKILL.md` 中新增 5.0.2 节对高度预估与溢出处理的规范描述，同时更新组件自检清单（`SKILL.md` / `HALF_SCREEN.md`），确保模型生成时自动落实溢出处理。

### [0.1.17] - 2026-06-04

#### ✨ 新增

- **Skill 中间件**：新增 Koa 式洋葱模型的中间件机制（`wx.modelContext.createSkill(skillPath)` → `skill.use((ctx, next) => {})`），可用于统一登录态、统一上报和错误监听等场景，每个原子接口都会执行一遍。中间件 context 提供 `name` / `skillPath` / `arguments`（副本）三个属性
- `skill.registerAPI(name, handler)` 作为 `wx.modelContext.registerAPI` 的等效替代，与中间件配合使用
- 同步更新白名单（JSAPI_WHITELIST.md、SKILL.md C.1）和代码模板（CODE_TEMPLATES.md 新增 3.2 中间件模式）

### [0.1.16] - 2026-05-28

#### ✨ 新增

- **原子组件支持横向滚动**：`<scroll-view>` 加入支持的内置组件清单，**仅允许 `scroll-x="true"` 横向滚动**，**禁止 `scroll-y` 纵向滚动**（容器最大高度 `100vw` 不变）
- 同步更新：D 节支持/不支持组件清单、5.0.0 设计要点表格⑤布局原则（"禁横滚"→ "横向超长可用 `scroll-view scroll-x`"）、`STYLE_MIGRATION.md` 源样式迁移清单、`ATOMIC_COMPONENT_DESIGN.md` 横向滚动堆叠规则、`ATOMIC_COMPONENT_CSS.md` 容器约束描述、`COMPONENT_TEMPLATES.md` 内置组件支持清单

### [0.1.15] - 2026-05-27

#### ✨ 新增

- **wx API 白名单完整清单** 抽离到 `references/JSAPI_WHITELIST.md`（接口侧 / 组件侧 / 不可迁移三大表 + 判定规则），SKILL.md C 节只保留高频条目，长尾 API 按需查 reference
- 接口侧白名单补充：上传下载 `wx.uploadFile` / `wx.downloadFile`、文件 `wx.openDocument`、图片 `wx.saveImageToPhotosAlbum` / `wx.getImageInfo`、微信运动 `wx.getWeRunData`、发票 `wx.chooseInvoice` / `wx.chooseInvoiceTitle`、账号信息 `wx.getAccountInfoSync`
- 微信支付白名单补全 `wx.requestJointPayment` / `wx.openPublicServicePayment` 与 `openBusinessView` 的 `openPublicServicePayment` / `trafficInvestList` businessType
- 组件侧白名单新增：数据缓存全套（`getStorage` / `setStorage` 等）、`wx.openDocument`、`wx.getAccountInfoSync`、地图 `MapContext.*`（除 `openMapApp` 外的全部方法，通过 `this.createSelectorQuery().select('#mapId').context()` 获取）
- 关联页面 `relatedPage` 必须以 `/` 开头（绝对路径）的约束在 C.3 节明确化
- **半屏页面**（`viewCtx.openDetailPage` + 半屏内 `sendFollowUpMessage` 上行 + web-view h5 `WeixinJSBridge.invoke` 上行）：新增 `references/HALF_SCREEN.md` 专题（场景值 1433/1434、左上角关闭按钮适配、8 类禁用接口与组件清单），SKILL.md 新增 C.3.2 节简短说明。**默认不生成**，仅当业务确有"详情 / 用户补充信息"语义时按 reference 挂上
- **组件过期态精细过滤**：`wx.modelContext.expireAllCards()` 与 `viewCtx.expirePreviousCards()` 支持 `{ componentPaths?, match? }` 参数（`componentPaths` 用绝对路径过滤、`match: 'latest'` 只过期最近一张匹配卡）；同步更新 SKILL.md C.3.1、JSAPI_WHITELIST.md §1/§2、COMPONENT_TEMPLATES.md "卡片过期"节
- **多模态入参**：`inputSchema.properties.<field>` 支持 `"format": "image"`（类型为 `string`，运行时填本地图片路径），小程序 AI 输入框据此识别为多模态字段引导用户上传图片；SKILL.md 阶段 4.2 + CODE_TEMPLATES.md mcp.json 模板 同步示例

#### ♻️ 优化

- **SKILL.md 精简 ~23%**（727 → 557 行）：阶段 1/3/4/5 内部子节段落式合并，阶段 5.0.0/5.0/5.0.1 三个强制前置整合为单表格，硬性约束 D 节去除冗述
- 修正"武断目录硬编码"：明确原子接口路径 `apis/` 是约定（validator 兼容 `tools/services/` / `tools/`），原子组件路径 `components/<name>/index.{js,json,wxml,wxss}` 是强约束
- C.4 不可迁移 JSAPI 移除 `wx.saveImageToPhotosAlbum`（已纳入白名单）
- `setRelatedPage` 运行时示例从 SKILL.md 搬到 `references/CODE_TEMPLATES.md` 第四节

### [0.1.10] 及之前

历史版本变更未在 CHANGELOG 中维护，详见 git log。

---

## wxa-skills-validate

### [0.4.0] - 2026-12-21

> 与 `wxa-skills-generate` 0.4.0 配套。**原子组件已废弃**，校验不再覆盖组件与 render 截图闭环，验收只针对原子接口 execute。

#### 💥 破坏性变更

- **移除 8 条组件规则**：V003 WXML 组件白名单 / V005 CSS 禁止属性 / V006 CSS 禁止选择器 / V010 组件取值-接口返回一致性 / V011 setData-WXML 绑定一致性 / V012 组件四件套齐全 / V015 原子组件必须配置关联小程序页面 / V021 静态组件禁用网络请求与定时器。同步移除对应 checker 与 16 个组件专属 helper（`resolveComponentBase` / `findComponentDirs` / `extractWxmlBindings` / `extractSetDataFields` / `collectComponentModuleFiles` 等），`checkSingleRule` 去掉 `componentFile` 分支。`validate.mjs` 1696 → 1158 行
- **删除 `scripts/render.mjs`**（render 链路随组件废弃）；`scripts/lib.mjs` 删除 `callAgentRender` 及其 snapshot 拆解 helper
- **规则编号保留不回收**：V003 / V005 / V006 / V010 / V011 / V012 / V015 / V021 留空档（与既有 V004 一致），新增「已移除规则（组件相关）」表说明移除原因与历史报告识别方式
- **修复决策表删 T3 / T4 / T5 / T-relatedPage / T-dynamic**；`D 类：render 核对不通过` 整节删除；判别口诀由「T1~T6」调整为「T1/T2/T6」

#### ✨ 新增

- **V009 补 `outputSchema` / `page-link` 弱校验（全部 `warning`，不阻断 build）**：服务卡片由平台按 `structuredContent` 自动匹配，官方明确「可通过修改 `outputSchema` 定义来调整，这会影响服务卡匹配时选择的逻辑」；文本混排链接也依赖 `outputSchema` 抽取页面路径。**`outputSchema` 写错时真机 execute 完全看不出来**（`isError: false`、数据正常），只有平台匹配时才失效——属"静态能拦、运行时不报"。新增 6 项 warning：
  - `structuredContent` 无法静态确定（变量引用 / 工厂函数 / 展开运算符）→ 提示真机核对，**不再静默 pass**
  - 返回了 `structuredContent` 但未声明 `outputSchema` → 提示补上（官方建议填写；缺失时平台无匹配依据）
  - `page-link` 字段 `type` 非 `"string"` → 平台扫不到
  - `page-link` 字段缺必填的 `x-link-text-field`
  - `x-link-text-field` 指向不存在的同级字段（列出同级可用字段）
  - `x-link-text-field` 指向的字段非 `string` 类型
  - 新增 `collectPageLinkFields` 递归收集（只认 `object+properties` 与 `array+items`，`oneOf`/`anyOf`/`$ref` 不展开，与官方一致）
- **`T-wx-jsapi` 语义重写**：接口侧不可用 API（支付 / 选择器 / 扫码等）**不再是"错误"**——应由原子接口返回数据 + `handoff`，交互移到接力页；只有真不可迁移（`JSAPI_WHITELIST.md §3`）才按 D.7 处理。`C.1` 子类按 §2/§3 重新分流
- **闭环自检简化**：`structuredContent` 业务数据非空 + 未命中不可修复类/工具不稳定

#### 🐛 修复

- **V009 嵌套字段误报（假 error）**：`extractStructuredFields` 原先把数组项字段平铺到顶层，导致官方 4.3 的 `searchGoods` 示例（`pagePath` 在 `items.items` 内）报 `goodsId` / `name` / `price` / `pagePath` 四个假 error。现改为只取 `structuredContent` **顶层**键，用 `findMatchingBracket` + 新增 `collectTopLevelObjectKeys` 正确跳过嵌套对象/数组/字符串/注释/展开运算符
- **`extractStructuredFields` 返回值语义区分**：无法静态确定时返回 `null`（原返回空数组），避免与"未返回 `structuredContent` 的纯文本接口"混淆——后者仍正常 `pass`
- **`V001` 错误类型映射**：由已不存在的 `T5 合规性违规` 改为 `T1 命名/结构`
- **阶段 1 清单表述**：「按 T1~T9 分类修复」改为「按下方修复决策表的 T 类型分类修复」（T3/T4/T5 已随组件移除）

#### ♻️ 变更

- **阶段 4「execute 与 render」→「execute」**：删 4.2 render、4.3 五项核对；验收目标 / 执行清单 / 工作目录 / 回溯记录 / 终止条件 / 交付产物全部去掉组件与 render 维度
- **禁止动作新增**：禁止为通过校验而新增原子组件（`components/` / `_meta.ui.componentPath` / `mcp.json.components[]`）；发现产物含这些残留时提示用户移除
- **`VALIDATE_RULES.md` V009** 补「为什么重要」、顶层比对说明、warning 子项表、`page-link` 平台约束；并明确说明**不校验 `format` 拼写本身**（误写 `pagelink` 时该字段不会被识别为 page-link，本规则无从发现）
- **`CLI_AGENT_REFERENCE.md`**：删整个 render 章节并重新编号；1.3 补「真机核对 `outputSchema` 对齐」要求
- **`DELIVERY_TEMPLATE.md`**：删 render / 截图 / 组件树维度
- **剩余 12 条规则**：V001 V002 V007 V008 V009 V013 V014 V016 V017 V018 V019 V020

### [0.3.0] - 2026-09-04

> 与 `wxa-skills-generate` 0.3.0 配套，校验规则同步官方 2026-09-04 文档快照。

#### ✨ 新增

- **V015 原子组件必须配置关联小程序页面**（恢复）：`components[]` 中 `relatedPage` 必填、以 `/` 开头、去 query 后须存在于 `app.json` 的主包 `pages[]` 或分包 `root+page`；`components[].path` 与接口 `_meta.ui.componentPath` 严格相等。对应错误类型 T-relatedPage
- **V020 体积与数量上限**（项目级）：每个 skill 的 `SKILL.md` ≤16000 字节、`AGENTS.md` ≤10000、`page-meta.json` ≤8000、`agent.skills[]` ≤30 条。按 UTF-8 字节数（`Buffer.byteLength`）计算而非字符数；`instruction` / `pageMetadata` 未配置时整项跳过，配置了但文件读不到则报 error；`page-meta.json` 额外做 JSON 可解析校验。对应错误类型 T-limits
- **V021 静态原子组件禁用网络请求与定时器**：扫描组件 `index.js` 中的 `wx.request` / `wx.cloud` / `setTimeout` / `setInterval`，已声明 `permissions["scope.dynamic"]` 的组件跳过。这类调用不报错只静默失效，故在静态阶段拦下。对应错误类型 T-dynamic

#### ♻️ 变更

- **V003 WXML 白名单**：新增 `collapsible-view` 为允许组件（此前官方支持的写法会被误判为违规）；新增 `image` 非 png/jpg 格式检测；新增非 tap 事件检测（`bindtouchstart` / `bindlongpress` / `bindinput` / `bindchange` 等，`bind:` 写法一并覆盖）
- **V005 CSS 禁止属性按官方表收紧**：`transition` / `animation` / `@keyframes` 从"仅允许 opacity/transform"改为**全部禁用**；新增禁用 `overflow` / `overflow-x` / `overflow-y`、`-webkit-line-clamp`、`-webkit-box-orient`、`display: -webkit-box`、`gap` / `row-gap` / `column-gap`、`cursor`
- **`VALIDATE_RULES.md` 补齐 V013 章节**：此前 `SKILL.md` 的修复决策表引用了 V013（mcp.json 体积限制），但规则文档缺该章节，目录从 V012 直接跳到 V014。现补全（含 24000 上限、去 `outputSchema` 计算方式、90% 预警、典型修复）
- **依赖与前置条件补充**：明确要求开发者工具**服务端口必须开启**（设置 → 安全设置）、调试基础库 ≥3.16.2、AppID 已申请通过「开发模式」、运行中可能弹授权窗需手动授权
- **D 类修复指引同步**：裁剪修复从 `-webkit-line-clamp` + 根节点 `overflow: hidden` 改为 `-wx-line-clamp` + 根节点不写 `overflow`；数据超量可使用 `collapsible-view`。`CLI_AGENT_REFERENCE.md` 第 2.3 节核对项 ⑤ 同步

> 阶段 4（execute / render）流程本次未改动。

### [0.2.2] - 2026-07-22

#### ✨ 新增

- **新增 V019 校验 - 敏感接口初筛待模型判断**：两阶段判定——脚本初筛（`matchKeyword` 扫 mcp.json name/description 命中 `DESTRUCTIVE_KEYWORDS`，产候选写入 `cli-agent-run/destructive-manifest.json`，`destructive:null` 待判断，error 级阻断 build）+ 模型判断（编辑 manifest 填 `destructive:true`/`false` + `destructiveReason`，重跑 V019 保留判断、无 null 则 pass）。脚本负责不漏（关键词初筛），模型负责不误伤（语义判断）。同步更新 `references/VALIDATE_RULES.md`（V019 节 + 目录 + 映射表）、`SKILL.md`（阶段 3 第 1 步 + 阶段 4 硬约束 + 修复决策表新增 T-destructive 类型）

#### ♻️ 变更

- **敏感接口拦截架构**：`execute.mjs` 的 `isDestructiveApi`（`lib.mjs`）改为优先读 `cli-agent-run/destructive-manifest.json`（V019 产物）：`destructive=true` 拦截 / `false` 放行 / `null` 拦截（待判断，安全第一）/ 接口不在 manifest 放行（V019 已扫过不命中）；manifest 不存在时回退关键词判定。`_meta.destructive` 从 mcp.json 移除（最终产物纯净），生成阶段 destructive 标记改落 `probe/plan.json`（probe 跳过用）。`DESTRUCTIVE_KEYWORDS` 精简——移除资金流出类，统一格式去下划线后缀，新增"移出"/"取消"。`execute --confirm-destructive` 放行机制不变
- **规则范围 V001~V018 → V001~V019**
- **V018 适配 handoff.query string 类型**：因 `handoff.query` 从对象改为 string，V018 校验从"提取对象 key 集合"改为"解析 string 参数名集合"；跳过条件（空 string `''` 或无参数名）、典型 fail/修复示例（`query: 'matchId=' + params.matchId`）、映射表描述同步更新

### [0.2.1] - 2026-07-17

#### ✨ 新增

- **新增 V018 校验 - handoff query 参数名一致性**：校验 `apis/<name>.js` 中 `handoff.query` 的 key 是否在接力页 `<pagePath>.js` 的 `onLoad` 中被引用（`.key` 或 `['key']` 形式）。不匹配时报 error，提示读接力页 onLoad 确认实际参数名后修正。同步更新 `references/VALIDATE_RULES.md` 与 `SKILL.md`（规则范围 V001~V018、错误类型表新增 T-handoff-query）
- **E 类失败（execute success 但业务数据为空）**：新增第 5 种失败类型——`status === "ok"` 且 `isError !== true` 但 `structuredContent` 为空列表/空对象/`total: 0`/只有 `error` 字段时，**不能直接判通过**。5 步排查流程：① 读 `[ai-mode]` 日志确认实际请求 ② 读主包源码定位真实请求 ③ 对比主包与 `apis/<name>.js` 的 URL/method/参数名/鉴权头 ④ 鉴权排查（`ensureLogin` 等是否补齐） ⑤ 修正后重跑；确认请求与主包完全一致时允许带声明通过（疑似环境无数据）。同步更新 `references/CLI_AGENT_REFERENCE.md` E 类排查流程
- **有参接口"先无参后有参"执行策略**：阶段 3 构建执行计划时按入参依赖做拓扑排序——无参接口（`inputSchema.properties` 为空或无 `required`）最先批量 execute，其 `structuredContent` 入数据池后，有参接口再从池中取参数值 execute。禁止在有数据池可用时直接用默认值测试有参接口

#### ♻️ 变更

- **不可修复类细化**：原"AppID 无小程序 AI 的开发模式权限"扩展为"环境 / 权限问题（非代码错误）"，按 `_meta.diagnosis.type` 区分两种——`miniprogram_not_runnable`（`agent compile mode is disabled`，主包/分包运行时白屏，按 hint 逐条排查 app.js 报错/regeneratorRuntime/appid/cloud init）与 `agent_env_unreachable`（websocket 超时 + AppID 获取失败，多种可能不可直接归因为无权限）。须把 hint 原样转述给用户，不得笼统断言"无权限"
- **验收目标加硬门闩**：明确"静态/编译通过 ≠ 验收通过"——须真机 execute + render 5 项核对；execute 未跑成时不得判通过、不产出 `DELIVERY.md`
- **空结果排查独立成段**：从 A 类失败中拆出"success 但空数据"场景，避免被误判为 A 类弱失败直接放行
- **`diagnosis === null` 分类辨析**：diagnosis 为 null 只是"脚本无法把握"，不是"一定是工具问题"——按 error/consoleMessages 特征具体分类（超时掉线→工具不稳定；参数错→A 类；storage 空→B 类；网络/JS 异常→C 类；ok+空数据→E 类），禁止把 A/B/C/E 类业务错误伪装成"工具不稳定"逃避修复
- **删除对生成产物的依赖**：空结果排查和 E 类排查中删除对 `.ai-mode-skills/` 产物（interface-spec / merged-result / auth-spec）的引用，统一为"读主包源码"——validate 可用于校验非 generate 生成的 skills/

### [0.2.0] - 2026-07-02

#### 🗑️ 移除

- **移除 V015（原"原子组件必须配置关联小程序页面"）**：`relatedPage` / `setRelatedPage` 已废弃并从规范中移除，进小程序统一走 handoff（V017），故删除 V015 规则（`validate.mjs` 规则注册 / 分发 / 校验函数 + `references/VALIDATE_RULES.md` 章节 / TOC / 映射表）。校验时不再检查 `relatedPage`。

#### ✨ 新增

- **新增 V017 校验 - handoff 接力页 pagePath**：对声明了 `_meta.ui.pagePath` 的接口校验 pagePath 非空、以 `/` 开头、不含 query、且页面存在于 `app.json` 主包 `pages[]` ∪ 分包 `root+pages`（读不到 app.json 时跳过页面存在性）；另含 warning 子项——声明了 pagePath 但实现文件未返回 `handoff` 时提示补齐。同步更新 `references/VALIDATE_RULES.md` 与 `SKILL.md`（规则范围、错误类型表新增 T-handoff）。

### [0.1.17] - 2026-06-04

#### ✨ 新增

- **validate**：新增 V016 校验 - app.json agent.skills[].description 必须存在且非空

#### 🐛 修复

- **AppID 无小程序 AI 的开发模式权限诊断**：修复 AppID 无小程序 AI 的开发模式权限时循环重试卡住的问题。新增 `_meta.diagnosis` 自动诊断机制，在 execute/render 产物中标记不可修复的环境问题（`appid_no_agent_permission`），并立即停止执行，不再进入源码修复流程
- **加强小程序 AI 自动执行的流程指引**：明确在修复流程前检查 `_meta.diagnosis`，命中不可修复类则直接终止
- 清理废弃注释

### [0.1.16] - 2026-05-28

#### ✨ 新增

- **V003 WXML 组件白名单升级**：`<scroll-view>` 加入允许列表；新增 2 条规则：
  - `<scroll-view>` 必须显式声明 `scroll-x`（仅支持横向滚动）
  - `<scroll-view scroll-y="true">` 不允许（不支持纵向滚动）
- 同步更新 `references/VALIDATE_RULES.md` 中 V003 描述与典型修复

### [0.1.15] - 2026-05-27

#### ✨ 新增

- **支持子包页面校验**：`mcp.json.components[].relatedPage` 现在可以指向子包下的页面（`subPackages[*].root` + `pages[*]` 拼接的路径），不再仅限主包 `app.json.pages[]`
- **`relatedPage` 路径校验加严**：必须以 `/` 开头（绝对路径），去掉前导 `/` 后必须是项目实际存在的页面（主包 `pages[]` 或子包 `subPackages[*]` 拼接），业务上无对应页面时兜底 `/<app.json.pages[0]>`

#### 📝 文档

- 同步更新 `references/VALIDATE_RULES.md` 中 `relatedPage` 校验规则的描述
- T-wx-jsapi 排错路径补充指向 `wxa-skills-generate/references/JSAPI_WHITELIST.md` 完整白名单

### [0.1.8] 及之前

历史版本变更未在 CHANGELOG 中维护，详见 git log。
