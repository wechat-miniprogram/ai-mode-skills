# validate.mjs 内置规则详解

> 本文件列出 `scripts/validate.mjs` 内置的所有校验规则。当 `validate-report.json` 中出现未知的 `id` 时按本文定位。
>
> 自定义规则通过 `--rules <path>` 合并（相同 id 覆盖内置）。
>
> **规则编号稳定、不回收**：编号一经使用即固定，废弃规则直接留空、不重排后续编号，以保证 `validate-report.json` 的 id、`--rules` 覆盖与历史引用不错位。
>
> **原子组件已废弃**：组件相关规则（V003 / V005 / V006 / V010 / V011 / V012 / V015 / V021）已全部移除，产物只校验原子接口 + handoff 接力页。

---

## 目录

- [单文件规则（regex 扫描）](#单文件规则regex-扫描)
  - [V001 禁止依赖主包](#v001-禁止依赖主包)
- [跨文件规则](#跨文件规则)
  - [V002 已注册接口必须为 async function](#v002-已注册接口必须为-async-function)
  - [V007 定义-注册一致性](#v007-定义-注册一致性)
  - [V008 注册-实现一致性](#v008-注册-实现一致性)
  - [V009 接口返回值-outputSchema 一致性](#v009-接口返回值-outputschema-一致性)
  - [V013 mcp.json 体积限制](#v013-mcpjson-体积限制)
  - [V014 SKILL.md 必须存在且文件名严格大写](#v014-skillmd-必须存在且文件名严格大写)
  - [V016 app.json 的 agent.skills[].description 必须存在且非空](#v016-appjson-的-agentskillsdescription-必须存在且非空)
  - [V017 handoff 接力页 pagePath 校验](#v017-handoff-接力页-pagepath-校验)
  - [V018 handoff query 参数名与接力页 onLoad 一致性](#v018-handoff-query-参数名与接力页-onload-一致性)
  - [V019 敏感接口初筛待模型判断](#v019-敏感接口初筛待模型判断)
  - [V020 体积与数量上限](#v020-体积与数量上限)
- [已移除规则（组件相关）](#已移除规则组件相关)
- [规则与错误类型映射](#规则与错误类型映射)

---

## 单文件规则（regex 扫描）

### V001 禁止依赖主包

- **阶段**：`registration`，**级别**：`error`，**目标**：`**/*.js`
- **字面量禁用**：`getApp()`、`import ... from '@/...'`（命中即报错）
- **越界检查**（`require/import` 中以 `.` 开头的相对路径）：以 `app.json` 的 `subPackages[].root` 作为边界
  - 落在分包根子树内 → ✅ 合法（**含分包根下 `_shared/` 等公共目录**）
  - 落到分包根之外 → ❌ "超出 skill 分包边界"
  - 落入兄弟 skill 私有子树 → ❌ "落入另一个 skill 的私有目录"
- **典型修复**：跨 skill 复用工具 → 抽到 `skills/_shared/`，用 `require('../../_shared/xxx')`；越界相对路径 → 把目标模块挪入分包，或改为入参/JSAPI

---

## 跨文件规则

### V002 已注册接口必须为 async function

- **阶段**：`registration`
- **级别**：`error`
- **类型**：跨文件校验（基于 `mcp.json` 的注册列表）
- **目标**：仅 `mcp.json` 中 `apis[].name` 对应的实现文件（在 `apis/` / `tools/services/` / `tools/` 下按同名 `.js` 解析）

规则会读取 `mcp.json` 列出的 API 名称，对每个已注册接口，校验其实现文件内是否存在以下任一形态：

- `async function <name>(...)`
- `const <name> = async (...) => ...` / `let` / `var`
- `<name> = async ...`（如 `module.exports.<name>`）
- `{ <name>: async (...) => ... }`
- `{ async <name>(...) { } }`

`apis/` 目录下未被 `mcp.json` 注册的工具函数**不会**被检查，避免对辅助模块的误判。

**典型修复**：把注册接口改为 `async function` 或 `async () => {}`；若目标函数只是工具函数，请将其移到同级 `utils/` 目录并在 `mcp.json` 中取消其注册。

### V007 定义-注册一致性

- **阶段**：`registration`
- **级别**：`error`

比对 `<skill>/mcp.json` 的 `apis[].name` 与 `<skill>/index.js` 中的 `wx.modelContext.registerAPI('name', fn)`。

**典型 fail**：

- `mcp.json` 定义了 `searchItems`，但 `index.js` 未注册 → 补 `wx.modelContext.registerAPI('searchItems', searchItems)`
- `index.js` 注册了 `searchItems`，但 `mcp.json` 未定义 → 在 `mcp.json` 中补 `apis[]` 条目

### V008 注册-实现一致性

- **阶段**：`registration`
- **级别**：`error`

比对 `index.js` 的 `require('./apis/xxx')` 与实际 `apis/xxx.js` 文件是否存在。

**典型 fail**：`require('./apis/searchItems')` 但 `apis/searchItems.js` 文件不存在 → 创建该文件。

### V009 接口返回值-outputSchema 一致性

- **阶段**：`output`
- **级别**：`error`（另含 `warning` 子项）

比对 `apis/<name>.js` 中 `structuredContent: { ... }` 字面量的**顶层**字段名与 `mcp.json` 中 `outputSchema.properties` 的字段名。

> **为什么重要**：服务卡片由平台按 `structuredContent` 自动匹配生成，官方明确「可通过修改 `outputSchema` 定义来调整，这会影响服务卡匹配时选择的逻辑」；文本混排链接（`format: "page-link"`）也依赖 `outputSchema` 抽取页面路径。`outputSchema` 写错时**真机 execute 看不出来**（`isError: false`、数据正常），只有平台匹配时才失效——属"静态能拦、运行时不报"。

**典型 fail**（`error`，阻断 build）：

- 接口返回了 `{ items: [] }`，但 outputSchema 未声明 `items` → 在 `mcp.json` 的 `outputSchema.properties` 补 `items`
- `outputSchema.required` 声明了 `items`，但接口未返回 → 在 `structuredContent` 补 `items`

> **只比对顶层字段**：数组项内的字段（如 `items[].goodsId`）对应 `outputSchema` 的 `items.items.properties`，**不平铺到顶层**——平铺会对官方 `page-link` 示例（`pagePath` 在 `items.items` 内）产生假 error。

**warning 子项**（不阻断 build，但建议修复）：

| 情况 | 说明 | 修复 |
|------|------|------|
| **`structuredContent` 无法静态确定** | 变量引用（`structuredContent: data`）/ 工厂函数（`successResult(msg, {...})`）/ 展开运算符 → 静态提取不到字段，不再静默 pass | 真机 execute 后人工核对实际字段与 `outputSchema` 是否对齐 |
| **返回了 `structuredContent` 但未声明 `outputSchema`** | 官方建议填写；缺失时平台无服务卡片匹配依据 | 在 `mcp.json` 该接口补 `outputSchema.properties` |
| **`page-link` 字段 `type` 不是 `"string"`** | 叶子字段必须 `string`，否则平台扫不到 | 把该字段 `type` 改为 `"string"` |
| **`page-link` 字段缺 `x-link-text-field`** | 该键必填，用作蓝链里的「描述」 | 补 `"x-link-text-field": "<同级描述字段名>"` |
| **`x-link-text-field` 指向不存在的同级字段** | 必须与路径字段在同一对象上，不能跨层级 | 改为同对象上实际会返回的 string 字段名 |
| **`x-link-text-field` 指向的字段不是 `string`** | 蓝链描述取不到文本 | 换一个 string 类型的同级字段 |

**`page-link` 平台约束**（供核对参考）：`format` 须精确写成 `page-link`（不是 `pagelink` / `pageLink`）；只认 `type: object` + `properties` 与 `type: array` + `items` 两种结构（`oneOf` / `anyOf` / `$ref` 不展开）；字段名任意、**以 `format` 为准**；填页面路径（可带 query / hash），不要填 HTTPS 链接；空字符串 / 缺字段会跳过，相同 path 去重，单次结果最多抽 20 条；`isError: true` 时整个 `structuredContent` 被忽略、不抽链接。

> 本规则只校验 `format: "page-link"` 已声明字段的**结构正确性**（`type` / `x-link-text-field` / 同级字段存在性）。**不校验 `format` 拼写本身**（如误写 `pagelink`）——拼错时该字段不会被识别为 page-link，本规则无从发现；生成侧按 `CODE_TEMPLATES.md` 第四节规范书写。

### V013 mcp.json 体积限制

- **阶段**：`registration`，**级别**：`error`（另含 `warning` 子项）

平台对 `mcp.json` 有 **24000 字符**的硬上限，超出会在预览 / 上传时被拒绝。**计算时会先去掉所有 `apis[].outputSchema` 字段**再序列化，因此 `outputSchema` 写得详细不占额度，`description` / `title` / `inputSchema` 才占。

**检查项**：
- 去掉 `outputSchema` 后的 JSON 长度 > 24000 → error
- 长度 ≥ 上限的 90%（21600）→ warning（提前预警，可带着进入下一阶段）
- JSON 解析失败 → error

**典型修复**：压缩 `description` / `inputSchema.properties[].description` 的描述文字；接口多到难以精简时按职责把一个 skill 拆成多个 skill 分包。**不要把示例、枚举值硬塞进 `outputSchema` 来规避统计**——那样虽然不计入长度，但会让模型拿到错误的返回结构描述。

### V014 SKILL.md 必须存在且文件名严格大写

- **阶段**：`registration`，**级别**：`error`

每个 skill 目录必须存在文件名**严格为** `SKILL.md` 的文件。`skill.md` / `Skill.md` 等大小写变体一律 fail（macOS / Windows 的默认文件系统通常不区分大小写，本地编辑容易绕过检查，但 Linux / CI / 后台严格区分）。

**典型修复**：把文件重命名为 `SKILL.md`。在默认不区分大小写的系统上直接改大小写可能"改了等于没改"，可先改成临时名再改回：终端执行 `mv skill.md tmp && mv tmp SKILL.md`（用 git 管理时也可 `git mv skill.md SKILL.md`）。文件不存在则按 wxa-skills-generate `references/CODE_TEMPLATES.md` 第五节模板新建。

### V016 app.json 的 agent.skills[].description 必须存在且非空

- **阶段**：`registration`，**级别**：`error`
- **类型**：项目级校验（仅执行一次，不按 skill 目录循环）

每个 `app.json` 中 `agent.skills[]` 的条目必须包含**非空的 `description` 字段**。这是后台的硬性要求，若缺失将导致 skill 无法正常注册。

**检查项**：
- `agent.skills[]` 数组存在且非空
- 每个条目中 `description` 字段存在，且 `trim()` 后非空

**典型 fail**：
- `agent.skills` 条目只有 `{ "path": "skills/xxx" }`，缺少 `description`
- `{ "name": "xxx", "path": "skills/xxx", "description": "" }` — `description` 为空字符串

**典型修复**：在 `app.json` 的 `agent.skills` 中为每个条目补上非空的 `description`，如：`{ "name": "xxx", "description": "该 skill 的业务描述", "path": "skills/xxx" }`。

---

### V017 handoff 接力页 pagePath 校验

- **阶段**：`registration`，**级别**：`error`（另含 `warning` 子项）

进小程序场景下，原子接口通过 `_meta.ui.pagePath` 声明"用户点卡片后进入的接力业务页"，并在返回值顶层的 `handoff` 中传递 query / payload。本规则对**声明了 `_meta.ui.pagePath` 的接口**校验（未声明则跳过，`pagePath` 按需）：

1. `pagePath` **非空**（trim 后非空字符串）；
2. **必须以 `/` 开头**（绝对路径）；
3. **不应带 query**（`?`）——query 由返回值 `handoff.query` 传递，`pagePath` 只写页面路径；
4. 去掉前导 `/` 后，**存在于项目 `app.json` 的可路由页面集合**中（主包 `pages[]` ∪ 所有分包 `subPackages[]` / `subpackages[]` 的 `root + '/' + page`）。读不到 `app.json` 时跳过第 4 条。

**warning 子项**：声明了 `pagePath` 但该接口实现文件（`apis/` / `tools/services/` / `tools/` 下同名 `.js`）中**未出现 `handoff`** 时，提示补返回值——用户点卡片进接力页会缺少 query / payload 传递。

**典型修复**：
- `pagePath` 带 query（如 `/pages/drug/detail?id=1`）→ 改为 `"/pages/drug/detail"`，把 `id=1` 放到返回值 `handoff.query`
- `pagePath` 不以 `/` 开头 → 补前导 `/`
- 页面不存在 → 改为 `app.json` 中真实页面
- 实现未返回 `handoff` → 在返回值顶层增加 `handoff: { query, payload? }`（详见 wxa-skills-generate `SKILL.md` D.6）

> **接口侧不可用 API 的能力**（支付 / 选择器 / 扫码 / 原生面板等）应通过 handoff 交接给接力页实现，这类接口必须配 `pagePath` + 返回 `handoff`（见 wxa-skills-generate `SKILL.md` D.1 末段 / D.6 / D.9）。

---

### V018 handoff query 参数名与接力页 onLoad 一致性

- **阶段**：`registration`，**级别**：`error`

对声明了 `_meta.ui.pagePath` 且返回值 `handoff.query` 含**非空参数名** 的接口，读取接力页 JS 文件，检查 `handoff.query` 的每个参数名是否在其中作为属性被引用。

**背景**：handoff 的 `query`（string，如 `'drugId=xxx'`）会被框架原样注入接力页 `onLoad(query)` 与 `wx.onAgentHandoff` 回调。如果 `handoff.query` 的参数名与页面实际读取的参数名不一致（如 handoff 传 `matchId` 但页面读 `uni_id`），用户点卡片进接力页时 handoff 意图丢失——页面拿不到预期参数，展示错误内容或空白。

**检查项**：

1. 从接口实现文件中提取 `handoff.query` 的 string 值，解析出参数名集合（空 string `''` → 跳过）
2. 读取 `<projectRoot>/<pagePath>.js`（接力页 JS）
3. 在接力页 JS 中搜索 `.<key>` 或 `['<key>']` 模式（不依赖 onLoad 参数名：key 不作为属性出现即说明页面未消费）
4. 若**全部** key 均未被引用 → error（参数名不匹配或页面忽略 handoff query）
5. 若**至少一个** key 被引用 → pass（页面可能只消费部分参数）

**跳过条件**（不报 error，输出 pass）：

- 接口无 `pagePath`（V017 管）
- `handoff.query` 为空 string `''` 或无参数名（无参接力）
- 接力页 JS 文件不存在（V017 管页面存在性）
- `handoff.query` 不是 string 字面量（如变量引用，无法静态提取参数名）

**典型 fail**：

- `searchPlayers` 返回 `handoff: { query: 'matchId=' + params.matchId }`，接力页 `uni_match.js` 的 `onLoad: function(t)` 读取 `t.uni_id`——`t.matchId` 未出现在文件中 → error
- `viewMatchScorecard` 返回 `handoff: { query: `matchId=${params.matchId}` }`，接力页 `ScoreCard.js` 的 `onLoad: function(a)` 完全不读 query——`a.matchId` 未出现在文件中 → error

**典型修复**：读接力页 `onLoad` 确认其读取的参数名，将 `apis/<name>.js` 中 `handoff.query` 的参数名改为页面实际读取的名称。例如 `handoff: { query: 'matchId=' + params.matchId }` → `handoff: { query: 'uni_id=' + params.matchId }`（当页面读 `t.uni_id` 时）

---

### V019 敏感接口初筛待模型判断

- **阶段**：`registration`，**级别**：`error`
- **类型**：项目级校验（仅执行一次，不按 skill 目录循环）

会产生**不可逆副作用**的敏感接口（注销/删除/解绑/解散/踢出/退出等）在 execute 阶段默认拒绝执行。本规则做**两阶段判定**：脚本初筛 + 模型判断。

**脚本初筛**（`checkV019` 自动）：扫描所有 `mcp.json`，把 `name`/`description` 命中 `DESTRUCTIVE_KEYWORDS` 的接口写入 `cli-agent-run/destructive-manifest.json`，每个候选 `destructive: null`（待判断）。有 `null` → 报 **error**（阻断 build），逼模型判断。

**模型判断**（人工/模型编辑 manifest）：逐个候选填 `destructive` 为 `true`（真敏感，execute 跳过）或 `false`（误判，execute 放行）+ `destructiveReason`。填完重跑 validate，V019 读 manifest 保留已有判断、检查无 `null` → pass。

**关键词清单**（定义于 `scripts/lib.mjs` 的 `DESTRUCTIVE_KEYWORDS`）：
[
  "logoff", "logout", "注销", "销户", "close",
  "cancel", "delete", "删除", "remove", "移除", "移出", "取消", "清空", "clear",
  "unbind", "解绑", "unsubscribe", "退订",
  "dissolve", "解散", "kick", "踢出", "quit", "exit", "退出",
]

**manifest 结构**：

```jsonc
{
  "generatedAt": "2026-07-22T...Z",
  "project": "<abs-path>",
  "apis": [
    {
      "skill": "demo", "apiName": "deleteAccount",
      "hitKeyword": "delete", "hitField": "name",
      "destructive": null,          // null=待判断(脚本初筛) / true=真敏感 / false=误判(模型填)
      "destructiveReason": ""       // 模型填的判断理由
    }
  ]
}
```

**execute 如何读 manifest**（`isDestructiveApi`）：manifest 存在时以 manifest 为准（不回退关键词）：`destructive=true` → exit 3 拒绝；`destructive=false` → 放行；`destructive=null` → 拒绝（待判断，安全第一）；接口不在 manifest → 放行（V019 已扫过，不命中关键词）。manifest 不存在时回退关键词判定。

**典型流程**：

1. 首次跑 validate → V019 初筛，`deleteAccount`/`getDeletedOrders` 命中 `delete`，manifest 落盘 `destructive:null`，报 error
2. 模型编辑 manifest：`deleteAccount` → `destructive:true`+"注销账号不可逆"；`getDeletedOrders` → `destructive:false`+"只读查询"
3. 重跑 validate → V019 保留判断，无 null → pass；execute 时 `deleteAccount` 拦截、`getDeletedOrders` 放行

**典型修复**：编辑 `cli-agent-run/destructive-manifest.json`，将 `destructive:null` 填为 `true`+`destructiveReason`（真敏感）或 `false`+`destructiveReason`（误判如只读查询）。

> **设计说明**：脚本只做关键词初筛（不漏），模型做语义判断（不误伤）。`_meta.destructive` 不放 `mcp.json`（最终产物纯净）；生成阶段 destructive 标记写 `probe/plan.json`（probe 跳过用）；校验阶段 V019 初筛 + 模型判断落盘 manifest，execute 读 manifest。`validate` 不依赖 `.ai-mode-skills/`，保持独立性。

---

### V020 体积与数量上限

- **阶段**：`registration`，**级别**：`error`
- **类型**：项目级校验（仅执行一次，不按 skill 目录循环）

平台对配置文件大小和 SKILL 数量有硬上限，超出会在预览 / 上传时被拒绝。**按 UTF-8 字节数计算**（中文一个字约 3 字节，不是字符数）。

| 检查对象 | 上限 | 来源 |
|---|---|---|
| 每个 skill 的 `SKILL.md` | 16000 字节 | 遍历所有 skill 分包目录 |
| `AGENTS.md`（全局提示词） | 10000 字节 | `app.json` 的 `agent.instruction` 指向的文件 |
| `page-meta.json`（页面元数据） | 8000 字节 | `app.json` 的 `agent.pageMetadata` 指向的文件 |
| `agent.skills[]` 条目数 | 30 | `app.json` |

**跳过条件**：`agent.instruction` / `agent.pageMetadata` 未配置时，对应检查整项跳过（两者都是可选配置）。配置了但文件读不到 → error（配置与文件不一致）。`page-meta.json` 额外做一次 JSON 可解析校验。

`mcp.json` 的 24000 上限由 V013 单独负责，不在本规则内重复。

**典型修复**：

- `SKILL.md` 超限 → 精简为 5 节结构（能力域定位 / 触发场景 / 不适用范围 / 前置条件 / 使用顺序），把接口契约挪回 `mcp.json`。注意 `SKILL.md` 只支持单文件，**不能拆成多个 md 引用**
- `AGENTS.md` 超限 → 只保留跨 skill 的全局信息（服务边界、skill 之间怎么选、回答风格），单个 skill 的路由说明回各自 `SKILL.md`
- `page-meta.json` 超限 → 只保留真正需要"账号卡片"引导的页面；接口已能返回页面路径的场景改用 `outputSchema` 的 `format: "page-link"`
- SKILL 数量超 30 → 合并职责相近的 skill

---

## 已移除规则（组件相关）

> 以下编号随**原子组件废弃**一并移除，编号保留不回收。若历史 `validate-report.json` 中出现这些 id，说明产物是旧版本生成的组件形态——提示用户移除 `components/` 目录、`_meta.ui.componentPath` 与 `mcp.json.components[]`，改用 handoff 接力页。

| 规则 id | 原名称 | 移除原因 |
|---------|--------|---------|
| V003 | WXML 组件白名单 | 组件已废弃，不再校验 WXML 标签 / 事件 / 图片格式 |
| V005 | CSS 禁止属性 | 组件已废弃，不再校验 WXSS 属性支持范围 |
| V006 | CSS 禁止选择器 | 组件已废弃，不再校验 WXSS 选择器 |
| V010 | 组件取值-接口返回一致性 | 组件已废弃，不再校验 `result.structuredContent.xxx` |
| V011 | setData-WXML 绑定一致性 | 组件已废弃，不再校验 `setData` 与 WXML 绑定 |
| V012 | 原子接口若关联原子组件则需文件齐全 | 组件已废弃，不再要求 `.js` / `.json` / `.wxml` / `.wxss` 四件套 |
| V015 | 原子组件必须配置关联小程序页面 | 组件已废弃，不再校验 `components[].relatedPage` |
| V021 | 静态原子组件禁用网络请求与定时器 | 组件已废弃，不再校验 `scope.dynamic` 与组件内云开发 |

> 另有 V004 历史上即为空档。

---

## 规则与错误类型映射

| 规则 id | 错误类型（SKILL.md 中的分类） | 典型修复路径 |
|---------|------------------------------|-------------|
| V001 | T1 命名/结构 | 去除主包依赖，数据通过入参传入 |
| V002 | T1 命名/结构 | 函数头补 `async` |
| V007 | T6 注册缺失 | 补 `registerAPI` 或在 `mcp.json` 补 `apis[]` |
| V008 | T6 注册缺失 | 创建缺失的 `apis/<name>.js` |
| V009 | T2 Schema 不一致（error）/ T2-schema 弱提示（warning） | error：对齐 `structuredContent` 顶层字段与 `outputSchema`；warning：无法静态确定时真机核对、缺 `outputSchema` 时补上、`page-link` 字段结构有误时修正 |
| V013 | T-mcp-size | 压缩 description/inputSchema 描述文字，或按职责拆分 skill 分包 |
| V014 | T1 命名/结构 | `SKILL.md` 文件名严格大写 |
| V016 | T-skill-description skill 描述缺失 | 在 `app.json` 的 `agent.skills[]` 中为该条目补 `description` 字段 |
| V017 | T-handoff 接力页配置错误 | 修正 `_meta.ui.pagePath`（以 `/` 开头、不含 query、页面真实存在）；补返回值 `handoff` |
| V018 | T-handoff-query handoff query 参数名不匹配 | 读接力页 onLoad 确认参数名，将 handoff.query 的参数名改为页面实际读取的名称 |
| V019 | T-destructive | 编辑 manifest 填 `destructive=true`（真敏感）/`false`（误判）+ `destructiveReason` |
| V020 | T-limits 体积/数量超限 | 精简 `SKILL.md` / `AGENTS.md` / `page-meta.json`，或合并 skill |

---

## 自定义规则

通过 `--rules <path>` 合并自定义规则 JSON：

```json
{
  "rules": [
    {
      "id": "V100",
      "name": "自定义规则示例",
      "stage": "registration",
      "level": "warning",
      "type": "regex_absent",
      "targets": ["*/apis/*.js", "*/utils/*.js"],
      "patterns": [
        { "regex": "console\\.log", "message": "生产代码不应有 console.log" }
      ]
    }
  ],
  "crossFileRules": []
}
```

相同 `id` 会覆盖内置规则。
