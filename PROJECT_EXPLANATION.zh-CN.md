# Challenge 1 项目详细讲解

## 1. 项目目标

本项目用于完成题目要求的“支持多主体的认证与会话管理系统”演示版实现。

题目要求：
- 支持三个主体：
  - 会员（Member）
  - 社区运营（Community Staff）
  - 平台运营（Platform Staff）
- 支持多设备登录
- 支持多种认证方式：OTP、Password、Passkey
- 可选 MFA
- 需要全栈、可演示

本项目选择做一个**本地可直接运行的全栈 Demo**，重点体现：
- 认证模型设计是否清晰
- 会话管理是否完整
- 多主体是否真正隔离
- 多凭证能力是否统一在一套系统中
- 前后端是否能真正联动演示

---

## 2. 技术选型

### 后端
- Node.js
- TypeScript
- Express

### 前端
- HTML
- CSS
- Vanilla JavaScript

### 数据存储
- JSON 文件持久化（`data/demo-db.json`）

### Passkey / WebAuthn
- `@simplewebauthn/server`
- 浏览器原生 WebAuthn API

### 测试
- Vitest
- Supertest

### 为什么这样选

这样选的核心原因是：
1. 本地启动成本低，方便对方快速运行
2. 不依赖复杂数据库环境，降低演示门槛
3. 代码量适中，结构清晰，适合面试或作业讲解
4. 同时可以把重点放在“认证设计”和“会话管理”上，而不是工程脚手架本身

---

## 3. 整体架构

项目采用**前后端分离但同服务托管**的轻量结构：

- 前端静态页面由 Express 直接托管
- 前端通过 `fetch` 调用后端 API
- 后端负责：
  - 账号识别
  - 密码校验
  - OTP 签发与消费
  - MFA challenge 管理
  - Passkey 注册与登录验证
  - Session 创建、查询、撤销、退出
- 数据落地到 JSON 文件，方便直接查看系统状态

可以理解成 4 层：

1. **路由层**：`src/app.ts`
   - 定义 API
   - 做参数检查
   - 调用 service
   - 组织响应结构

2. **服务层**：`src/services/*`
   - `authService.ts` 负责账号与 MFA challenge
   - `otpService.ts` 负责 OTP
   - `sessionService.ts` 负责会话管理
   - `passkeyService.ts` 负责 WebAuthn 流程

3. **存储层**：`src/db/store.ts`
   - 负责加载和保存 JSON 数据

4. **前端交互层**：`public/index.html` + `public/app.js`
   - 提供登录界面
   - 展示当前登录态
   - 展示会话列表
   - 展示服务端概览与操作日志

---

## 4. 数据模型设计

核心类型定义在 `src/types.ts`。

### 4.1 SubjectType

```ts
'member' | 'community_staff' | 'platform_staff'
```

这保证了系统从类型层面就明确区分三类主体，而不是只靠“角色字符串”临时判断。

### 4.2 Account

每个账号包含：
- 主体类型 `subjectType`
- 用户名 `username`
- 展示名 `displayName`
- 密码哈希 `passwordHash`
- 是否开启 MFA `mfaEnabled`
- Passkey 列表 `passkeys`
- 创建时间 `createdAt`

### 4.3 SessionRecord

每个会话包含：
- 会话 ID
- 所属账号 ID
- 主体类型
- token 的哈希值
- 设备 ID
- 设备名称
- User-Agent
- IP
- 登录方式 `authMethod`
- 创建时间、过期时间、最后活跃时间

这里有几个关键点：
- **token 只存 hash，不存明文**
- **一个账号可拥有多个 session**，因此天然支持多设备
- `authMethod` 会记录本次登录是 `password`、`otp`、`passkey`、`password+mfa` 还是 `passkey+mfa`

### 4.4 OtpCode

用于 OTP 和 MFA：
- 归属账号
- 用途：`login` 或 `mfa`
- 验证码内容
- 过期时间
- 是否已消费

### 4.5 WebAuthnChallenge / MfaChallenge

两个 challenge 模型分别用于：
- Passkey 注册/登录过程中的 challenge
- 首因子成功后等待 MFA 的临时 challenge

这样做的好处是：
- 可以把“首因子成功但还没真正完成登录”的中间态存下来
- 流程拆分清晰，便于扩展

---

## 5. 多主体设计是如何落地的

题目强调“多主体”，所以这里不是把所有人混成一个 users 表然后只给一个 role 字段，而是在登录逻辑里明确使用：

```ts
(subjectType, username)
```

作为定位账号的组合键。

也就是说：
- `member.alice` 在 `member` 主体下是一个账号
- 如果未来 `community_staff` 下也有同名用户名，系统不会混淆

在前端，用户必须先选择主体类型，再输入用户名和密码。
在后端，所有登录接口都会首先校验 `subjectType`。

这样做可以更清楚地表现“主体边界”，比单纯 role-based demo 更贴近题意。

---

## 6. Password 登录流程

接口：`POST /api/auth/password/login`

### 流程
1. 前端提交：
   - `subjectType`
   - `username`
   - `password`
   - `deviceLabel`
2. 后端用 `(subjectType, username)` 找到账号
3. 使用 `bcryptjs.compare` 校验密码
4. 如果账号开启 MFA：
   - 创建一个 `MfaChallenge`
   - 签发一个 MFA OTP
   - 返回 `mfaRequired = true`
5. 如果未开启 MFA：
   - 直接创建 session
   - 返回 token 和 session

### 为什么要先返回 mfaRequired 而不是直接完成登录

因为 MFA 的本质是“首因子通过后，还需要第二因子确认”，所以系统不能在首因子成功后立刻发最终登录态。这里用 challenge 显式表示“等待第二步”，逻辑更清楚，也更接近真实系统。

---

## 7. OTP 登录流程

接口：
- `POST /api/auth/otp/request`
- `POST /api/auth/otp/login`

### 流程
1. 用户先请求 OTP
2. 服务端生成 6 位验证码，保存到 `otpCodes`
3. 演示环境下直接把 OTP 回传给前端，方便本地测试
4. 用户输入 OTP 后调用登录接口
5. 后端校验：
   - 是否属于当前账号
   - purpose 是否为 `login`
   - 是否过期
   - 是否已经消费
6. 校验通过后创建 session

### 演示环境说明

为了降低测试成本，OTP 会在 API 响应里直接返回。这是为了本地 demo 演示方便，真实环境应该接短信、邮件或验证器渠道，而不是明文回显。

---

## 8. Passkey 登录与注册流程

Passkey 相关逻辑在 `src/services/passkeyService.ts`。

### 8.1 注册流程

接口：
- `POST /api/auth/passkey/register/options`
- `POST /api/auth/passkey/register/verify`

流程：
1. 前端请求 registration options
2. 后端调用 `generateRegistrationOptions`
3. 后端把 challenge 保存到 `webauthnChallenges`
4. 前端调用 `navigator.credentials.create()`
5. 前端把 credential 发回后端
6. 后端调用 `verifyRegistrationResponse`
7. 验证成功后，把 credential id、公钥、counter 等信息保存到账号的 `passkeys`

### 8.2 登录流程

接口：
- `POST /api/auth/passkey/login/options`
- `POST /api/auth/passkey/login/verify`

流程：
1. 前端请求 authentication options
2. 后端调用 `generateAuthenticationOptions`
3. 后端生成并保存 login challenge
4. 前端调用 `navigator.credentials.get()`
5. 前端提交 assertion 给后端
6. 后端调用 `verifyAuthenticationResponse`
7. 验证成功后更新 counter
8. 如果账号开启 MFA，则进入 MFA challenge
9. 否则直接创建 session

### 为什么要求通过 localhost 访问

WebAuthn 对 RP ID 和 Origin 有要求。这里将 RP ID 设为 `localhost`，因此 demo 最适合通过：

- `http://localhost:3000`

来访问，而不是 `127.0.0.1` 或局域网 IP。

---

## 9. MFA 设计

本项目把 MFA 设计为**可选的第二因子增强**。

默认：
- `platform_staff` 的种子账号开启 MFA
- 其他账号默认不开启 MFA

### 流程
1. Password 或 Passkey 首因子校验通过
2. 如果 `mfaEnabled === true`：
   - 创建一个 `MfaChallenge`
   - 签发一个 purpose 为 `mfa` 的 OTP
   - 返回 `mfaRequired`
3. 前端输入 OTP，调用 `/api/auth/mfa/verify`
4. 后端验证 challenge 和 OTP
5. 验证通过后创建最终 session

### 这样设计的优点
- 和首因子解耦
- 后续想把第二因子从 OTP 换成 TOTP、短信、邮件、Authenticator App 都容易扩展
- 容易在面试中讲解成标准的 2-step sign-in flow

---

## 10. 会话管理设计

会话能力是这道题的重点之一。

逻辑在 `src/services/sessionService.ts`。

### 10.1 多设备支持

每次登录都会创建一个新的 session，而不是覆盖旧 session。

因此一个账号可以同时在：
- Chrome
- 手机
- 平板
- 另一个浏览器

保持多个会话并存。

### 10.2 Session 内容

会话中记录：
- 设备名称 `deviceLabel`
- 登录方式 `authMethod`
- `userAgent`
- `ip`
- 创建时间 / 最后活跃时间 / 过期时间

这让“会话管理”不只是 token 校验，而是更像真实系统里的设备视角会话列表。

### 10.3 查询与撤销

提供：
- `GET /api/sessions` 查看当前账号全部会话
- `DELETE /api/sessions/:sessionId` 下线某个指定设备
- `POST /api/auth/logout` 退出当前会话

### 10.4 安全性

session token 不明文存储，只保存 `sha256(token)`。

即使演示数据文件被直接看到，也不会泄露真实 token 明文。

---

## 11. 前端页面设计

前端页面非常轻，但完整可演示。

### 页面分区
1. **演示账号提示**
   - 展示种子账号、密码和用途说明
2. **登录面板**
   - 主体类型
   - 用户名
   - 密码
   - 设备名称
   - Password / OTP / Passkey / Logout / MFA 按钮
3. **当前登录态**
   - 展示当前账号和 session 信息
4. **多设备会话区**
   - 展示当前账号所有会话
   - 支持下线其他设备
5. **服务端概览**
   - 展示服务器中当前账号和 session 的概览信息
6. **操作日志**
   - 把每一步操作结果清晰打印出来

### 前端的关键价值

虽然前端不是复杂框架写的，但这反而有两个优点：
- 演示足够直接，打开就能用
- 对审核者来说，更容易看清楚后端接口与认证流程，而不是被前端框架噪音淹没

---

## 12. 主要 API 说明

### 基础与演示接口
- `GET /api/health` 健康检查
- `GET /api/demo/accounts` 获取 demo 账号提示
- `GET /api/admin/store` 获取演示环境下的账号/会话概览

### 认证接口
- `POST /api/auth/password/login`
- `POST /api/auth/otp/request`
- `POST /api/auth/otp/login`
- `POST /api/auth/mfa/verify`
- `POST /api/auth/passkey/register/options`
- `POST /api/auth/passkey/register/verify`
- `POST /api/auth/passkey/login/options`
- `POST /api/auth/passkey/login/verify`
- `GET /api/auth/me`
- `POST /api/auth/logout`

### 会话接口
- `GET /api/sessions`
- `DELETE /api/sessions/:sessionId`

---

## 13. 测试与验证

项目包含一个最小但有效的自动化测试：

文件：`tests/auth.test.ts`

测试内容：
- 使用 password 登录 member 账号
- 使用 token 请求 session 列表
- 验证接口链路可用

我在本地还额外做了真实浏览器试跑：
- Member + Password：通过
- Platform Staff + Password + MFA：通过

因此这个项目不仅 API 层能跑，浏览器演示链路也已经验证过。

---

## 14. 当前实现与生产系统的差异

这是一个 demo，所以刻意做了简化。

### 已实现的能力
- 多主体
- 多设备会话
- Password / OTP / Passkey
- 可选 MFA
- 前后端联动可演示
- 本地可运行、可测试

### 为了 demo 做的简化
- 使用 JSON 文件，而不是数据库
- OTP 直接回显给前端
- `admin/store` 无鉴权
- 没有做限流、验证码风控、审计日志、异常告警
- 没有实现真正的短信/邮件 OTP 投递

### 如果要生产化，下一步建议
1. 换成 PostgreSQL / MySQL
2. 为账号、会话、凭证、挑战建立更严格的数据表结构
3. 接入 Redis 存放 challenge、OTP、session cache
4. 增加登录限流、防爆破、设备指纹、IP 风险校验
5. OTP 接入短信或邮件服务
6. Passkey 增加更完整的设备策略与恢复流程
7. 增加操作审计日志
8. 增加管理员视图与权限控制

---

## 15. 我认为这个项目最能体现的点

如果把这个项目发给对方，我建议他们关注以下几个方面：

1. **不是单一登录接口 demo，而是真正覆盖了多主体 + 多凭证 + 多会话**
2. **MFA 设计不是硬编码，而是做成可选的第二阶段流程**
3. **Passkey 注册/登录都是真实 WebAuthn 流程，不是伪造字段**
4. **会话是独立实体，可以多设备并行，并支持撤销**
5. **前端可直接演示，后端接口结构也清晰，便于继续扩展**

---

## 16. 如何运行

### 开发模式
```bash
npm install
npm run dev
```

访问：
```bash
http://localhost:3000
```

### 构建与启动
```bash
npm run build
npm run start
```

### 测试
```bash
npm run test
```

---

## 17. 可直接给审核方的简短说明

这个项目实现了一个面向三类主体（Member、Community Staff、Platform Staff）的多认证因子登录系统，支持 Password、OTP、Passkey，以及可选 MFA；同时支持多设备并行会话、会话查看与设备下线。项目提供完整前后端联动演示，能够直接在 localhost 运行，并已经过基础测试和浏览器真实流程验证。
