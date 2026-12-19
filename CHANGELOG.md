# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - Unreleased

### Added
- Test workbench **Node Explorer** with live group, protocol and keyword filtering on sanitized node details (strictly omitting credentials/raw URIs, capped at 200 entries).
- Test workbench **Config Preview & Download** supporting Clash YAML, Sing-box JSON, Base64 and Raw outputs (64 KB preview cap with truncation warning, copy and file download).

## [1.0.0] - 2026-12-17

### Added
- Multi-protocol subscription parser supporting VLESS, VMess, Shadowsocks, ShadowsocksR, Trojan, Hysteria, Hysteria 2, TUIC v5, AnyTLS, SOCKS5, HTTP and Clash YAML (with full URI reconstruction for Base64/Raw outputs).
- Region and traffic-multiplier grouping engine with precompiled region rules, custom region table override and node deduplication.
- Automatic output rendering for Clash YAML, Sing-box JSON, Base64 and Raw formats based on client User-Agent or query parameters.
- PBKDF2-SHA256 admin authentication, online admin password update, signed `HttpOnly` sessions, main `SUB_TOKEN` and scoped share tokens with 5-minute KV write throttling.
- Responsive bilingual (Chinese / English) admin console, subscriber portal, notice pages and optional affiliate showcase with live preview, plus persistent Light / Dark / System theme switching across all four pages.
- Offline pure-JS ISO/IEC 18004 SVG QR code generator (Byte mode, Level L, V1-V10) powering the subscriber portal QR panel and admin overview/share QR modals.
- Enhanced subscriber portal with one-click Clash / Sing-box / Shadowrocket import links (honoring share-token format allow-lists), per-format copy/open actions and a collapsible client setup guide.
- Admin console live regex and region-table JSON validation, source counters, `SUB_TOKEN` copy/mask controls, local `.json` file picker for config import, and test-workbench diagnostics (fetch latency, structured traffic summary, dropped-node samples and per-group copy links).
- Five browser-free test suites (`check`, `core`, `regression`, `integration`, `ui`; 898 checks) and GitHub Actions CI across Ubuntu and Windows.
