# PlantUML Auto

把 AI 生成的 PlantUML 源码直接变成聊天里的 UML 图。你可以放大查看细节、切回代码核对关系，或复制 PNG 粘贴到设计文档中。

> 画一张学生管理系统用例图。学生可以查看课程、查询成绩，教师可以录入成绩。查询和录入成绩都需要登录。请使用 PlantUML。

下图是项目自带的本地画板。左侧可修改源码，右侧显示渲染结果。浏览器扩展和 MCP 交互组件也使用这套查看器。

![本地画板展示中文 PlantUML 用例图，学生和教师分别关联课程及成绩操作](docs/playground.png)

## 选一种使用方式

| 你想做什么 | 使用方式 | 何时出图 |
| --- | --- | --- |
| 在 AI 网页回复里直接看图 | [Chrome / Edge 扩展](docs/guide.md#浏览器扩展) | 回复中的 PlantUML 代码块完整后自动渲染，后续文字可以继续生成 |
| 让 AI 主动调用绘图工具 | [MCP 服务](docs/guide.md#本机客户端) | 模型调用 `render_plantuml` 后返回 PNG，支持 stdio 和 Streamable HTTP |
| 在支持 MCP Apps 的聊天中操作图表 | [交互组件](docs/guide.md#chatgpt-交互应用) | 连接服务并启用工具后，宿主可在对话中展示查看器 |
| 自己编辑和导出图表 | [本地画板](docs/guide.md#构建) | 修改源码后按 Ctrl / ⌘ + Enter，浏览器直接渲染 |

扩展适配 ChatGPT、DeepSeek、千问、Qwen Chat 和 Gemini 网页版。ChatGPT 默认启用，其他站点按需授权。扩展只处理 PlantUML，保留网页原有的 Mermaid 图表。

## 快速上手

准备 Node.js 22.12 或更高版本，然后运行以下命令。

```sh
git clone https://github.com/Rkgua/PlantUML-auto.git
cd PlantUML-auto
npm ci
npm run build
```

**先试画一张图**　用浏览器打开 `build/playground/index.html`，选择用例图、时序图或类图示例。也可以粘贴下面的源码，点击「渲染图表」。

```plantuml
@startuml
用户 -> 商店 : 提交订单
商店 -> 支付服务 : 请求支付
支付服务 --> 商店 : 支付成功
商店 --> 用户 : 订单已确认
@enduml
```

**安装网页扩展**　在 `chrome://extensions` 或 `edge://extensions` 开启开发者模式，点击「加载已解压的扩展程序」，选择 `dist/`。刷新聊天页后，试试本文开头的提示词。

**接入 AI 客户端**　运行 `npx playwright install chromium --only-shell`。支持 stdio 的客户端可合并 `build/mcp.json` 中的配置。使用 HTTP 时运行 `npm start`，本机地址为 `http://127.0.0.1:8787/mcp`。

## 源码会发到哪里？

- 本地画板在浏览器内渲染，构建后可离线使用。
- 扩展默认在本机渲染。若手动配置外部 PlantUML Server，图表源码会发给该服务器。
- MCP 客户端把图表源码发送给你连接的服务。服务在独立的离线 Chromium 环境中生成 PNG。对外部署前请先配置访问控制和限流。

## 使用边界

工具调用和网页自动识别是两条独立路径。使用 MCP 无需浏览器扩展，但需要客户端支持并启用工具。ChatGPT 云端接入还需可访问的 HTTPS 服务或受支持的隧道。本仓库提供组件源码和接入指南，尚未在 ChatGPT 官方目录上架。

扩展可以在发送问题时附加 PlantUML 格式提示。已有的 ASCII 字符画、手写 SVG 和 Markdown 表格会保留原样。

[安装与接入指南](docs/guide.md) · [开发与验证](docs/guide.md#开发与验证) · [反馈问题](https://github.com/Rkgua/PlantUML-auto/issues)
