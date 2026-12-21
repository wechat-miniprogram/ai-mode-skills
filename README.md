# 微信小程序 AI 开发模式辅助 Skills 工具集

把任意小程序源码改造为可被小程序 AI 调度的 **原子接口 + 页面接力**，并完成端到端验证。

> 原子组件已废弃：产物只含原子接口 + handoff 接力页，对话内展示由平台服务卡片按 `structuredContent` 自动生成。

## 仓库结构

本仓库是一个 monorepo，包含 3 个独立 skill：

| Skill | 作用 | 当前版本 |
|---|---|---|
| [`wxa-skills-generate`](./wxa-skills-generate/SKILL.md) | **生成**：分析小程序源码，识别业务步骤，提取网络接口与 JSAPI，生成符合微信小程序 AI 开发模式规范的技能分包（`skills/{skill-name}/`），并完成 `app.json` / `project.config.json` 集成 | 0.4.0 |
| [`wxa-skills-validate`](./wxa-skills-validate/SKILL.md) | **校验**：对 `skills/` 产物执行"静态校验 → 真机执行 → 交付文档"闭环；按错误类型就地修复 skill 源文件 | 0.4.0 |
| [`wxa-skills-eval`](./wxa-skills-eval/SKILL.md) | **评测**（已废弃，不再维护）：端到端评测 skill 的意图理解、轨迹生成与最终答案质量 | 0.1.18 |

## 工作流

```
小程序源码 ──▶ wxa-skills-generate ──▶ skills/ 产物 ──▶ wxa-skills-validate ──▶ 真机执行验证 ──▶ 交付文档
```

- **生成** 与 **校验** 是 skill 模式（被支持 Skills 的 IDE 加载执行），仅依赖可读的小程序源码目录
- **评测** 已废弃，不再维护

## 前置要求

| 项 | 说明 |
|---|------|
| **微信开发者工具** | 必须已安装且**已登录**（首次需扫码）。generate 的运行时探测和 validate 的真机执行都依赖开发者工具，开发者工具需使用 nightly 版本|
| **服务端口** | 开发者工具内「设置 → 安全设置 → 服务端口」必须**开启** |

## 快速开始

### 1. 生成 skills（在支持 skills 的 coding agent 中）

```
使用 wxa-skills-generate 帮我把这个小程序的"商品检索 + 订单管理"做成小程序 AI 的 SKILL
```

skill 会按 6 个阶段（业务澄清 → 项目扫描 → 业务识别 → 接口提取 → 接口设计 → 代码生成 → 配置集成）输出完整的 `skills/{skill-name}/` 目录，并交棒给 `wxa-skills-validate`。

> 💡 每次建议生成一小部分业务逻辑的代码，验证效果后继续生成；也可基于现有的 skills 进行扩展，完善覆盖的业务场景。

详见 [`wxa-skills-generate/SKILL.md`](./wxa-skills-generate/SKILL.md)。

### 2. 校验 skills

```
使用 wxa-skills-validate 校验 ./skills 目录
```

skill 会执行：

1. **静态校验**（内置规则，目录结构 / `mcp.json` schema / 定义-注册-实现一致性 / 返回值与 `outputSchema` 一致性 / handoff pagePath 合法性 / handoff query 参数名一致性 / 敏感接口初筛 / 体积与数量上限等）
2. **真机执行**（通过微信开发者工具 CLI 跑每个原子接口，比对 `outputSchema` 与业务数据非空）
3. **就地修复 + 交付文档**

> 💡 各步可单独执行，不必走完整闭环。例如只想跑静态校验时：
>
> ```
> 使用 wxa-skills-validate 帮我对 ./skills 目录做静态校验，先不执行原子接口
> ```

依赖：

- Node.js ≥ 18
- 微信开发者工具已安装且 CLI 可执行（macOS 默认 `/Applications/wechatwebdevtools.app/Contents/MacOS/cli`）

详见 [`wxa-skills-validate/SKILL.md`](./wxa-skills-validate/SKILL.md)。

### 3. 评测（已废弃）

「评测 SKILLs」已下线，不再维护。开发者可前往[微信开放文档](https://developers.weixin.qq.com/miniprogram/dev/ai/evaluation-guide.html)或微信开发者工具使用新版「评测工具」。
