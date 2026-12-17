# Security Policy

## Reporting a Vulnerability

如果您发现安全漏洞（例如 SSRF 绕过、鉴权漏洞、XSS 或令牌泄露路径），**请不要创建公开 Issue**。

请通过电子邮件私下报告：

- **联系邮箱**：`masterhulab@gmail.com`
- **邮件标题**：`[SECURITY] SubGroup: <简短问题摘要>`
- **建议附带**：受影响版本（`_worker.js` 中的 `WORKER_VERSION`）、最小复现步骤及影响范围说明。

我们会在确认问题后优先修复，并与您同步修复方案与发布计划。

## Supported Versions

| Version | Supported |
|---|---|
| `1.0.x` (`master`) | ✅ 支持安全更新 |
| `< 1.0.0` | ❌ 不再维护 |

## Security Model & Known Boundaries

- **零依赖单文件运行**：无第三方运行时依赖供应链风险。
- **凭据与会话**：管理员密码经 PBKDF2-SHA256（150,000 次加盐迭代）派生存储，管理会话采用签名 `HttpOnly + SameSite=Strict` Cookie；所有令牌比对均使用常量时间比较 `safeEqual()`。
- **SSRF 防护**：上游订阅抓取前阻断回环、私有网段、云元数据及特殊 IPv6 映射地址，并在跟随 `30x` 重定向时对每一跳重新校验。
- **输出安全**：所有内联注入前端脚本的数据均经过 `<` / `>` / `&` 与行分隔符转义，并采用函数式替换避免 `$` 特殊字符污染；管理端与访客页面均下发严格 `Content-Security-Policy` 响应头。
- **边缘侧建议**：Worker 内置限流为 per-isolate 尽力而为计数，建议生产环境配合 **Cloudflare Rate Limiting Rule** 或 **Cloudflare Access** 与自定义域名使用，并确保 `SUB_TOKEN` 保持强随机值。
