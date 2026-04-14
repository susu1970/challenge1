主题：Challenge 1 提交 - 多主体认证与会话管理系统 Demo

您好，

根据邮件中的 Challenge 1 要求，我完成了一个可本地运行、可直接演示的全栈 Demo，核心能力如下：

1. 支持三类主体独立登录
- Member
- Community Staff
- Platform Staff

2. 支持多种认证方式
- Password
- OTP
- Passkey（WebAuthn）
- 并支持可选 MFA

3. 支持多设备会话管理
- 同一账号可多设备并行登录
- 支持查看当前账号的所有活跃会话
- 支持按设备下线指定会话

4. 提供完整前后端演示
- 后端：Node.js + TypeScript + Express
- 前端：HTML + CSS + Vanilla JavaScript
- 存储：JSON 文件持久化
- Passkey：基于 WebAuthn / @simplewebauthn/server

我同时补充了：
- 可直接运行的源码
- README 运行说明
- 项目详细设计讲解文档
- 基础测试用例

本地运行方式：
```bash
npm install
npm run dev
```
默认访问地址：
```bash
http://localhost:3000
```

说明：
- Passkey 演示建议使用 `localhost` 访问，以保证 WebAuthn RP ID/Origin 正常匹配
- 当前版本是 demo/作业导向实现，OTP 回显、管理概览接口等设计主要用于本地演示，若进入生产化阶段可继续完善

附件/内容说明：
- 项目源码
- README
- 项目详细讲解文档

如果您希望，我也可以继续补充：
- 数据库版本改造
- 更完整的审计日志与限流机制
- 更接近生产环境的部署说明

感谢审阅。
