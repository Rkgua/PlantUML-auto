# PlantUML Auto 安装与接入指南

[返回项目介绍](../README.md)

## 构建

需要 Node.js 22.12 或更高版本。在仓库目录运行以下命令。

```sh
npm ci
npm run build
```

本地画板和扩展到这里就能用。画板可选用例图、时序图或类图示例，修改源码后点「渲染图表」或按 Ctrl / ⌘ + Enter。整个 `build/playground/` 目录也可以作为静态网站部署。

## AI 工具接入

运行 MCP 服务的机器还需安装一次无界面 Chromium，复用画板的 PlantUML 引擎。使用可运行 Chromium 沙箱的普通用户。Linux 上要保证系统中有中文字体。

```sh
npx playwright install chromium --only-shell
```

### 本机客户端

支持 stdio 的客户端会自行启动服务。对于使用 `mcpServers` 的客户端，将构建生成的 `build/mcp.json` 中的条目合并到已有配置，保留其他工具。它包含本机绝对路径，移动项目后应重新构建。其他配置格式可参考以下示例。

```json
{
  "mcpServers": {
    "plantuml-auto": {
      "command": "node",
      "args": ["/absolute/path/to/PlantUML-auto/apps/mcp-server/stdio.js"]
    }
  }
}
```

需要 HTTP 接口时执行 `npm start`，再将客户端指向 `http://127.0.0.1:8787/mcp`。浏览器打开 `http://127.0.0.1:8787/` 可以试用画板。端口可通过 `PORT` 设置。服务使用无状态 Streamable HTTP，MCP 客户端通过 POST 调用工具。

启用后试着说「请调用 render_plantuml，画一张学生管理系统用例图，包含学生查成绩、教师录入成绩和共同的登录用例」。工具接受的参数示例如下。

```json
{ "source": "@startuml\nactor 学生\n学生 -- (查成绩)\n@enduml" }
```

每次提交一张带配对标记的完整图，最多 24,000 个 UTF-16 代码单元。请省略 Markdown 围栏及外部引用。渲染在服务端的独立离线浏览器上下文中执行，同时最多两张，单次渲染限时 20 秒，PNG 上限 8 MiB。源码会传给运行 MCP 的机器。服务无需将其转发给公共 PlantUML Server。

### ChatGPT 交互应用

1. 按 [OpenAI 的连接指南](https://developers.openai.com/plugins/deploy/connect-chatgpt) 选择工作区支持的连接方式。私有测试可用 Secure MCP Tunnel 连接本机 stdio 或 HTTP 服务。ChatGPT 云端无法直接访问你电脑的回环地址。
2. 使用 HTTPS 时，将反向代理转发至本机 `127.0.0.1:8787/mcp`，启动前设置 `PUBLIC_ORIGIN=https://uml.example.com` 为实际来源，保留原 Host。只转发 `/mcp` 即可。此版本未内置鉴权，公开部署前应在网关配置与客户端兼容的访问控制、请求限速和资源配额。
3. 在 ChatGPT 插件中添加自定义 MCP 服务，选择隧道或填入 HTTPS 地址（含 `/mcp`），确认能发现 `render_plantuml`，启用后在新对话中选择它。可用性取决于账号与工作区策略。

交互页面由 MCP 工具返回，普通聊天代码块仍由所在网页处理。组件使用宿主提供的全屏、下载能力，剪贴板和下载权限取决于宿主。普通 MCP 客户端可直接使用返回的 PNG。

## 浏览器扩展

需要 Chrome／Edge 124 或更高版本。

在 Chrome 打开 `chrome://extensions`，或在 Edge 打开 `edge://extensions`。开启「开发者模式」，选择「加载已解压的扩展程序」，然后选中本仓库生成的 `dist` 目录。打开或刷新 [ChatGPT](https://chatgpt.com)。

### 使用

ChatGPT 默认启用。其他网站在扩展弹窗的「站点访问」里按需勾选并授权，然后刷新对应的聊天页。千问包含国内网页和 Qwen Chat 国际版。[DeepSeek](https://chat.deepseek.com/) · [千问](https://www.qianwen.com/) · [Qwen Chat](https://chat.qwen.ai/) · [Gemini](https://gemini.google.com/)

1. 点发送按钮发出「画一个下单、支付、发货的流程图」。扩展默认附上 PlantUML 格式提示。在 ChatGPT 也可以用 Enter 触发提示。你可以在设置里关闭提示，并手动要求 AI 使用 PlantUML。
2. 匹配的结束标记出现后即可开始渲染，刷新页面也会识别已有回复。扩展可识别 `plantuml` 围栏，以及带完整 `@startuml` 和 `@enduml` 的 PlantUML 源码。
3. 在「图表」页缩放、全屏、下载 PNG 或复制图片。切到「代码」页可以查看和复制源码。语法错误时会保留原代码块，并显示错误与重试按钮。

图表一直只显示源码时，在对应的聊天标签页打开扩展弹窗，点「检查当前聊天页」。检查会显示扩展连接状态、识别到的 PlantUML 图表数和渲染结果。若扩展更新后标签页失去连接，使用弹窗中的「重新加载此标签页」恢复。

### 可选的渲染服务器

PlantUML 随扩展打包，默认在浏览器本地渲染。

使用服务端图库等功能时，可以填写 PlantUML Server 基础地址并授权访问。例如，使用官方 Docker 镜像运行本机服务器：

```sh
docker run --rm -p 127.0.0.1:8080:8080 -e PLANTUML_SECURITY_PROFILE=SANDBOX plantuml/plantuml-server:jetty
```

在扩展中填写 `http://127.0.0.1:8080`。也可以使用官方公开服务器 `https://www.plantuml.com/plantuml`，或填写其他受信任的 HTTPS PlantUML Server 地址。服务器会收到 PlantUML 图表源码。清空服务器地址并保存，即可切回浏览器本地渲染。参见 [PlantUML Server 部署说明](https://plantuml.com/en/starting) 和 [PlantUML 安全配置](https://plantuml.com/security)。

## 开发与验证

```sh
npm test
npm run build
npx playwright install chromium
npm run test:mcp
npm run test:browser
```

`packages/core` 与 `packages/viewer` 分别包含共享渲染器和查看器。`apps/` 下有扩展、MCP 服务、ChatGPT 交互组件和画板。只将 `dist/` 作为浏览器扩展加载。

MCP 测试用官方 SDK 客户端调用 stdio 和 HTTP 服务，并在模拟宿主中运行交互组件。扩展测试用四个平台的页面夹具模拟回复和发送操作，运行真实的 Chromium 扩展。页面适配集中在 `apps/extension/chat-layouts.js`。已输出的 ASCII 字符画、Markdown 表格和手写 SVG 会保留在原回复中。
