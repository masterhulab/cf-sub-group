# Contributing to SubGroup

欢迎参与 **SubGroup** 的改进与共建！提交代码或文档前，请阅读以下核心约束与开发流程。

## 核心工程约束

1. **零运行时依赖（Zero Runtime Dependencies）**
   `_worker.js` 必须保持纯原生 Web Standard / Cloudflare Workers API，**禁止引入任何 `dependencies`**，确保用户可以直接单文件粘贴部署到 Cloudflare Dashboard。
2. **单文件入口约束**
   运行时逻辑统一维护在 `_worker.js`；禁止新增会影响 workerd 入口校验的声明式具名导出（文件末尾仅保留供本地测试使用的 `export { ... }`）。
3. **跨平台换行与代码规范**
   - 统一使用 **UTF-8** 编码与 **Linux LF (`\n`)** 换行符（仓库已配置 `.gitattributes` 与 `.editorconfig`）。
   - 修改前端界面需同步维护中英双语字典（`zh` / `en` 键完全对齐）、浅色/深色主题可读性以及移动端窄屏适配。
   - 任何涉及外部请求的功能必须经过 `isSafeUrl()` 公网白名单校验，防止 SSRF。

## 本地开发与验证

```bash
# 1. 安装开发依赖（仅 wrangler）
npm ci

# 2. 从模板生成本地配置（均已被 .gitignore 忽略，不会提交）
# - wrangler.toml：使用 wrangler dev / deploy 时必备
# - .dev.vars：可选，用于在本地覆盖环境变量与密钥
cp wrangler.toml.example wrangler.toml
cp .dev.vars.example .dev.vars

# 3. 本地运行（带完整登录认证流程）
npm run dev

# 本地 UI 调试（localhost 免密进入管理控制台）
npm run dev:noauth

# 4. 运行全部测试（静态检查 + 单元 + 回归 + 集成 + UI 冒烟）
npm test
```

## 提交规范

- 每次提交尽量保持单一职责、解耦原子化。
- 提交信息建议使用 Conventional Commits + Emoji 格式（如 `✨ feat: ...`、`🐛 fix: ...`、`📝 docs: ...`、`✅ test: ...`）。
- 提交前确保 `npm run lint` 与 `npm test` 全部通过（0 失败）。
