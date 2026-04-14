# Challenge 1: Multi-Subject Auth & Session Demo

一个可本地运行的全栈演示项目，覆盖以下主体与认证能力：

- 主体：`Member` / `Community Staff` / `Platform Staff`
- 登录方式：`Password` / `OTP` / `Passkey (WebAuthn)`
- 会话能力：多设备并行登录、会话列表、按设备下线
- 可选 MFA：平台运营账号默认开启（第一因子后再验证 OTP）

## Stack 选择

- Backend: **Node.js + TypeScript + Express**
- Persistence: **JSON file** (`data/demo-db.json`)
- Passkey: **@simplewebauthn/server** + 浏览器原生 WebAuthn API
- Frontend: **静态 HTML + CSS + Vanilla JS**（便于教学演示、零构建）
- Test: **Vitest + Supertest**

选择原因：本地启动快、依赖轻、结构清晰、便于在面试中讲解认证设计与流程。

## 快速开始

```bash
npm install
npm run dev
```

默认地址：`http://localhost:3000`

### 生产式运行（可选）

```bash
npm run build
npm run start
```

## Demo 账号

页面会自动显示演示账号，也可直接使用：

1. `member` / `member.alice` / `Member123!`
2. `community_staff` / `community.bob` / `Community123!`
3. `platform_staff` / `platform.claire` / `Platform123!`（默认开启 MFA）

## Passkey 本地注意事项

- 请使用 `http://localhost:3000`，不要改成 IP（例如 `127.0.0.1`）
- WebAuthn 的 RP ID 默认是 `localhost`
- 若修改端口/域名，需同步设置环境变量：
  - `PORT`
  - `RP_ID`
  - `EXPECTED_ORIGIN`

示例：

```bash
PORT=4000 RP_ID=localhost EXPECTED_ORIGIN=http://localhost:4000 npm run dev
```

## 功能说明

### 1) 三类主体独立登录

前端登录面板中必须选择主体类型，后端按 `(subjectType, username)` 定位账号。

### 2) 多维凭证

- Password：`/api/auth/password/login`
- OTP：
  - 请求验证码：`/api/auth/otp/request`
  - OTP 登录：`/api/auth/otp/login`
- Passkey：
  - 注册 options：`/api/auth/passkey/register/options`
  - 注册 verify：`/api/auth/passkey/register/verify`
  - 登录 options：`/api/auth/passkey/login/options`
  - 登录 verify：`/api/auth/passkey/login/verify`

### 3) 可选 MFA

- 对 `mfaEnabled = true` 的账号，Password/Passkey 首因子通过后返回 `mfaRequired`
- 再调用 `/api/auth/mfa/verify` 完成登录

### 4) 多设备会话管理

- 登录时写入新会话，不会踢掉已有会话
- `GET /api/sessions` 查看当前账号所有设备会话
- `DELETE /api/sessions/:sessionId` 下线某个设备
- `POST /api/auth/logout` 退出当前会话

### 5) 演示可观测性

- `GET /api/admin/store` 查看服务端账号与活跃会话概览（仅演示用途）
- 前端页面内有“服务端概览 + 操作日志”区

## 项目结构

```text
src/
  app.ts                  # 应用装配与 API 路由
  server.ts               # 启动入口
  db/
    seed.ts               # 演示账号种子
    store.ts              # JSON 存储
  middleware/
    auth.ts               # Bearer Token 鉴权
  services/
    authService.ts        # 账号、密码、MFA challenge
    otpService.ts         # OTP 签发与消费
    passkeyService.ts     # WebAuthn options/verify
    sessionService.ts     # 会话签发与管理
  utils/
    crypto.ts
    time.ts
  types.ts

public/
  index.html
  styles.css
  app.js

tests/
  auth.test.ts
```

## 验证命令

```bash
npm run build
npm run test
```

## 安全说明（演示环境）

- OTP 会在 API 响应中回显，仅用于本地演示
- `api/admin/store` 无鉴权，仅演示可视化
- 正式环境应接入短信/邮件 OTP、审计日志、限流、IP/设备风控、CSRF/CORS 策略、密钥管理等
