# CLI `agent` 命令使用参考

> 真机闭环（阶段 4）必读：脚本怎么用 → 产物长什么样 → 读完产物下一步做什么。
>
> **原子组件已废弃**：本文件不再包含 render / 截图 / 5 项核对内容。产物只校验原子接口 execute。

## 目录

- [0. 前置条件](#0-前置条件)
- [1. execute — 调用原子接口](#1-execute--调用原子接口)
  - [1.1 用法](#11-用法)
  - [1.2 产物结构](#12-产物结构)
  - [1.3 通过判据](#13-通过判据)
  - [1.4 读完产物后做什么](#14-读完产物后做什么)
- [2. 产物速查表](#2-产物速查表)
- [3. 依赖顺序 + 失败回溯](#3-依赖顺序--失败回溯)

---

## 0. 前置条件

| 项 | 要求 |
|---|---|
| 微信开发者工具 CLI | macOS 默认 `/Applications/wechatwebdevtools.app/Contents/MacOS/cli`；确认可执行：`<DEVTOOLS_APP_PATH>/Contents/MacOS/cli -h` |
| `project.config.json` | 含 `appid`；若配 `miniprogramRoot` 必须正确 |
| `app.json` | 含 `agent.skills[].path` |
| skill 目录 | 含 `mcp.json` + `SKILL.md` |

所有网络通信、端口、WebSocket 协议等细节都被 `execute.mjs` 封装，调用方无需关心。

---

## 1. execute — 调用原子接口

### 1.1 用法

```bash
node <skill-dir>/scripts/execute.mjs \
  --project <PROJECT_PATH> \
  --name <api-name> \
  [--args '{"query":"..."}'] \
  [--skill <skill-name-or-path>] \
  [--auto-port <AUTO_PORT>] \
  [--timeout <ms>] \
  --output ./cli-agent-run/execute-result.<name>.json
```

`execute.mjs` **仅支持** `--project / --name / --args / --output / --skill / --auto-port / --cli-path / --timeout / --confirm-destructive / --help`。
toolCallId / sessionId / auto 相关票据由 CLI 内部自动处理，脚本既不接受也不下发。

### 1.2 产物结构

`execute-result.<name>.json`：

```json
{
  "command": "execute",
  "status": "ok",
  "params": {
    "name": "<API_NAME>",
    "arguments": { "query": "..." },
    "toolCallId": "<TOOL_CALL_ID>",
    "subpackage": "<SKILL_SUBPACKAGE_ROOT>"
  },
  "invokeResult": {
    "isError": false,
    "content": [{ "type": "text", "text": "..." }],
    "structuredContent": { /* mcp.json outputSchema 对应的结构化数据 */ }
  },
  "consoleMessages": [ /* [ai-mode] 前缀的业务日志 */ ],
  "_meta": {
    "project": "<ABS_PATH>",
    "cliStderr": "...",
    "cliExitCode": 0
  }
}
```

关键字段：

- `status` — `"ok"` 或 `"error"`
- `invokeResult.isError` — 业务侧是否报错
- `invokeResult.structuredContent` — **下游接口的入参来源**；业务数据为空时按 E 类排查
- `consoleMessages` — `[ai-mode]` 前缀日志（入口 / 入参 / 请求前后 / 出口 / catch），用于定位请求是否正确
- `params.toolCallId` — 由 CLI 内部生成，用于业务日志关联；脚本不再主动下发
- `_meta.diagnosis` — 非 null 即环境/权限问题（见 SKILL.md「不可修复类」）

### 1.3 通过判据

`status === "ok"` **且** `invokeResult.isError !== true` **且** `structuredContent` 为**非空对象**且结构符合 `mcp.json` 的 `outputSchema`。

脚本退出码：`0` 通过 / `1` 失败 / `2` 运行异常 / `3` 敏感接口被拦截（未带 `--confirm-destructive`）。

> **仅靠退出码不足以判通过**：必须读产物确认 `structuredContent` 业务数据非空（E 类）。
>
> **真机核对 `outputSchema` 对齐**：V009 只能静态比对 `structuredContent: { ... }` **字面量**的顶层字段。遇到变量引用（`structuredContent: data`）、工厂函数（`successResult(msg, {...})`）时 V009 只能给 warning，**必须在真机 execute 后把 `invokeResult.structuredContent` 的实际字段与 `mcp.json` 的 `outputSchema.properties` 人工对齐**——服务卡片由平台按 `structuredContent` 自动匹配，`outputSchema` 写错时 execute 阶段完全看不出来（`isError: false`、数据正常），只有平台匹配时才失效。

### 1.4 读完产物后做什么

| 情况 | 动作 |
|------|------|
| **通过**（`structuredContent` 非空） | 该接口闭环完成；把 `structuredContent` 加入"已知数据池"供下游引用 |
| **通过但业务数据为空** | 按 [3.2 E 类排查流程](#32-execute-失败回溯) 处理，不能直接判通过 |
| **失败** | 按 [3. 依赖顺序 + 失败回溯](#3-依赖顺序--失败回溯) 处理；严重错误（C 类）转 SKILL.md 阶段 4 C 类修复流程 |
| `_meta.diagnosis` 非 null | 环境/权限问题，立即停止改代码，转述 `hint` |

---

## 2. 产物速查表

| 脚本 | 主产物 | 关键字段 | 下游用途 |
|------|--------|----------|----------|
| `validate.mjs` | `cli-agent-run/validate-report.json` | `summary.errors` / `results[]` / `build` | 阶段 1 通过判据 |
| `execute.mjs` | `cli-agent-run/execute-result.<name>.json` | `status` / `invokeResult.isError` / `invokeResult.structuredContent` / `consoleMessages` | 下游接口入参；业务数据非空判据 |

**重要约定**：

1. 多接口时 `--output` 必须带接口名，避免互相覆盖；同一接口重跑可覆盖同名文件
2. 接口若依赖**接口侧不可用 API**（支付 / 选择器 / 扫码 / 原生面板等），execute 只验证它**返回数据 + `handoff`**，该交互由接力页承载（见 wxa-skills-generate `SKILL.md` D.1 末段 / D.6）

---

## 3. 依赖顺序 + 失败回溯

### 3.1 按依赖拓扑顺序执行 execute

执行前先构建依赖图：

- 从 `mcp.json` 的 `description` / `inputSchema` 文字识别参数依赖
- 从 `SKILL.md` 的 storage key 清单识别写入方 → 读取方关系

合并排序得到序列 `[A, B, C, ...]`，按序跑 execute。每步成功后把 `structuredContent` 记入"已知数据池"。

**入参来源优先级**：

1. 用户明确指定的 `--args`
2. 上游 `structuredContent` 同名 / 同义字段（自动取自已知数据池）
3. storage 内部读取（该接口实现会自己读 storage，无需传参）
4. 类型默认值（同时在 `execute-trace.json` 记录"使用默认值"）

### 3.2 execute 失败回溯

`invokeResult.isError === true` 时先按错误文本分类，不要立刻转 C 类：

| 错误特征 | 类型 | 回溯动作 | 重试上限 |
|----------|------|----------|----------|
| `missing required parameter` / `参数不能为空` / `xxx is undefined` | A | 依赖图找上游，先跑上游提取字段后带参重试 | 3 |
| `invalid parameter` / `参数格式错误` / `类型不匹配` | A | 同上，额外做字段名 / 类型映射 | 3 |
| `no data` / `读取 storage 失败` / `getStorageSync 返回 null` | B | 先跑 storage 写入方接口再重试 | 2 |
| 返回空列表 / 空对象但 `isError === false` | **E 空结果** | **不能直接判通过**——先排查请求是否正确（见下方 E 类流程）| 3 |
| `network` / `timeout` / `500` / `unauthorized` | C | 直接进 SKILL.md C 类（改 `apis/*.js` / `utils/util.js`） | 0 |
| `not registered` / `undefined handler` | C | T6 注册缺失，改 `index.js` registerAPI | 0 |
| `wx.<xxx> is not a function` / `Cannot read property '<xxx>' of undefined` | C.1 | 进 SKILL.md **C.1 子类**：对照接口侧白名单；属接口侧不可用 API 的应改为返回数据 + `handoff` | 0 |
| `Skill code loading failed` / `module ... is not defined` / `require args is ...` | C.2 | 进 SKILL.md **C.2 子类**：核对 `app.json` 的 `subPackages`（skills 分包 + `independent:true`）、`agent.skills[].path`、`project.config.json` 的 `packOptions.include` | 0 |

**A / B 类回溯流程**：

```
接口 X 失败
  → 读 invokeResult.error + consoleMessages 的 [ai-mode] 日志判定类型
  → A：依赖图找上游 Y → 若未跑则先 execute Y → 带参重跑 X
        Y 已跑但字段名不匹配 → 字段映射后重试
        依赖图无 Y → 转 C
  → B：storage key 清单找写入方 Z → execute Z → 重跑 X
        Z 已跑但 storage 仍空 → 转 T7（storage 链路问题，SKILL.md）
  → C：进 SKILL.md C 类修复流程
```

**E 类（空结果）排查流程**：

```
接口 X success 但 structuredContent 业务数据为空（空列表 / 空对象 / total:0 / 只有 error 字段）
  → 步骤 1：读 consoleMessages 的 [ai-mode] 日志，确认请求实际发出的 URL / 参数 / header
  → 步骤 2：读主包源码定位该接口真实请求结构
        URL / method / 参数名 / 鉴权头 / 响应拆包路径
        主包真实响应有数据？ 
         → 有 → 代码请求构造有误（参数名/值/通道/header 缺失）→ 改 apis/<X>.js → 重跑
         → 无 → 继续步骤 3
  → 步骤 3：对比主包真实请求与代码实际发出的请求
        URL / method / 参数名 / 鉴权头是否一致？ 
         → 不一致 → 改 apis/<X>.js 或 utils/request.js → 重跑
         → 一致 → 继续步骤 4
  → 步骤 4：鉴权排查
        主包请求封装需要的登录态/token，apis/<X>.js 入口是否补齐 await ensureLogin() 等？
         → 否 → 补上 → 重跑
         → 是 → 继续步骤 5
  → 步骤 5：确认请求与主包真实请求完全一致仍空
        → 可能是后端环境差异（测试账号无数据 / 非业务时段 / 数据被清理）
        → 在 trace 记录"已排查请求正确，疑似环境无数据"，允许带声明通过
```

> **关键原则**：空结果 ≠ 成功。`isError === false` 只代表接口没抛异常，不代表业务数据正确。生成侧代码的 URL/参数/鉴权任何一个出错，后端都可能返回 200 + 空数据而非报错——这种情况必须排查到"请求与 probe 真实请求一致"才能放行，如果有必要，可以重读源码。

回溯全程追加写入 `./cli-agent-run/execute-trace.json`（字段见 SKILL.md "回溯记录" 节）。
重试上限耗尽仍失败才升级为 C 类。
