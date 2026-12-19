<div align="center">

# 🚀 SubGroup

部署在 Cloudflare Workers 上的单文件订阅聚合与分组工具

[![CI](https://github.com/masterhulab/cf-sub-group/actions/workflows/ci.yml/badge.svg)](https://github.com/masterhulab/cf-sub-group/actions/workflows/ci.yml)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Tests: 911 Passed](https://img.shields.io/badge/Tests-911%20Passed-success.svg)](#-本地开发与测试)
[![Zero Dependencies](https://img.shields.io/badge/Runtime%20Deps-0-brightgreen.svg)](#-简介)

[主要功能](#-主要功能) • [界面预览](#-界面预览) • [部署指南](#-部署指南) • [客户端接入](#-客户端接入) • [环境变量](#-环境变量与参数) • [安全说明](#-安全说明)

</div>

---

## 📖 简介

**SubGroup** 运行在 Cloudflare Workers 上，用于把多个上游机场订阅和手动节点合并成一条订阅链接。它会在边缘完成协议解析、脏节点过滤、地区与倍率分组以及格式转换，并根据客户端 `User-Agent` 返回对应的配置格式。

运行时逻辑全部包含在单个 `_worker.js` 文件中，**没有第三方运行时依赖，也无需构建步骤**。可以直接在 Cloudflare Dashboard 粘贴部署，也可以通过 Wrangler CLI 管理。

```text
 ┌─────────────────┐     ┌─────────────────┐
 │ 上游订阅链接     │     │ 手动节点链接     │
 └────────┬────────┘     └────────┬────────┘
          │                       │
          └───────────┬───────────┘
                      ▼
        ┌───────────────────────────┐
        │     SubGroup Worker       │
        │  • 多协议解析与残缺过滤    │
        │  • 地区与倍率自动分组      │
        │  • 分享令牌与权限控制      │
        │  • 中英双语 Web 管理页     │
        └─────────────┬─────────────┘
                      │
        ┌─────────────┼─────────────┬─────────────┐
        ▼             ▼             ▼             ▼
   Clash YAML     Sing-box      Base64 订阅     Raw 明文
 (Mihomo / Verge) (sing-box)  (Shadowrocket) (纯协议链接)
```

---

## ✨ 主要功能

### 🌐 协议解析与过滤
- 支持 `VLESS`（XTLS / Reality / WS / gRPC）、`VMess`、`Shadowsocks`（SIP002 / obfs / v2ray-plugin）、`ShadowsocksR`、`Trojan`、`Hysteria`、`Hysteria 2`、`TUIC v5`、`AnyTLS`、`SOCKS5` 与 `HTTP`。
- 支持解析上游 Clash YAML，还原嵌套的 `reality-opts`、`ws-opts`、`grpc-opts` 与 `alpn` 字段，并支持将 Clash 节点无损转换输出为 Base64 / Raw 订阅。
- 容忍节点名称中的非标准 `%` 字符（如 `50%OFF`），同时过滤缺少 `uuid`、`password` 或 `method` 的残缺节点，避免单个坏节点导致客户端整份配置加载失败。

### 🧩 地区与倍率分组
- 内置 29 个常见国家与地区的预编译正则表（支持中英文、ISO 代码及编号模式），也支持在后台通过自定义 JSON 地区表覆盖。
- 自动提取节点名中的流量倍率（如 `0.1x`、`0.6倍率`、`2倍`），按阈值拆分子组并将小众节点归并至基础组或「其他」，保证分组前后节点总数一致且不重名。

### 🛡️ 令牌权限与 KV 写入节流
- **主订阅令牌（`SUB_TOKEN`）**：拉取全量节点与全部输出格式。
- **分享令牌（`share:<id>:<secret>`）**：可按需限定可见分组、允许格式、有效期与最大使用次数，支持随时禁用或重置密钥。
- 分享令牌的 `uses` 计数在内存中累计，按 5 分钟窗口合并写入 KV，减少对免费版每日 KV 写入额度的消耗。

### 🎨 Web 管理控制台与访客页
- 四个页面均支持手动切换浅色 / 深色 / 跟随系统主题（本地持久化防闪烁）与中英双语切换，兼容桌面端与移动端。
- 概览页提供 4 张带单位的 KPI 跳转卡、主订阅门户快捷入口、离线纯 JS SVG 二维码弹窗与 10 项对称配置摘要；来源页与规则页支持条数统计及正则 / 地区表 JSON 实时校验；高级选项为 `SUB_TOKEN` 提供一键复制与显隐切换，备份页支持直接选择本地 `.json` 文件导入。
- 内置抓取测试面板，在不修改服务端配置的前提下展示抓取耗时、结构化流量信息、丢弃残缺节点明细、分组柱状图与各格式体积，支持一键复制单组订阅链接，并提供可按分组/协议/关键词筛选的**脱敏节点明细**及 **Clash / Sing-box / Base64 / Raw 配置预览与复制下载**；支持在线修改管理员密码与弱令牌警告。
- 浏览器打开有效订阅链接时展示订阅者门户，支持 Clash / Sing-box / Shadowrocket 一键唤起导入、离线多格式扫码订阅、单格式复制/打开与折叠式客户端快速接入指引（自动遵循分享令牌格式白名单）；登录页、门户页与提示页支持统一配置 GitHub / Telegram / 自定义外链及默认关闭的可选推荐展示卡片。

---

## 🖼️ 界面预览

### 管理控制台（浅色 / 深色）

![Admin Overview Light](./docs/assets/admin-overview-light.png)

![Admin Overview Dark](./docs/assets/admin-overview-dark.png)

### 订阅者门户

![Subscriber Portal](./docs/assets/subscriber-portal.png)

---

## 🚀 部署指南

### 方式一：Cloudflare Dashboard（无需本地环境）

1. 登录 Cloudflare 控制台，进入 **Compute (Workers) > Workers & Pages**，点击 **Create Worker**。
2. 填写 Worker 名称并点击 **Deploy**。
3. 点击 **Edit code**，用本仓库 `_worker.js` 的完整内容替换默认代码，点击 **Save and deploy**。
4. **绑定 KV 命名空间**：
   - 在 **Storage & Databases > KV** 新建命名空间（例如命名为 `CFSUB_KV`）。
   - 返回 Worker 的 **Settings > Bindings**，新增 KV Namespace Binding：Variable name 填 `CFSUB_KV`，选择刚创建的命名空间并保存。
5. 浏览器打开 `https://你的域名.workers.dev/admin`，按页面提示初始化管理员密码（至少 8 位，包含字母、数字和符号）。

> ⚠️ 首次进入控制台后，请到「高级选项」设置强随机的 `SUB_TOKEN`。留空时任何拿到 URL 的人都可以拉取订阅。

---

### 方式二：Wrangler CLI

```bash
# 1. 克隆仓库并安装开发依赖
git clone https://github.com/masterhulab/cf-sub-group.git
cd cf-sub-group
npm ci

# 2. 从模板生成本地配置（均已被 .gitignore 忽略，不会提交）
#    wrangler.toml 为 wrangler dev / deploy 必备；.dev.vars 为可选的本地变量覆盖文件
cp wrangler.toml.example wrangler.toml
cp .dev.vars.example .dev.vars

# 3. 创建 KV 命名空间并把输出的 id 填入 wrangler.toml
npx wrangler kv namespace create "CFSUB_KV"
npx wrangler kv namespace create "CFSUB_KV" --preview

# 4. 本地运行
npm run dev           # 带完整登录认证
npm run dev:noauth    # localhost 免密访问管理页
npm run dev:sandbox   # 独立端口 8788 与本地持久化目录

# 5. 部署
npm run deploy
```

---

## 📱 客户端接入

默认会根据客户端 `User-Agent` 自动选择输出格式，也可以通过 `format` 或 `group` 参数指定：

```text
https://你的域名/?token=<SUB_TOKEN或分享令牌>[&format=clash|singbox|base64|raw][&group=分组名]
```

| 客户端 | 建议配置 |
|---|---|
| **Clash Verge / Mihomo Party / Stash** | 订阅 → 新建 URL → 填入 `...?token=你的令牌`（或 `&format=clash`） |
| **Sing-box (GUI / SFI / SFA)** | Remote Profile → 填入 `...?token=你的令牌&format=singbox` |
| **Shadowrocket** | 添加订阅 → 填入 `...?token=你的令牌&format=base64` |
| **Quantumult X** | 引用（订阅）→ 添加 → 填入 `...?token=你的令牌&format=base64` |
| **v2rayN / v2rayNG / Nekoray / Hiddify** | 订阅设置 → 添加链接并更新 |

---

## ⚙️ 环境变量与参数

可在 `wrangler.toml` 或 Cloudflare 控制台 **Settings > Variables** 配置默认值。**管理页保存到 KV 的配置会覆盖同名环境变量。**

| 变量名 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `SUB_TOKEN` | String | 空 | 主订阅令牌，留空代表不校验访问令牌 |
| `SUB_URLS` | String | 空 | 上游订阅 URL 列表（每行一条，兼容逗号分隔） |
| `MANUAL_NODES` | String | 空 | 手动节点链接（每行一条） |
| `SUB_NAME` | String | `SubGroup` | 订阅名称与默认策略组名 |
| `GROUP_MIN` | Number | `3` | 地区节点数少于该值时并入「其他」 |
| `GROUP_SUB_MIN` | Number | `2` | 倍率子组节点数少于该值时并入基础地区组 |
| `INCLUDE` / `EXCLUDE` | String | 空 | 保留 / 排除正则，每行一条 |
| `RULES` | String | 空 | 自定义 Clash 分流规则，每行一条 |
| `CACHE_TTL` | Number | `600` | 边缘缓存秒数，`0` 为不缓存 |
| `RENAME` | Boolean | `on` | 是否重命名为 `地区倍率-序号` |
| `EMOJI` | Boolean | `on` | 是否为地区和节点添加国旗 Emoji |
| `KEEP_NAME` | Boolean | `off` | 重命名时是否保留原节点名后缀 |
| `UA` | String | `clash-verge/v1.3.8` | 拉取上游订阅时的 User-Agent |
| `GEOIP` | String | `off` | 设为 `ip-api` 时对未识别地区且主机为 IP 的节点查询归属地（明文 HTTP，单次上限 120 个） |
| `SESSION_TTL` | Number | `30` | 管理会话有效期（分钟） |
| `SESSION_SECRET` | String | 自动生成 | 会话签名密钥；留空时由 KV 自动生成 |
| `DEV_NO_AUTH` | Number | `0` | 仅对 `localhost` 生效，设为 `1` 免密进后台 |

查询与路径参数：
- `token`：主令牌或分享令牌 `share:<id>:<secret>`。
- `format`：`clash`、`singbox`、`base64` 或 `raw`（亦支持 `/clash` 等路径形式）。
- `group`：仅输出指定分组内的节点。

---

## 🔒 安全说明

- **SSRF 防护**：请求上游 URL 前拦截回环地址、私网段、云元数据地址与各类 IPv6 内部映射段，并在 `30x` 重定向时逐跳复检。
- **鉴权与会话**：管理员密码经 PBKDF2-SHA256（150,000 次加盐迭代）存储，会话使用 `HttpOnly + SameSite=Strict` 签名 Cookie，令牌比对使用常量时间函数 `safeEqual()`。
- **页面与回显安全**：所有内联到前端脚本的 JSON 数据均经过 `<` / `>` / `&` 与行分隔符转义，并采用函数式替换避免 `$` 污染；管理页与访客页均下发 `Content-Security-Policy`、`X-Frame-Options: DENY` 与 `X-Content-Type-Options: nosniff`。
- **边缘防护建议**：内置登录限流基于单 isolate 内存计数，生产部署建议配合 Cloudflare **Rate Limiting Rule** 或 **Cloudflare Access**，并绑定自定义域名。

漏洞报告方式与详细安全边界见 [SECURITY.md](./SECURITY.md)。

---

## 🧪 本地开发与测试

仓库包含五套不依赖浏览器的测试脚本，当前共 **911** 项检查与测试通过：

```bash
npm run lint   # JS 语法检查
npm run check  # 静态与内联脚本编译检查 (74 项)
npm test       # 运行全部测试套件 (911 项)
```

| 文件 | 覆盖内容 | 数量 |
|---|---|---|
| `test/check.mjs` | 语法、LF 行尾、模板闭合、内联脚本编译、XSS 转义、i18n 对齐、主题与静态 QR 守卫、CSS 变量完整性 | 74 |
| `test/core.test.mjs` | 协议解析、异常链接拦截、地区/倍率识别、分组守恒、各格式渲染、纯 JS SVG 二维码校验、SSRF 与签名函数 | 299 |
| `test/regression.test.mjs` | include/exclude/rules 生效、脏节点拦截与测试诊断、受限门户权限过滤、KV 写入节流、响应头与 YAML 转义 | 69 |
| `test/integration.test.mjs` | 管理 API、异常体/未知 action/重定向 SSRF/KV 容错、节点明细脱敏与配置预览、分享令牌与双语门户 | 195 |
| `test/ui.test.mjs` | 使用 `node:vm` 与 DOM 桩件执行四个页面的内联前端脚本、主题/语言切换、节点筛选预览与按钮交互 | 274 |

---

## 🤝 参与贡献 & 📄 许可证

- 贡献约束与提交流程见 [CONTRIBUTING.md](./CONTRIBUTING.md)，版本变更见 [CHANGELOG.md](./CHANGELOG.md)。
- 本项目使用 [MIT License](./LICENSE)。页脚署名与默认社交链接由 `_worker.js` 顶部的 `AUTHOR_NAME`、`AUTHOR_EMAIL`、`REPO_URL`、`HOMEPAGE_URL`、`TELEGRAM_URL` 统一控制。
