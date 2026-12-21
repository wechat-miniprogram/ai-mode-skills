#!/usr/bin/env node
import { readFile, writeFile, stat, readdir, mkdir, unlink, access } from "node:fs/promises";
import { constants as FS } from "node:fs";
import { join, resolve, relative, dirname, sep } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { runCli, DEFAULT_CLI_PATH, screenDestructiveCandidates } from "./lib.mjs";

export const BUILTIN_RULES = {
  rules: [
    {
      id: "V001", name: "禁止依赖主包",
      stage: "registration", level: "error", type: "regex_absent",
      targets: ["**/*.js"],
      patterns: [
        { regex: "getApp\\s*\\(\\s*\\)", message: "独立分包中禁止使用 getApp()" },
        { regex: "import\\s+[^;]+from\\s+['\"]@/", message: "禁止 import 主包模块（@/）" },
      ],
      escapeCheck: [
        { regex: "require\\s*\\(\\s*['\"]([^'\"]+)['\"]\\s*\\)", message: "require 引用超出 skill 分包边界" },
        { regex: "import\\s+[^;]+from\\s+['\"]([^'\"]+)['\"]", message: "import 引用超出 skill 分包边界" },
      ],
    },
  ],
  crossFileRules: [
    { id: "V002", name: "已注册接口必须为 async function", stage: "registration", level: "error" },
    { id: "V007", name: "定义-注册一致性", stage: "registration", level: "error" },
    { id: "V008", name: "注册-实现一致性", stage: "registration", level: "error" },
    { id: "V009", name: "接口返回值-outputSchema一致性", stage: "output", level: "error" },
    { id: "V013", name: "mcp.json 体积限制", stage: "registration", level: "error",
      maxChars: 24000 },
    { id: "V014", name: "SKILL.md 必须存在且文件名严格大写", stage: "registration", level: "error" },
    { id: "V016", name: "app.json 的 agent.skills[].description 必须存在且非空", stage: "registration", level: "error" },
    { id: "V017", name: "handoff 接力页 pagePath 校验", stage: "registration", level: "error" },
    { id: "V018", name: "handoff query 参数名与接力页 onLoad 一致性", stage: "registration", level: "error" },
    { id: "V019", name: "敏感接口初筛待模型判断", stage: "registration", level: "error" },
    { id: "V020", name: "体积与数量上限", stage: "registration", level: "error",
      limits: { skillMd: 16000, agentsMd: 10000, pageMeta: 8000, maxSkills: 30 } },
  ],
};

const mk = (r, status, message, extra = {}) => ({ id: r.id, stage: r.stage, level: extra.level ?? r.level, status, message, ...extra });
const pass = (r, message, extra = {}) => mk(r, "pass", message, extra);
const fail = (r, message, extra = {}) => mk(r, "fail", message, extra);

async function glob(patterns, basePath) {
  const out = new Set();
  for (const p of patterns) for (const f of await matchPattern(p, basePath)) out.add(f);
  return [...out];
}

async function matchPattern(pattern, basePath) {
  async function traverse(dir, parts) {
    if (parts.length === 0) {
      try { return (await stat(dir)).isFile() ? [dir] : []; } catch { return []; }
    }
    const [cur, ...rest] = parts;
    if (cur === "**") {
      const res = [...await traverse(dir, rest)];
      try {
        for (const e of await readdir(dir, { withFileTypes: true }))
          if (e.isDirectory()) res.push(...await traverse(join(dir, e.name), parts));
      } catch {}
      return res;
    }
    if (cur.includes("*")) {
      const re = new RegExp("^" + cur.replace(/\./g, "\\.").replace(/\*/g, "[^/]*") + "$");
      const res = [];
      try {
        for (const e of await readdir(dir, { withFileTypes: true })) {
          if (!re.test(e.name)) continue;
          const fp = join(dir, e.name);
          if (rest.length === 0) { if (e.isFile()) res.push(fp); }
          else if (e.isDirectory()) res.push(...await traverse(fp, rest));
        }
      } catch {}
      return res;
    }
    const fp = join(dir, cur);
    try {
      const s = await stat(fp);
      if (rest.length === 0) return s.isFile() ? [fp] : [];
      if (s.isDirectory()) return traverse(fp, rest);
    } catch {}
    return [];
  }
  return traverse(resolve(basePath), pattern.split("/"));
}

function findMatchingBracket(text, openIdx) {
  const open = text[openIdx];
  const close = { "{": "}", "[": "]", "(": ")" }[open];
  if (!close) return -1;
  let depth = 1, inStr = false, strCh = "", esc = false;
  for (let i = openIdx + 1; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === strCh) inStr = false;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { inStr = true; strCh = c; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return i; }
  }
  return -1;
}

const parseMcpApis = raw => (raw && typeof raw === "object" && Array.isArray(raw.apis)) ? raw.apis : [];
const extractMcpNames = apis => apis.filter(x => x && typeof x.name === "string").map(x => x.name);
function extractRegisterNames(js) {
  return [...js.matchAll(/registerAPI\s*\(\s*['"](\w+)['"]/g)].map(m => m[1]);
}
function extractRequireNames(js) {
  return [...js.matchAll(/require\s*\(\s*['"]\.\/apis\/(\w+)['"]/g)].map(m => m[1]);
}
/**
 * 提取 structuredContent 的**顶层**字段名。
 * 只认 `structuredContent: { ... }` 对象字面量；数组项内的字段（如 items[].goodsId）
 * 不平铺到顶层——它们对应 outputSchema 的 items.items.properties，平铺会误报。
 * 返回 null 表示无法静态确定（变量引用 / 工厂函数 / 展开运算符等），交由调用方降级提示。
 */
function extractStructuredFields(js) {
  const fields = new Set();
  let foundLiteral = false;
  for (const m of js.matchAll(/structuredContent\s*:\s*\{/g)) {
    const openIdx = m.index + m[0].length - 1;
    const closeIdx = findMatchingBracket(js, openIdx);
    if (closeIdx === -1) continue;
    foundLiteral = true;
    const body = js.slice(openIdx + 1, closeIdx);
    for (const key of collectTopLevelObjectKeys(body)) fields.add(key);
  }
  return foundLiteral ? [...fields] : null;
}

/**
 * 取对象字面量 body 的顶层键名（跳过嵌套对象/数组内部、字符串内容、注释、展开运算符）。
 *
 * 支持 ES6 属性简写：`{ orderNo, payAmount }` 等价于 `{ orderNo: orderNo, payAmount: payAmount }`，
 * 是产物里最常见的写法之一（局部变量名与字段名一致时）。不能因为 token 里没有 `:` 就丢弃——
 * 那会让 outputSchema.required 里所有简写字段都被误报「接口未返回」。
 */
function collectTopLevelObjectKeys(body) {
  const keys = [];
  let depth = 0, inStr = false, strCh = "", esc = false, cur = "";
  const tokens = [];
  for (const c of body) {
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === strCh) inStr = false;
      cur += c; continue;
    }
    if (c === "'" || c === '"' || c === "`") { inStr = true; strCh = c; cur += c; continue; }
    if ("{[(".includes(c)) { depth++; cur += c; continue; }
    if ("}])".includes(c)) { depth--; cur += c; continue; }
    if (c === "," && depth === 0) { tokens.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) tokens.push(cur);

  for (const raw of tokens) {
    const t = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").trim();
    if (!t || t.startsWith("...")) continue;
    let d = 0, iS = false, sCh = "", e = false, colon = -1;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (iS) { if (e) e = false; else if (c === "\\") e = true; else if (c === sCh) iS = false; continue; }
      if (c === "'" || c === '"' || c === "`") { iS = true; sCh = c; continue; }
      if ("{[(".includes(c)) d++;
      else if ("}])".includes(c)) d--;
      else if (c === ":" && d === 0) { colon = i; break; }
    }
    if (colon === -1) {
      // ES6 属性简写：`{ orderNo }` —— 整个 token 就是一个合法标识符
      const shorthand = t.trim();
      if (/^[A-Za-z_$][\w$]*$/.test(shorthand) && !keys.includes(shorthand)) keys.push(shorthand);
      continue;
    }
    const key = t.slice(0, colon).trim().replace(/^['"`]|['"`]$/g, "");
    if (key.startsWith("[")) continue; // 计算属性名，无法静态确定
    if (/^[A-Za-z_$][\w$]*$/.test(key) && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

/**
 * 递归收集 outputSchema 中标记了 format: "page-link" 的字段及其所在对象的同级字段。
 * 官方只认 `type: object` + `properties` 与 `type: array` + `items` 两种结构，
 * oneOf / anyOf / $ref 不展开。
 * 返回 [{ path, field, schema, siblings, misspelled? }]，siblings 为该字段同级 properties 对象。
 *
 * **拼写错误也必须收集**：`pagelink` / `pageLink` / `page_link` 这类大小写或分隔符写错，
 * 平台同样扫不到，但字段不会进入本函数 → 整条 page-link 校验链（type / x-link-text-field /
 * 同级字段指向）全部静默跳过。这是「静态能拦、运行时也不报」的一类：isError 为 false、
 * 数据正常，只有平台匹配服务卡片时才失效。
 */
const PAGE_LINK_TYPOS = new Set([
  "pagelink", "pagelinks", "page_link", "pageLinks", "pagelINK",
  "pageLink", "PageLink", "PAGELINK", "page-link ", " page-link", "page - link",
]);

function collectPageLinkFields(schema, path = "", siblings = null) {
  const out = [];
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return out;

  const props = schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties)
    ? schema.properties : null;

  if (props) {
    for (const [name, sub] of Object.entries(props)) {
      if (!sub || typeof sub !== "object") continue;
      const fieldPath = path ? `${path}.${name}` : name;
      if (sub.format === "page-link") {
        out.push({ path: fieldPath, field: name, schema: sub, siblings: props });
      } else if (typeof sub.format === "string" && PAGE_LINK_TYPOS.has(sub.format)) {
        out.push({ path: fieldPath, field: name, schema: sub, siblings: props, misspelled: sub.format });
      }
      out.push(...collectPageLinkFields(sub, fieldPath, props));
      // 数组项：items 展开一层，同级字段归属数组项对象
      if (sub.items && typeof sub.items === "object" && !Array.isArray(sub.items)) {
        out.push(...collectPageLinkFields(sub.items, `${fieldPath}[]`, null));
      }
    }
  }
  return out;
}

function extractOutputSchemaFields(schema) {
  return schema?.properties ? Object.keys(schema.properties) : [];
}
const API_IMPL_CANDIDATES = ["apis", "tools/services", "tools"];

const exists = p => stat(p).then(() => true).catch(() => false);

async function resolveApiFile(skillDir, name) {
  for (const sub of API_IMPL_CANDIDATES) {
    const p = join(skillDir, sub, `${name}.js`);
    if (await exists(p)) return { path: p, subdir: sub };
  }
  return null;
}
async function isSkillRoot(p) {
  return (await exists(join(p, "mcp.json"))) || (await exists(join(p, "index.js")));
}

async function findSkillDirs(skillsPath) {
  if (await isSkillRoot(skillsPath)) return [skillsPath];
  const dirs = [];
  try {
    for (const e of await readdir(skillsPath, { withFileTypes: true })) {
      if (e.isDirectory() && await isSkillRoot(join(skillsPath, e.name))) dirs.push(join(skillsPath, e.name));
    }
  } catch {}
  return dirs;
}
async function checkSingleRule(rule, skillsPath, ctx = {}) {
  const files = await glob(rule.targets, skillsPath);
  const ex = rule.exclude?.length ? new Set(await glob(rule.exclude, skillsPath)) : null;
  const filtered = ex ? files.filter(f => !ex.has(f)) : files;

  if (filtered.length === 0) {
    if (rule.type === "regex_absent") return [pass(rule, `${rule.name}: 无匹配文件，自动通过`)];
    if (rule.passIfNoFiles) return [pass(rule, `${rule.name}: 无匹配文件，跳过（skill 可能使用聚合入口）`)];
    return [fail(rule, `${rule.name}: 无匹配文件`, { fix: `检查路径模式 ${rule.targets.join(", ")}` })];
  }

  const results = [];
  const skillRoots = await findSkillDirs(skillsPath);
  const skillRootOf = fp => skillRoots.find(r => fp === r || fp.startsWith(r + sep)) || skillsPath;
  const packageRoot = ctx.packageRoot || skillsPath;
  const siblingSkillRoots = (ctx.allSkillRoots || skillRoots).filter(r => r !== skillsPath);

  for (const fp of filtered) {
    const rel = relative(skillsPath, fp);
    if (rule.type === "file_exists") {
      try { await stat(fp); results.push(pass(rule, `${rule.name}: ${rel} 存在`, { file: rel })); }
      catch { results.push(fail(rule, `${rule.name}: ${rel} 不存在`, { file: rel, fix: `创建文件 ${rel}` })); }
      continue;
    }
    let content;
    try { content = await readFile(fp, "utf-8"); }
    catch { results.push(fail(rule, `${rule.name}: 无法读取 ${rel}`, { file: rel, fix: "检查文件权限" })); continue; }

    for (const p of rule.patterns ?? []) {
      const re = new RegExp(p.regex);
      const hit = re.test(content);
      if (rule.type === "regex_present") {
        results.push(hit
          ? pass(rule, `${rule.name}: ${p.message}`, { file: rel })
          : fail(rule, `${rule.name}: ${rel} - ${p.message}`, { file: rel, fix: `在 ${rel} 中添加匹配 /${p.regex}/ 的内容` }));
      } else if (rule.type === "regex_absent") {
        results.push(!hit
          ? pass(rule, `${rule.name}: ${rel} - ${p.message}（未发现违规）`, { file: rel })
          : fail(rule, `${rule.name}: ${rel} - ${p.message}`, { file: rel, fix: `在 ${rel} 中移除匹配 /${p.regex}/ 的内容` }));
      }
    }

    if (Array.isArray(rule.escapeCheck) && rule.escapeCheck.length) {
      results.push(...checkRelativeEscape(rule, fp, rel, content, skillRootOf(fp), skillsPath, packageRoot, siblingSkillRoots));
    }
  }
  return results;
}

function checkRelativeEscape(rule, fp, rel, content, skillRoot, skillsPath, packageRoot = skillRoot, siblingSkillRoots = []) {
  const pkgAbs = resolve(packageRoot);
  const skillAbs = resolve(skillRoot);
  const fileDir = dirname(fp);
  const inside = (abs, root) => abs === root || abs.startsWith(root + sep);
  const escapes = [];
  for (const p of rule.escapeCheck) {
    for (const m of content.matchAll(new RegExp(p.regex, "g"))) {
      const spec = m[1];
      if (!spec || !spec.startsWith(".")) continue;
      const abs = resolve(fileDir, spec);
      if (!inside(abs, pkgAbs)) {
        escapes.push({ spec, abs, message: p.message });
        continue;
      }
      const intoOtherSkill = siblingSkillRoots.find(r => inside(abs, resolve(r)) && !inside(abs, skillAbs));
      if (intoOtherSkill) {
        escapes.push({
          spec, abs,
          message: `相对引用落入另一个 skill 的私有目录（${relative(packageRoot, intoOtherSkill)}）`,
        });
      }
    }
  }
  if (escapes.length === 0) {
    return [pass(rule, `${rule.name}: ${rel} - 相对引用均在分包内（未发现违规）`, { file: rel })];
  }
  const pkgName = packageRoot.split(sep).pop() || ".";
  return escapes.map(e => fail(rule, `${rule.name}: ${rel} - ${e.message}：'${e.spec}' → ${relative(skillsPath, e.abs)}`, {
    file: rel,
    fix: `保持引用在分包 "${pkgName}/" 子树内；跨 skill 共享请抽到分包根下 _shared/ 公共目录`,
  }));
}

const CROSS_CHECKERS = {
  V002: checkV002_AsyncApi,
  V007: checkV007_DefineRegister,
  V008: checkV008_RegisterImpl,
  V009: checkV009_OutputSchema,
  V013: checkV013_McpSize,
  V014: checkV014_SkillMdCase,
  V016: checkV016_SkillDescription,
  V017: checkV017_HandoffPagePath,
  V018: checkV018_HandoffQueryConsistency,
  V019: checkV019_DestructiveMarking,
  V020: checkV020_SizeLimits,
};

async function checkCrossFileRule(rule, skillsPath, ctx = {}) {
  return (CROSS_CHECKERS[rule.id] || (async () => []))(rule, skillsPath, ctx);
}

async function checkV002_AsyncApi(rule, skillsPath) {
  const out = [];
  for (const skillDir of await findSkillDirs(skillsPath)) {
    let mcpNames;
    try { mcpNames = extractMcpNames(parseMcpApis(JSON.parse(await readFile(join(skillDir, "mcp.json"), "utf-8")))); }
    catch { continue; }
    if (mcpNames.length === 0) continue;

    for (const name of mcpNames) {
      const found = await resolveApiFile(skillDir, name);
      if (!found) continue; 
      const fileRel = relative(skillsPath, found.path);
      let body;
      try { body = await readFile(found.path, "utf-8"); }
      catch { out.push(fail(rule, `${rule.name}: ${fileRel} 无法读取`, { file: fileRel, fix: "检查文件权限" })); continue; }

      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const asyncPatterns = [
        new RegExp(`async\\s+function\\s+${esc}\\b`),
        new RegExp(`\\b(?:const|let|var)\\s+${esc}\\s*=\\s*async\\b`),
        new RegExp(`\\b${esc}\\s*=\\s*async\\b`),
        new RegExp(`(?:^|[,{\\s])${esc}\\s*:\\s*async\\b`),
        new RegExp(`(?:^|[,{\\s])async\\s+${esc}\\s*\\(`),
      ];
      const isAsync = asyncPatterns.some(re => re.test(body));
      if (isAsync) {
        out.push(pass(rule, `${rule.name}: ${fileRel} - '${name}' 是 async 函数`, { file: fileRel }));
      } else {
        out.push(fail(rule, `${rule.name}: ${fileRel} - 已注册接口 '${name}' 必须声明为 async function`, {
          file: fileRel,
          fix: `将 ${name} 改为 async function ${name}(...) { ... } 或 const ${name} = async (...) => { ... }；若 ${name} 只是工具函数，请将其移到同级 utils/ 目录并在 mcp.json 中取消注册`,
        }));
      }
    }
  }
  return out;
}

async function checkV007_DefineRegister(rule, skillsPath) {
  const out = [];
  for (const skillDir of await findSkillDirs(skillsPath)) {
    const rel = relative(skillsPath, skillDir);
    let mcpNames;
    try { mcpNames = extractMcpNames(parseMcpApis(JSON.parse(await readFile(join(skillDir, "mcp.json"), "utf-8")))); }
    catch { out.push(fail(rule, `${rule.name}: ${rel}/mcp.json 不存在或无法解析`, { file: `${rel}/mcp.json`, fix: "创建 mcp.json 或检查文件格式" })); continue; }
    let regNames;
    try { regNames = extractRegisterNames(await readFile(join(skillDir, "index.js"), "utf-8")); }
    catch { out.push(fail(rule, `${rule.name}: ${rel}/index.js 不存在或无法读取`, { file: `${rel}/index.js`, fix: "创建 index.js" })); continue; }
    const mcpSet = new Set(mcpNames), regSet = new Set(regNames);
    for (const n of mcpSet) if (!regSet.has(n))
      out.push(fail(rule, `mcp.json 定义了 '${n}'，但 index.js 未注册`, { file: `${rel}/index.js`, fix: `添加 wx.modelContext.registerAPI('${n}', ${n})` }));
    for (const n of regSet) if (!mcpSet.has(n))
      out.push(fail(rule, `index.js 注册了 '${n}'，但 mcp.json 未定义`, { file: `${rel}/mcp.json`, fix: `在 mcp.json 中添加 '${n}' 的定义` }));
    if (mcpSet.size === regSet.size && [...mcpSet].every(n => regSet.has(n)))
      out.push(pass(rule, `${rule.name}: ${rel} - 一致`));
  }
  return out;
}

async function checkV008_RegisterImpl(rule, skillsPath) {
  const out = [];
  for (const skillDir of await findSkillDirs(skillsPath)) {
    const rel = relative(skillsPath, skillDir);
    try {
      const reqNames = extractRequireNames(await readFile(join(skillDir, "index.js"), "utf-8"));
      let allExist = true;
      for (const n of reqNames) {
        if (!await resolveApiFile(skillDir, n)) {
          allExist = false;
          out.push(fail(rule, `require('./apis/${n}') 但未找到对应实现文件（已在 ${API_IMPL_CANDIDATES.join("/, ")}/ 下查找 ${n}.js）`,
            { file: `${rel}/apis/${n}.js`, fix: `创建 ${rel}/apis/${n}.js 或 ${rel}/tools/services/${n}.js` }));
        }
      }
      if (allExist) out.push(pass(rule, `${rule.name}: ${rel} - 通过`));
    } catch {
      out.push(fail(rule, `${rule.name}: ${rel}/index.js 不存在`, { file: `${rel}/index.js`, fix: "创建 index.js" }));
    }
  }
  return out;
}

async function checkV009_OutputSchema(rule, skillsPath) {
  const out = [];
  for (const skillDir of await findSkillDirs(skillsPath)) {
    const rel = relative(skillsPath, skillDir);
    let apis;
    try { apis = parseMcpApis(JSON.parse(await readFile(join(skillDir, "mcp.json"), "utf-8"))); } catch { continue; }
    for (const item of apis) {
      if (!item?.name) continue;
      const { name } = item;
      const found = await resolveApiFile(skillDir, name);
      if (!found) {
        out.push(fail(rule, `${rule.name}: ${rel} 接口 '${name}' 未找到实现文件（已查找 ${API_IMPL_CANDIDATES.map(s => `${s}/${name}.js`).join(" / ")}）`,
          { file: `${rel}/tools/services/${name}.js`, fix: `创建 ${name}.js 实现文件，或检查 index.js 的 require 路径` }));
        continue;
      }
      const fileRel = relative(skillsPath, found.path);
      const mcpRel = `${rel}/mcp.json`;
      let retFields, schemaFields, body;
      try {
        body = await readFile(found.path, "utf-8");
        retFields = extractStructuredFields(body);
        schemaFields = extractOutputSchemaFields(item.outputSchema);
      } catch {
        out.push(fail(rule, `${rule.name}: ${fileRel} 无法读取`, { file: fileRel, fix: "检查文件权限" }));
        continue;
      }

      // —— page-link 校验（全 warning，不阻断 build）——
      // 服务卡片与文本混排链接都依赖 outputSchema 正确性；这些错误真机 execute 看不出来
      // （isError:false、数据正常），只有平台匹配时才失效，属"静态能拦、运行时不报"。
      for (const pl of collectPageLinkFields(item.outputSchema)) {
        const where = `接口 ${name} outputSchema.${pl.path}`;

        // 拼写错误：平台扫不到这个字段，整条 page-link 链路失效
        if (pl.misspelled) {
          out.push(fail(rule, `${where} 的 format 写成 '${pl.misspelled}'，必须精确为 "page-link"（平台按字面量匹配，大小写或分隔符写错就扫不到，服务卡片与蓝链都会失效）`, {
            level: "warning", file: mcpRel,
            fix: `把 format 改为 "page-link"`,
          }));
          continue;
        }

        if (pl.schema.type !== "string") {
          out.push(fail(rule, `${where} 标记了 format: "page-link" 但 type 为 ${JSON.stringify(pl.schema.type)}（必须为 "string"，否则平台扫不到）`, {
            level: "warning", file: mcpRel,
            fix: `把 ${pl.path} 的 type 改为 "string"`,
          }));
        }
        const linkText = pl.schema["x-link-text-field"];
        if (typeof linkText !== "string" || !linkText.trim()) {
          out.push(fail(rule, `${where} 标记了 format: "page-link" 但缺少必填的 x-link-text-field（蓝链里的「描述」字段）`, {
            level: "warning", file: mcpRel,
            fix: `补上 "x-link-text-field": "<同级描述字段名>"（必须与路径字段在同一对象上，不能跨层级）`,
          }));
        } else {
          const sibling = pl.siblings?.[linkText];
          if (!sibling) {
            const available = pl.siblings ? Object.keys(pl.siblings).join(", ") : "（无同级字段）";
            out.push(fail(rule, `${where} 的 x-link-text-field 指向 '${linkText}'，但该对象上没有这个同级字段（同级可用：${available}）`, {
              level: "warning", file: mcpRel,
              fix: `把 x-link-text-field 改为同对象上实际会返回的 string 字段名；不能跨层级指向`,
            }));
          } else if (sibling.type !== undefined && sibling.type !== "string") {
            out.push(fail(rule, `${where} 的 x-link-text-field 指向 '${linkText}'，但该字段 type 为 ${JSON.stringify(sibling.type)}（应为 "string"）`, {
              level: "warning", file: mcpRel,
              fix: `把 '${linkText}' 改为 string 类型字段，或换一个 string 类型的同级字段`,
            }));
          }
        }
      }

      // —— 返回值与 outputSchema 一致性 ——
      if (retFields === null) {
        // 变量引用 / 工厂函数 / 展开运算符：静态无法确定，不再静默 pass
        out.push(fail(rule, `${rule.name}: ${fileRel} - 接口 '${name}' 的 structuredContent 无法静态确定（变量引用 / 工厂函数 / 展开运算符），跳过字段对比`, {
          level: "warning", file: fileRel,
          fix: `服务卡片与文本混排链接依赖 outputSchema 正确性：请在真机 execute 后人工核对 ${name} 的 structuredContent 实际字段与 outputSchema 是否对齐`,
        }));
        continue;
      }
      if (!retFields.length) {
        out.push(pass(rule, `${rule.name}: ${fileRel} - 未返回 structuredContent（纯文本接口），跳过静态对比`, { file: fileRel }));
        continue;
      }
      if (!schemaFields.length) {
        // 官方建议填写 outputSchema；缺失时平台无服务卡片匹配依据
        out.push(fail(rule, `${rule.name}: ${fileRel} - 接口 '${name}' 返回了 structuredContent（${retFields.join(", ")}）但未声明 outputSchema`, {
          level: "warning", file: mcpRel,
          fix: `在 mcp.json 的 ${name} 上补 outputSchema.properties（官方建议填写；平台服务卡片与文本混排链接都依赖它做匹配）`,
        }));
        continue;
      }
      const retSet = new Set(retFields), schemaSet = new Set(schemaFields);
      for (const f of retSet) if (!schemaSet.has(f))
        out.push(fail(rule, `接口 ${name} 返回了 '${f}' 但 outputSchema 未声明`, { file: fileRel, fix: `在 mcp.json 的 ${name} outputSchema 中添加 '${f}'` }));
      const required = Array.isArray(item.outputSchema?.required) ? item.outputSchema.required : [];
      for (const f of required) if (!retSet.has(f))
        out.push(fail(rule, `接口 ${name} outputSchema required 声明了 '${f}' 但接口未返回`, { file: fileRel, fix: `在 ${name} structuredContent 中添加 '${f}'` }));
      const allOk = [...retSet].every(f => schemaSet.has(f)) && required.every(f => retSet.has(f));
      if (allOk) out.push(pass(rule, `${rule.name}: ${fileRel} - 一致`));
    }
  }
  return out;
}
async function checkV013_McpSize(rule, skillsPath) {
  const out = [];
  const maxChars = rule.maxChars ?? 24000;
  const warnRatio = rule.warnRatio ?? 0.9;
  for (const skillDir of await findSkillDirs(skillsPath)) {
    const rel = relative(skillsPath, skillDir);
    const mcpRel = `${rel}/mcp.json`;
    let raw;
    try { raw = await readFile(join(skillDir, "mcp.json"), "utf-8"); }
    catch { continue; } 
    let parsed;
    try { parsed = JSON.parse(raw); }
    catch { out.push(fail(rule, `${rule.name}: ${mcpRel} JSON 解析失败`, { file: mcpRel, fix: "修复 JSON 语法" })); continue; }

    const apis = Array.isArray(parsed?.apis) ? parsed.apis : [];
    const stripped = { ...parsed, apis: apis.map(({ outputSchema: _outputSchema, ...rest }) => rest) };
    const body = JSON.stringify(stripped);
    const len = body.length;

    if (len > maxChars) {
      out.push(fail(rule, `${rule.name}: ${mcpRel} 去除 outputSchema 后长度 ${len} 字符，超过上限 ${maxChars}`, {
        file: mcpRel,
        fix: `精简 description/title/inputSchema 描述文字；若接口数量多难以精简，按职责拆分为多个 skill 分包；当前超出 ${len - maxChars} 字符`,
      }));
    } else if (len >= Math.floor(maxChars * warnRatio)) {
      out.push(fail(rule, `${rule.name}: ${mcpRel} 去除 outputSchema 后长度 ${len} 字符，接近上限 ${maxChars}（${Math.round(len / maxChars * 100)}%）`, {
        level: "warning",
        file: mcpRel,
        fix: `建议精简 description/title/inputSchema 描述文字，避免后续后台侧超限；若接口数量多可按职责拆分为多个 skill 分包`,
      }));
    } else {
      out.push(pass(rule, `${rule.name}: ${mcpRel} ${len}/${maxChars} 字符`));
    }
  }
  return out;
}

async function checkV014_SkillMdCase(rule, skillsPath) {
  const out = [];
  for (const skillDir of await findSkillDirs(skillsPath)) {
    const rel = relative(skillsPath, skillDir);
    let names = [];
    try { names = (await readdir(skillDir, { withFileTypes: true })).filter(e => e.isFile()).map(e => e.name); } catch {}
    if (names.includes("SKILL.md")) { out.push(pass(rule, `${rule.name}: ${rel}/SKILL.md`)); continue; }
    const wrong = names.find(n => n.toLowerCase() === "skill.md");
    out.push(fail(rule, `${rule.name}: ${rel} 缺少严格大写的 SKILL.md${wrong ? `（发现 ${wrong}）` : ""}`, {
      file: `${rel}/${wrong || "SKILL.md"}`,
      fix: wrong ? `将 ${wrong} 重命名为 SKILL.md（若文件系统不区分大小写，先改临时名再改回：mv skill.md tmp && mv tmp SKILL.md）` : `创建 ${rel}/SKILL.md（文件名严格全大写）`,
    }));
  }
  return out;
}
async function checkV016_SkillDescription(rule, _skillsPath, ctx = {}) {
  const out = [];
  if (!ctx.projectRoot) return out;
  let appJson;
  try { appJson = JSON.parse(await readFile(join(ctx.projectRoot, "app.json"), "utf-8")); } catch { return out; }
  const skills = appJson?.agent?.skills;
  if (!Array.isArray(skills) || skills.length === 0) return out;
  for (const s of skills) {
    const entry = typeof s === "object" && s !== null ? s : {};
    const name = entry.name || entry.path || "(unknown)";
    const desc = typeof entry.description === "string" ? entry.description.trim() : "";
    if (!desc) {
      out.push(fail(rule, `app.json 中 agent.skills 条目 '${name}' 缺少 description 或 description 为空`, {
        file: "app.json",
        fix: `在 app.json 的 agent.skills 中为该条目补充非空的 description 字段，如：{ "name": "${name}", "description": "该 skill 的业务描述", "path": "${entry.path || ""}" }`,
      }));
    } else {
      out.push(pass(rule, `${rule.name}: skill '${name}' description 已配置`));
    }
  }
  return out;
}

async function checkV017_HandoffPagePath(rule, skillsPath, ctx = {}) {
  const out = [];
  let appPages = null;
  if (ctx.projectRoot) {
    try {
      const appJson = JSON.parse(await readFile(join(ctx.projectRoot, "app.json"), "utf-8"));
      appPages = collectAppPages(appJson);
    } catch {}
  }

  for (const skillDir of await findSkillDirs(skillsPath)) {
    const rel = relative(skillsPath, skillDir);
    const mcpRel = `${rel}/mcp.json`;
    let mcp;
    try { mcp = JSON.parse(await readFile(join(skillDir, "mcp.json"), "utf-8")); } catch { continue; }

    for (const item of parseMcpApis(mcp)) {
      const name = typeof item?.name === "string" ? item.name : "(unknown)";
      const pp = item?._meta?.ui?.pagePath;
      if (pp === undefined || pp === null) continue; // pagePath 按需，未声明则跳过
      const ppStr = typeof pp === "string" ? pp.trim() : "";
      if (!ppStr) {
        out.push(fail(rule, `接口 '${name}' _meta.ui.pagePath 为空`, {
          file: mcpRel,
          fix: `删除该字段，或填真实接力页 path（必须以 '/' 开头、不含 query，取自 app.json 主包 pages[] 或分包 root+pages）`,
        }));
        continue;
      }
      if (!ppStr.startsWith("/")) {
        out.push(fail(rule, `接口 '${name}' pagePath='${ppStr}' 必须以 '/' 开头（绝对路径）`, {
          file: mcpRel,
          fix: `将 pagePath 改为 '/${ppStr.replace(/^\/+/, "")}'`,
        }));
        continue;
      }
      if (ppStr.includes("?")) {
        out.push(fail(rule, `接口 '${name}' pagePath='${ppStr}' 不应带 query`, {
          file: mcpRel,
          fix: `去掉 '?' 及其后内容；query 由原子接口返回值的 handoff.query 传递（详见 wxa-skills-generate SKILL.md D.6）`,
        }));
        continue;
      }
      if (appPages && !appPages.includes(ppStr.replace(/^\/+/, ""))) {
        out.push(fail(rule, `接口 '${name}' pagePath='${ppStr}' 不在项目 app.json 的主包 pages[] 与分包 root+pages 拼接结果中`, {
          file: mcpRel,
          fix: `改为 app.json 中真实存在的页面（带前导 '/'、不含 query）`,
        }));
        continue;
      }
      // 声明了 pagePath 表示"停下等用户确认后进接力页"，实现应返回 handoff 承接 query/payload
      // 注意：必须去掉注释再找，否则接口文档里提到 handoff 就会让本检查永远通过
      let handoffWarned = false;
      const found = await resolveApiFile(skillDir, name);
      if (found) {
        try {
          const body = await readFile(found.path, "utf-8");
          const code = body
            .replace(/\/\*[\s\S]*?\*\//g, (m) => " ".repeat(m.length))
            .replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));
          if (!/(?:^|[{,\s])["']?handoff["']?\s*:/.test(code)) {
            handoffWarned = true;
            out.push(fail(rule, `接口 '${name}' 声明了 pagePath 但实现未返回 handoff（用户点卡片进接力页时缺少 query/payload 传递）`, {
              level: "warning",
              file: relative(skillsPath, found.path),
              fix: `在返回值顶层（与 content/structuredContent 同级）增加 handoff: { query: '...', payload? }（详见 wxa-skills-generate SKILL.md D.6）`,
            }));
          }
        } catch {}
      }
      if (!handoffWarned) out.push(pass(rule, `${rule.name}: ${rel} 接口 '${name}' pagePath='${ppStr}'`));
    }
  }
  return out;
}

async function checkV018_HandoffQueryConsistency(rule, skillsPath, ctx = {}) {
  const out = [];
  if (!ctx.projectRoot) return out;

  for (const skillDir of await findSkillDirs(skillsPath)) {
    const rel = relative(skillsPath, skillDir);
    let mcp;
    try { mcp = JSON.parse(await readFile(join(skillDir, "mcp.json"), "utf-8")); } catch (e) { console.warn(`[V018] 跳过 ${rel}: mcp.json 读取/解析失败: ${e.message}`); continue; }

    for (const item of parseMcpApis(mcp)) {
      const name = typeof item?.name === "string" ? item.name : "(unknown)";
      const pp = item?._meta?.ui?.pagePath;
      if (!pp) continue; 
      const found = await resolveApiFile(skillDir, name);
      if (!found) continue;
      let apiBody;
      try { apiBody = await readFile(found.path, "utf-8"); } catch (e) { console.warn(`[V018] 跳过 ${rel} 接口 '${name}': 实现文件读取失败: ${e.message}`); continue; }
      const handoffs = extractAllHandoffQueryKeys(apiBody);
      if (handoffs.length === 0) continue;

      const ppStr = typeof pp === "string" ? pp.trim() : "";
      if (!ppStr.startsWith("/")) continue;
      const pageJsPath = join(ctx.projectRoot, ppStr.replace(/^\/+/, "") + ".js");
      if (!await exists(pageJsPath)) {
        out.push(pass(rule, `${rule.name}: ${rel} 接口 '${name}' 接力页 JS 不存在（${ppStr}.js），跳过`));
        continue;
      }
      let pageJs;
      try { pageJs = await readFile(pageJsPath, "utf-8"); } catch (e) { console.warn(`[V018] 跳过 ${rel} 接口 '${name}': 接力页 JS 读取失败: ${e.message}`); continue; }

      // 逐个 handoff 分支检查（接口常有多个返回分支，各带自己的 handoff）
      const allKeys = [];
      const missing = [];
      for (const h of handoffs) {
        for (const key of h.keys) {
          if (!allKeys.includes(key)) allKeys.push(key);
          const dotRe = new RegExp(`\\.${key}\\b`);
          const bracketRe = new RegExp(`\\[\\s*['"]${key}['"]\\s*\\]`);
          if (!dotRe.test(pageJs) && !bracketRe.test(pageJs)) {
            missing.push(`${key}（apis/${name}.js:${h.line}）`);
          }
        }
      }

      if (missing.length === 0) {
        out.push(pass(rule, `${rule.name}: ${rel} 接口 '${name}' ${handoffs.length} 个 handoff.query [${allKeys.join(", ")}] 在接力页中均被引用`));
      } else {
        out.push(fail(rule, `接口 '${name}' handoff.query 传了 [${allKeys.join(", ")}]，但接力页 '${ppStr}' 中未引用 [${missing.join(", ")}]——参数名不匹配或页面忽略了该参数，用户点卡片进接力页时 handoff 意图丢失`, {
          file: relative(skillsPath, found.path),
          fix: `读接力页 ${ppStr}.js 的 onLoad 确认其读取的参数名，将 apis/${name}.js 中对应 handoff.query 的参数名改为页面实际读取的名称；或确认页面无需该参数时改为 handoff: { query: '' }`,
        }));
      }
    }
  }
  return out;
}

async function checkV019_DestructiveMarking(rule, _skillsPath, ctx = {}) {
  const out = [];
  if (!ctx.projectRoot) return out;
  let candidates;
  try { candidates = screenDestructiveCandidates(ctx.projectRoot); }
  catch { candidates = []; }

  const manifestPath = join(ctx.projectRoot, "cli-agent-run", "destructive-manifest.json");

  // 读现有 manifest，保留模型已做的判断
  const existing = {};
  try {
    const old = JSON.parse(await readFile(manifestPath, "utf-8"));
    for (const a of (old.apis || [])) existing[`${a.skill}/${a.apiName}`] = a;
  } catch {}

  // 合并：脚本初筛候选 + 保留模型判断
  const apis = candidates.map(c => {
    const key = `${c.skill}/${c.apiName}`;
    const old = existing[key];
    if (old && typeof old.destructive === "boolean") {
      return { skill: c.skill, apiName: c.apiName, hitKeyword: c.hitKeyword, hitField: c.hitField, destructive: old.destructive, destructiveReason: old.destructiveReason || "" };
    }
    return { skill: c.skill, apiName: c.apiName, hitKeyword: c.hitKeyword, hitField: c.hitField, destructive: null, destructiveReason: "" };
  });

  const manifest = { generatedAt: new Date().toISOString(), project: ctx.projectRoot, apis };
  try {
    const manifestDir = join(ctx.projectRoot, "cli-agent-run");
    await mkdir(manifestDir, { recursive: true });
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
  } catch {}

  if (candidates.length === 0) {
    out.push(pass(rule, `${rule.name}: 无接口命中敏感关键词，manifest 已落盘（空清单）`));
    return out;
  }
  const pending = apis.filter(a => a.destructive === null);
  if (pending.length > 0) {
    for (const a of pending) {
      out.push(fail(rule, `接口 '${a.apiName}'(${a.skill}) 的 ${a.hitField} 命中敏感关键词 '${a.hitKeyword}'，待模型判断是否真敏感——编辑 cli-agent-run/destructive-manifest.json 将 destructive 填为 true（真敏感，execute 跳过）或 false（误判，execute 放行）并填 destructiveReason`, {
        file: `${a.skill}/mcp.json`,
        fix: `编辑 cli-agent-run/destructive-manifest.json：destructive=true+destructiveReason（真敏感）或 destructive=false+destructiveReason（误判如只读查询）`,
      }));
    }
    return out;
  }
  const t = apis.filter(a => a.destructive === true).length;
  const f = apis.filter(a => a.destructive === false).length;
  out.push(pass(rule, `${rule.name}: ${apis.length} 个候选已全部判断（true=${t}, false=${f}），manifest 已落盘`));
  return out;
}

async function checkV020_SizeLimits(rule, _skillsPath, ctx = {}) {
  const out = [];
  const limits = rule.limits ?? {};
  const maxSkillMd = limits.skillMd ?? 16000;
  const maxAgentsMd = limits.agentsMd ?? 10000;
  const maxPageMeta = limits.pageMeta ?? 8000;
  const maxSkills = limits.maxSkills ?? 30;

  for (const skillDir of (ctx.skillDirs ?? [])) {
    const rel = ctx.projectRoot ? relative(ctx.projectRoot, skillDir) : skillDir;
    const mdPath = join(skillDir, "SKILL.md");
    let raw;
    try { raw = await readFile(mdPath, "utf-8"); }
    catch { continue; } // 文件不存在由 V014 负责
    const bytes = Buffer.byteLength(raw, "utf-8");
    if (bytes > maxSkillMd) {
      out.push(fail(rule, `${rel}/SKILL.md ${bytes} 字节，超过上限 ${maxSkillMd}`, {
        file: `${rel}/SKILL.md`,
        fix: `精简 SKILL.md（只保留：能力域定位 / 触发场景 / 不适用范围 / 前置条件 / 使用顺序 5 节；接口契约写在 mcp.json，不要在此重复）；当前超出 ${bytes - maxSkillMd} 字节。SKILL.md 只支持单文件，不能拆分引用其它 md`,
      }));
    } else {
      out.push(pass(rule, `${rule.name}: ${rel}/SKILL.md ${bytes}/${maxSkillMd} 字节`));
    }
  }

  if (!ctx.projectRoot) return out;
  let appJson;
  try { appJson = JSON.parse(await readFile(join(ctx.projectRoot, "app.json"), "utf-8")); }
  catch (e) { console.warn(`[V020] 读取 app.json 失败，跳过项目级上限校验: ${e.message}`); return out; }

  const skills = Array.isArray(appJson?.agent?.skills) ? appJson.agent.skills : [];
  if (skills.length > maxSkills) {
    out.push(fail(rule, `app.json 的 agent.skills 声明了 ${skills.length} 个 SKILL，超过上限 ${maxSkills}`, {
      file: "app.json",
      fix: `合并职责相近的 SKILL，使总数不超过 ${maxSkills}`,
    }));
  } else if (skills.length > 0) {
    out.push(pass(rule, `${rule.name}: agent.skills ${skills.length}/${maxSkills} 个`));
  }

  const extras = [
    { field: "instruction", value: appJson?.agent?.instruction, max: maxAgentsMd, label: "全局提示词" },
    { field: "pageMetadata", value: appJson?.agent?.pageMetadata, max: maxPageMeta, label: "页面元数据" },
  ];
  for (const { field, value, max, label } of extras) {
    if (typeof value !== "string" || !value.trim()) continue; // 未配置则跳过
    const relPath = value.trim().replace(/^\/+/, "");
    const abs = join(ctx.projectRoot, relPath);
    let raw;
    try { raw = await readFile(abs, "utf-8"); }
    catch (e) {
      out.push(fail(rule, `app.json 的 agent.${field} 指向 '${value}'，但该文件读取失败：${e.message}`, {
        file: "app.json",
        fix: `创建 ${relPath}，或移除 app.json 中的 agent.${field} 字段`,
      }));
      continue;
    }
    if (field === "pageMetadata") {
      try { JSON.parse(raw); }
      catch (e) {
        out.push(fail(rule, `${relPath} JSON 解析失败：${e.message}`, { file: relPath, fix: "修复 JSON 语法" }));
        continue;
      }
    }
    const bytes = Buffer.byteLength(raw, "utf-8");
    if (bytes > max) {
      out.push(fail(rule, `${relPath}（${label}）${bytes} 字节，超过上限 ${max}`, {
        file: relPath,
        fix: `精简内容至 ${max} 字节以内，当前超出 ${bytes - max} 字节`,
      }));
    } else {
      out.push(pass(rule, `${rule.name}: ${relPath} ${bytes}/${max} 字节`));
    }
  }

  return out;
}
/**
 * 提取 handoff.query 的参数名。
 *
 * 只认**返回值里的 handoff 属性**（`handoff: {` / `handoff : {` / `"handoff": {`），
 * 不认注释里出现的 "handoff" 字样——接口文档注释里几乎必然提到 handoff，
 * 用 `search(/\bhandoff\b/)` 取首个出现位置会命中注释，随后 indexOf('{')
 * 抓到的是函数签名的 `params = {}`，解析出空 handoff，导致本规则完全失效。
 *
 * 同样排除字符串字面量内的 handoff（如 console.log('handoff: {...}')）。
 */
/**
 * 提取接口实现里**所有** handoff.query 的参数名。
 *
 * 一个接口常有多个返回分支（空结果 / 正常结果 / 异常降级），每个分支都可能带自己的 handoff。
 * 只取第一个会漏检其余分支——参数名不匹配时用户点卡片进接力页，handoff 意图照样丢失。
 *
 * 只认**返回值里的 handoff 属性**（`handoff: {` / `"handoff": {`），不认注释里出现的
 * "handoff" 字样：接口文档注释里几乎必然提到 handoff，取首个出现位置会命中注释，
 * 随后 indexOf('{') 抓到的是函数签名的 `params = {}`，解析出空 handoff 导致规则完全失效。
 *
 * 返回 [{ keys: string[], line }]，按出现顺序。
 */
function extractAllHandoffQueryKeys(js) {
  const results = [];
  // 去掉注释，避免文档性说明里的 "handoff" 字样干扰
  // （不能剥除字符串/模板字符串——handoff.query 的值本身就是模板字符串
  //   `orderNo=${...}&payAmount=${...}`，剥掉内容后只剩空反引号，query 就取不到了）
  const code = js
    .replace(/\/\*[\s\S]*?\*\//g, (m) => " ".repeat(m.length))
    .replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));

  const handoffRe = /(?:^|[{,\s])["']?handoff["']?\s*:\s*\{/g;
  for (const m of code.matchAll(handoffRe)) {
    const braceIdx = code.indexOf("{", m.index + m[0].length - 1);
    if (braceIdx === -1) continue;
    const closeIdx = findMatchingBracket(code, braceIdx);
    if (closeIdx === -1) continue;
    const body = code.slice(braceIdx + 1, closeIdx);
    const qIdx = body.search(/\bquery\b\s*:/);
    if (qIdx === -1) continue;
    const strMatch = body.slice(qIdx).match(/['"`]([^'"`]+)['"`]/);
    if (!strMatch) continue;
    const queryString = strMatch[1].trim();
    if (!queryString) continue;
    const keySet = new Set();
    for (const pair of queryString.split("&")) {
      const eqIdx = pair.indexOf("=");
      const key = eqIdx === -1 ? pair.trim() : pair.slice(0, eqIdx).trim();
      if (key) keySet.add(key);
    }
    if (keySet.size) {
      results.push({
        keys: [...keySet],
        line: code.slice(0, m.index).split("\n").length,
      });
    }
  }
  return results;
}

/** 兼容旧调用点：取第一个 handoff 的参数名（扁平数组） */
function extractHandoffQueryKeys(js) {
  const all = extractAllHandoffQueryKeys(js);
  return all.length ? all[0].keys : [];
}

function collectAppPages(appJson) {
  const set = new Set();
  const trimSlash = s => String(s).replace(/^\/+/, "").replace(/\/+$/, "");
  if (Array.isArray(appJson?.pages)) {
    for (const p of appJson.pages) {
      if (typeof p === "string" && p.trim()) set.add(trimSlash(p));
    }
  }
  const subs = Array.isArray(appJson?.subPackages)
    ? appJson.subPackages
    : (Array.isArray(appJson?.subpackages) ? appJson.subpackages : []);
  for (const sp of subs) {
    if (!sp || typeof sp !== "object") continue;
    const root = typeof sp.root === "string" ? trimSlash(sp.root) : "";
    if (!root) continue;
    if (!Array.isArray(sp.pages)) continue;
    for (const p of sp.pages) {
      if (typeof p !== "string" || !p.trim()) continue;
      set.add(`${root}/${trimSlash(p)}`);
    }
  }
  return Array.from(set);
}


function groupFindings(findings) {
  const map = new Map(), standalone = [];
  for (const f of findings) {
    if (!f.file) { standalone.push(f); continue; }
    const key = [f.id, f.level, f.detail || "", f.fix || ""].join("\u0001");
    let g = map.get(key);
    if (!g) {
      g = { id: f.id, level: f.level, files: [] };
      if (f.detail) g.detail = f.detail;
      if (f.fix) g.fix = f.fix;
      map.set(key, g);
    }
    g.files.push(f.file);
  }
  const grouped = [...map.values()].map(g => {
    if (g.files.length === 1) return { id: g.id, level: g.level, file: g.files[0], ...(g.detail && { detail: g.detail }), ...(g.fix && { fix: g.fix }) };
    return g;
  });
  return [...grouped, ...standalone];
}

function compactFinding(r, ruleNameById) {
  const ruleName = ruleNameById[r.id] || "";
  let detail = r.message || "";
  if (ruleName && detail.startsWith(ruleName + ": ")) detail = detail.slice(ruleName.length + 2);
  if (r.file && detail.startsWith(r.file + " - ")) detail = detail.slice(r.file.length + 3);
  let fix = r.fix;
  if (fix && r.file) {
    fix = fix.replace(new RegExp("^在\\s*" + r.file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*中\\s*"), "");
  }
  return {
    id: r.id, level: r.level,
    ...(r.file && { file: r.file }),
    ...(detail && { detail }),
    ...(fix && { fix }),
  };
}

async function loadRules(customPath) {
  const builtin = structuredClone(BUILTIN_RULES);
  if (!customPath) return builtin;
  const custom = JSON.parse(await readFile(resolve(customPath), "utf-8"));
  const merge = (base, add = []) => {
    const m = new Map(base.map(r => [r.id, r]));
    for (const r of add) m.set(r.id, r);
    return [...m.values()];
  };
  return { rules: merge(builtin.rules, custom.rules), crossFileRules: merge(builtin.crossFileRules, custom.crossFileRules) };
}

function mapTargets(ruleSet, fn) {
  return {
    rules: ruleSet.rules.map(r => ({ ...r, targets: r.targets.map(fn), exclude: r.exclude?.map(fn) })),
    crossFileRules: ruleSet.crossFileRules,
  };
}

const stripSkillsPrefix = ruleSet => mapTargets(ruleSet, p => p.replace(/^skills\//, ""));

const adaptTargetsForSingleSkill = ruleSet => mapTargets(ruleSet, p => {
  const parts = p.split("/");
  return parts.length >= 2 && parts[0] === "*" ? parts.slice(1).join("/") : p;
});

async function resolveCliPath(userInput) {
  const candidates = (typeof userInput === "string" && userInput)
    ? [userInput]
    : [process.env.WECHAT_DEVTOOLS_CLI, process.env.WXA_CLI, DEFAULT_CLI_PATH]
        .filter(p => typeof p === "string" && p.length > 0);
  for (const p of candidates) {
    try { await access(p, FS.X_OK); return p; } catch {}
  }
  return null;
}

async function runBuildCheck(projectPath, { cliPath, timeoutMs = 180000 } = {}) {
  const startedAt = Date.now();
  const effectiveCliPath = await resolveCliPath(cliPath);
  if (!effectiveCliPath) {
    return { ran: false, success: false, stage: "unknown", durationMs: 0, message: `跳过：未找到微信开发者工具 CLI（已尝试 --cli-path / $WECHAT_DEVTOOLS_CLI / $WXA_CLI / 默认路径 ${DEFAULT_CLI_PATH}）。请通过 --cli-path <cli 绝对路径> 或环境变量 WECHAT_DEVTOOLS_CLI 指定后重试。`, logTail: "", exitCode: 0 };
  }

  const workDir = join(tmpdir(), `wxa-validate-build-${randomUUID()}`);
  await mkdir(workDir, { recursive: true });
  const infoFile = join(workDir, "info.json"), qrFile = join(workDir, "qr.png");

  let raw;
  try {
    raw = await runCli(effectiveCliPath, [
      "preview", "--project", resolve(projectPath),
      "--info-output", infoFile, "--qr-output", qrFile, "--qr-format", "base64",
    ], timeoutMs);
  } catch (err) {
    return { ran: true, success: false, stage: "unknown", durationMs: Date.now() - startedAt, message: `CLI 启动失败: ${err.message}`, logTail: "", exitCode: -1 };
  } finally {
    unlink(infoFile).catch(() => {});
    unlink(qrFile).catch(() => {});
  }

  const combined = (raw.stdout || "") + "\n" + (raw.stderr || "");
  const durationMs = Date.now() - startedAt;
  const logTail = combined.split(/\r?\n/).filter(Boolean).slice(-20).join("\n");

  const compileSignals = [
    /compile\s+(error|fail|failed)/i, /SyntaxError/, /Unexpected token/i, /Unterminated/i,
    /\[error\][^\n]*(compile|wxml|wxss|wxs|parser|syntax|模板|语法)/i,
    /✖\s*preparing/i, /✖\s*compile/i,
  ];
  const reachedUpload = /(^|\n)\s*[-✔✖]?\s*Upload(ing)?/i.test(combined) || /doUpload/.test(combined);
  const reachedPreview = /(^|\n)\s*[-✔✖]?\s*preview\b/i.test(combined);
  const hasCompileFail = compileSignals.some(re => re.test(combined));
  const hasAnyError = /\[error\]/i.test(combined) || raw.code !== 0 || raw.timedOut;

  if (raw.timedOut) return { ran: true, success: false, stage: "timeout", durationMs, message: `CLI 在 ${timeoutMs}ms 内未完成（可能是 preview 卡住或网络慢）；如需更长时间请加 --build-timeout <ms>`, logTail, exitCode: raw.code };
  if (hasCompileFail) return { ran: true, success: false, stage: "compile", durationMs, message: "编译失败（存在语法或编译错误）", logTail, exitCode: raw.code };
  if (reachedUpload) {
    const uploadFailed = /Error: 上传失败|✖\s*Upload/i.test(combined);
    return { ran: true, success: true, stage: "upload", durationMs,
      message: uploadFailed ? "编译通过；上传阶段失败（与本地代码编译无关，仅供参考）" : "编译通过且已生成预览二维码",
      logTail, exitCode: raw.code };
  }
  if (reachedPreview && !hasAnyError) return { ran: true, success: true, stage: "preview", durationMs, message: "编译通过（preview 阶段完成）", logTail, exitCode: raw.code };
  if (hasAnyError) return { ran: true, success: false, stage: "unknown", durationMs, message: "CLI 返回非预期错误，未识别到明确阶段", logTail, exitCode: raw.code };
  return { ran: true, success: true, stage: "unknown", durationMs, message: "CLI 未报编译错误", logTail, exitCode: raw.code };
}

async function ensureValidateIgnoreConfig(projectRoot) {
  const configPath = join(projectRoot, "project.config.json");
  try {
    const raw = await readFile(configPath, "utf-8");
    const config = JSON.parse(raw);
    
    const packOptions = (config.packOptions && typeof config.packOptions === "object") ? config.packOptions : {};
    const packIgnore = Array.isArray(packOptions.ignore) ? packOptions.ignore.slice() : [];
    const packTarget = { type: "folder", value: "cli-agent-run" };
    const packExists = packIgnore.some(it => it?.type === packTarget.type && it?.value === packTarget.value);
    
    const watchOptions = (config.watchOptions && typeof config.watchOptions === "object") ? config.watchOptions : {};
    const watchIgnore = Array.isArray(watchOptions.ignore) ? watchOptions.ignore.slice() : [];
    const watchPattern = "cli-agent-run/**/*";
    const watchExists = watchIgnore.includes(watchPattern);
    
    if (packExists && watchExists) {
      return { changed: false, added: [] };
    }
    
    const added = [];
    if (!packExists) { packIgnore.push(packTarget); added.push({ scope: "packOptions", ...packTarget }); }
    if (!watchExists) { watchIgnore.push(watchPattern); added.push({ scope: "watchOptions", value: watchPattern }); }
    
    config.packOptions = { ...packOptions, ignore: packIgnore };
    config.watchOptions = { ...watchOptions, ignore: watchIgnore };
    await writeFile(configPath, JSON.stringify(config, null, 2) + (raw.endsWith("\n") ? "\n" : ""), "utf-8");
    return { changed: true, added };
  } catch (err) {
    return { changed: false, added: [], reason: `跳过配置同步: ${err.message}` };
  }
}

async function loadSubPackageRoots(projectRoot) {
  try {
    const appJson = JSON.parse(await readFile(join(projectRoot, "app.json"), "utf-8"));
    const list = [...(appJson.subPackages || []), ...(appJson.subpackages || [])];
    const roots = [];
    for (const s of list) {
      const root = typeof s === "string" ? s : s?.root;
      if (root) roots.push(resolve(projectRoot, root));
    }
    return [...new Set(roots)];
  } catch {
    return [];
  }
}

async function discoverSkillDirsFromProject(projectRoot) {
  const dirs = [];
  try {
    const appJson = JSON.parse(await readFile(join(projectRoot, "app.json"), "utf-8"));
    const skills = appJson?.agent?.skills;
    if (Array.isArray(skills)) {
      for (const s of skills) {
        const p = typeof s === "string" ? s : s?.path;
        if (!p) continue;
        const abs = resolve(projectRoot, p);
        if (await isSkillRoot(abs)) dirs.push(abs);
      }
    }
  } catch {}
  if (dirs.length === 0) {
    for (const candidate of ["metaServicePkg", "skills"]) {
      const abs = join(projectRoot, candidate);
      if (await isSkillRoot(abs)) dirs.push(abs);
      else {
        try {
          for (const e of await readdir(abs, { withFileTypes: true })) {
            if (e.isDirectory() && await isSkillRoot(join(abs, e.name))) dirs.push(join(abs, e.name));
          }
        } catch {}
      }
    }
  }
  return [...new Set(dirs)];
}

export async function validate(projectPath, opts = {}) {
  const projectRoot = resolve(projectPath);
  if (!await exists(join(projectRoot, "project.config.json"))) {
    throw new Error(`${projectRoot} 下未找到 project.config.json，请传入小程序项目根目录`);
  }

  const ignoreSync = await ensureValidateIgnoreConfig(projectRoot);

  const skillDirs = await discoverSkillDirsFromProject(projectRoot);
  if (skillDirs.length === 0) {
    throw new Error(`未在 ${projectRoot}/app.json 的 agent.skills 中发现 skill 分包；也未在 metaServicePkg/ 或 skills/ 下找到合法 skill 目录`);
  }

  const subPkgRoots = await loadSubPackageRoots(projectRoot);
  const packageRootOf = (skillDir) => {
    const cands = subPkgRoots.filter(r => skillDir === r || skillDir.startsWith(r + sep));
    if (cands.length) return cands.sort((a, b) => b.length - a.length)[0];
    const parent = dirname(skillDir);
    return parent && parent !== skillDir ? parent : skillDir;
  };

  const ruleSet = stripSkillsPrefix(await loadRules(opts.rules));
  const ruleDict = {};
  for (const r of [...ruleSet.rules, ...ruleSet.crossFileRules]) ruleDict[r.id] = { stage: r.stage, level: r.level, name: r.name };
  const ruleNameById = Object.fromEntries(Object.entries(ruleDict).map(([k, v]) => [k, v.name]));

  const skillsByPkg = new Map();
  for (const skillDir of skillDirs) {
    const pkgRoot = packageRootOf(skillDir);
    if (!skillsByPkg.has(pkgRoot)) skillsByPkg.set(pkgRoot, []);
    skillsByPkg.get(pkgRoot).push(skillDir);
  }
  const sharedDirsByPkg = new Map();
  for (const [pkgRoot, skills] of skillsByPkg) {
    const dirs = [];
    try {
      for (const e of await readdir(pkgRoot, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const abs = join(pkgRoot, e.name);
        if (skills.includes(abs)) continue;
        if (await isSkillRoot(abs)) continue;
        dirs.push(abs);
      }
    } catch {}
    if (dirs.length) sharedDirsByPkg.set(pkgRoot, dirs);
  }

  const all = [];
  const localRuleSet = adaptTargetsForSingleSkill(ruleSet);
  const projectLevelRuleIds = new Set(["V016", "V019", "V020"]);
  for (const skillDir of skillDirs) {
    const pkgRoot = packageRootOf(skillDir);
    const allSkillRoots = skillsByPkg.get(pkgRoot) || [skillDir];
    for (const r of localRuleSet.rules) all.push(...await checkSingleRule(r, skillDir, { packageRoot: pkgRoot, allSkillRoots }));
    for (const r of localRuleSet.crossFileRules) {
      if (projectLevelRuleIds.has(r.id)) continue;
      all.push(...await checkCrossFileRule(r, skillDir, { projectRoot }));
    }
  }
  for (const r of localRuleSet.crossFileRules) {
    if (!projectLevelRuleIds.has(r.id)) continue;
    all.push(...await checkCrossFileRule(r, null, { projectRoot, skillDirs }));
  }

  const sharedRuleIds = new Set(["V001"]);
  const sharedRules = localRuleSet.rules.filter(r => sharedRuleIds.has(r.id));
  for (const [pkgRoot, sharedDirs] of sharedDirsByPkg) {
    const allSkillRoots = skillsByPkg.get(pkgRoot) || [];
    for (const sharedDir of sharedDirs) {
      for (const r of sharedRules) {
        all.push(...await checkSingleRule(r, sharedDir, { packageRoot: pkgRoot, allSkillRoots }));
      }
    }
  }

  const fails = all.filter(r => r.status === "fail");
  const passes = all.filter(r => r.status === "pass");

  const passedByRule = {};
  for (const r of passes) {
    const e = passedByRule[r.id] || { id: r.id, name: ruleNameById[r.id] || r.id, count: 0 };
    e.count++;
    passedByRule[r.id] = e;
  }

  const staticErrors = fails.filter(r => r.level === "error").length;
  let build;
  if (staticErrors > 0) {
    build = { ran: false, success: false, stage: "unknown", durationMs: 0, message: `跳过：静态校验存在 ${staticErrors} 个 error，修复后会自动重新触发`, logTail: "", exitCode: 0 };
  } else {
    build = await runBuildCheck(projectRoot, { cliPath: opts.cliPath, timeoutMs: opts.buildTimeoutMs ?? 180000 });
  }

  return {
    timestamp: new Date().toISOString(),
    projectPath: projectRoot,
    skillDirs: skillDirs.map(d => relative(projectRoot, d)),
    ignoreSync,
    summary: {
      total: all.length, passed: passes.length, failed: fails.length,
      errors: fails.filter(r => r.level === "error").length,
      warnings: fails.filter(r => r.level === "warning").length,
      buildStatus: build ? (build.ran ? (build.success ? "pass" : "fail") : "skipped") : null,
    },
    rules: ruleDict,
    results: groupFindings(fails.map(r => compactFinding(r, ruleNameById))),
    passedSummary: Object.values(passedByRule).sort((a, b) => a.id.localeCompare(b.id)),
    build,
  };
}

function printSummary(report, outputPath) {
  const { summary, results, passedSummary = [], rules = {}, build, projectPath, skillDirs = [], ignoreSync } = report;
  console.log(`[validate] project=${projectPath}  skills=[${skillDirs.join(", ")}]  ${report.timestamp}`);
  console.log(`total=${summary.total} passed=${summary.passed} failed=${summary.failed} errors=${summary.errors} warnings=${summary.warnings}`);

  if (ignoreSync) {
    if (ignoreSync.changed && Array.isArray(ignoreSync.added) && ignoreSync.added.length) {
      const groups = { packOptions: [], watchOptions: [] };
      for (const it of ignoreSync.added) {
        if (it.scope === "packOptions") groups.packOptions.push(`${it.type}:${it.value}`);
        else if (it.scope === "watchOptions") groups.watchOptions.push(it.value);
      }
      const parts = [];
      if (groups.packOptions.length) parts.push(`packOptions.ignore +${groups.packOptions.length} [${groups.packOptions.join(", ")}]`);
      if (groups.watchOptions.length) parts.push(`watchOptions.ignore +${groups.watchOptions.length} [${groups.watchOptions.join(", ")}]`);
      console.log(`project.config.json: ${parts.join(" / ")}（避免循环编译）`);
    } else if (ignoreSync.reason) {
      console.log(`project.config.json: 跳过同步 - ${ignoreSync.reason}`);
    }
  }

  if (passedSummary.length) {
    console.log(`Passed (by rule): ${passedSummary.map(p => `${p.id}:${p.count}`).join("  ")}`);
  }

  if (results.length) {
    console.log("\nFailed:");
    for (const r of results) {
      const ruleName = rules[r.id]?.name || "";
      console.log(`  [${r.level.toUpperCase()}] ${r.id}${ruleName ? " " + ruleName : ""}${r.detail ? " - " + r.detail : ""}`);
      if (r.file) console.log(`       @ ${r.file}`);
      else if (Array.isArray(r.files)) for (const f of r.files) console.log(`       @ ${f}`);
      if (r.fix) console.log(`       fix: ${r.fix}`);
    }
  }

  if (build) {
    if (!build.ran) {
      console.log(`\nBuild: SKIPPED - ${build.message}`);
    } else {
      const status = build.success ? "PASS" : "FAIL";
      console.log(`\nBuild: ${status} [stage=${build.stage}, ${(build.durationMs / 1000).toFixed(1)}s] - ${build.message}`);
      if (!build.success && build.logTail) {
        console.log("Build log (last lines):");
        for (const l of build.logTail.split("\n")) console.log(`  > ${l}`);
      }
    }
  }

  console.log(`\nreport: ${outputPath}`);
  const buildFail = build && build.ran && !build.success;
  if (summary.errors > 0 || buildFail) {
    const bits = [];
    if (summary.errors > 0) bits.push(`${summary.errors} errors`);
    if (buildFail) bits.push(`build ${build.stage} failed`);
    console.log(`RESULT: FAIL (${bits.join(", ")})`);
  } else if (summary.warnings > 0) {
    console.log(`RESULT: PASS with ${summary.warnings} warnings`);
  } else {
    console.log("RESULT: PASS");
  }
}

// ---- CLI 入口（仅在直接执行本文件时运行；被 import 时只导出 BUILTIN_RULES / validate）----
const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const argv = process.argv.slice(2);
  const cli = { output: null, rules: null, cliPath: null, buildTimeout: null, projectPath: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = argv[i + 1];
    if (a === "--output" && next) cli.output = argv[++i];
    else if (a === "--rules" && next) cli.rules = argv[++i];
    else if (a === "--cli-path" && next) cli.cliPath = argv[++i];
    else if (a === "--build-timeout" && next) cli.buildTimeout = Number(argv[++i]);
    else if (!a.startsWith("--")) cli.projectPath = a;
  }
  if (!cli.projectPath) {
    console.error("usage: node validate.mjs <miniprogram-project-path> [--output <path>] [--rules <path>] [--cli-path <path>] [--build-timeout <ms>]");
    console.error("说明：<miniprogram-project-path> 指小程序项目根目录（含 project.config.json + app.json）；脚本自动从 app.json 的 agent.skills[].path 发现 skill 分包并只在分包范围内做静态校验，静态 0 error 后自动调用 cli preview 做编译校验。");
    process.exit(2);
  }

  const defaultOutput = join(resolve(cli.projectPath), "cli-agent-run", "validate-report.json");

  try {
    const report = await validate(cli.projectPath, {
      rules: cli.rules,
      cliPath: cli.cliPath,
      buildTimeoutMs: cli.buildTimeout,
    });
    const out = resolve(cli.output || defaultOutput);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, JSON.stringify(report, null, 2), "utf-8");
    printSummary(report, out);
    const buildFail = report.build && report.build.ran && !report.build.success;
    process.exit(report.summary.errors > 0 || buildFail ? 1 : 0);
  } catch (err) {
    console.error("validate error:", err.message);
    process.exit(2);
  }
}
