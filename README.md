# PlantUML Auto

**在 AI 对话里画 UML 图，保留可修改的 PlantUML 源码。** 让 AI 描述系统的角色、交互和业务规则，直接在回复里看图。需要改动时，可以让 AI 继续修改，也可以把源码复制到本地画板。定稿后，复制 PNG 粘贴到设计文档，或下载图片用于演示。

[快速上手](#快速上手) · [四种图表示例](#四种图表示例) · [网页扩展](#在聊天网页中自动出图) · [MCP 接入](#让-ai-调用绘图工具) · [常见问题](#常见问题) · [完整指南](docs/guide.md)

> 请用 PlantUML 画一张学生管理系统用例图。学生可以查看课程、查询成绩，教师可以录入成绩。查询和录入成绩都需要登录。请画出系统边界，并用 include 标注登录关系。

![PlantUML Auto 本地画板，左侧是中文用例图源码，右侧是学生、教师与四个用例的关系图](docs/playground.png)

上图是自带的**本地画板**。左侧可以编辑，右侧是图表查看器。浏览器扩展和 MCP 交互组件也使用这套查看器，在聊天中可切换「图表」与「代码」、缩放、全屏、下载 PNG 或复制图片。

## 选一种使用方式

| 你想做什么 | 推荐入口 | 需要准备什么 |
| --- | --- | --- |
| 直接在现有 AI 网页里看图 | [浏览器扩展](#在聊天网页中自动出图) | Chrome 或 Edge 124 及以上版本，加载扩展并授权相应站点 |
| 让 AI 根据需求调用绘图工具 | [MCP 服务](#让-ai-调用绘图工具) | 支持 MCP 的客户端，连接本机进程或 HTTP 服务 |
| 在对话里缩放图表、查看源码 | [MCP Apps 交互组件](docs/guide.md#chatgpt-交互应用) | 支持 MCP Apps 的宿主，启用绘图工具 |
| 自己编写、修改和导出图表 | [本地画板](#快速上手) | 构建后用浏览器打开 HTML，无需 AI 账号、扩展或后台服务 |

第一次试用，建议先打开**本地画板**。想在普通聊天回复中自动出图，就用**浏览器扩展**。已有支持 MCP 的客户端，可以直接接入**绘图工具**，无需安装扩展。

## 快速上手

准备 Git 和 Node.js 22.12 或更高版本，执行以下命令。画板和扩展使用随项目打包的 PlantUML 引擎，无需另外安装 Java 或 Graphviz。

```sh
git clone https://github.com/Rkgua/PlantUML-auto.git
cd PlantUML-auto
npm ci
npm run build
```

1. 用浏览器打开 `build/playground/index.html`，默认显示上面的学生管理系统用例图。
2. 把左侧源码中的「查看课程」改为「查看课表」，点击「渲染图表」或按 Ctrl / ⌘ + Enter。右侧对应的椭圆应显示新名称。
3. 点「代码」查看本次渲染使用的源码。切回「图表」，点击「复制图片」后粘贴到文档，或选择「下载 PNG」。

画板内置用例图、时序图、类图三个示例。切换示例会替换编辑区内容，建议先复制自己修改过的源码。

## 四种图表示例

以学生管理系统为例，可以从需求、接口、数据模型和业务状态四个角度描述同一个功能。下面的提示词可以直接发给 AI。要复现图中的结果，展开源码，复制从 `@startuml` 到 `@enduml` 的内容到本地画板。

### 用例图 · 谁能做什么

[开头的用例图](docs/playground.png)中，学生和教师在系统边界外，四个用例在边界内。两条 `<<include>>` 虚线都指向「登录」，表示查询成绩和录入成绩共用这个步骤。

<details>
<summary>查看用例图的 PlantUML 源码</summary>

```plantuml
@startuml
left to right direction
skinparam shadowing false
actor "学生" as Student
actor "教师" as Teacher
rectangle "学生管理系统" {
  usecase "查看课程" as Course
  usecase "查询成绩" as Score
  usecase "录入成绩" as Input
  usecase "登录" as Login
}
Student -- Course
Student -- Score
Teacher -- Input
Score ..> Login : <<include>>
Input ..> Login : <<include>>
@enduml
```

</details>

### 时序图 · 登录过期时还会查成绩吗

> 请用 PlantUML 画学生查询本学期成绩的时序图。参与者有学生、教务系统和成绩服务。用 alt 分支区分登录有效与过期，登录过期时直接提示重新登录。

<img src="docs/sequence.png" width="440" alt="查询成绩时序图，登录有效时请求成绩服务，过期时直接提示学生重新登录">

核对图中的消息顺序。只有「登录有效」分支访问成绩服务，「登录过期」分支直接返回学生端。

<details>
<summary>查看时序图的 PlantUML 源码</summary>

```plantuml
@startuml
hide footbox
skinparam shadowing false
actor 学生
participant 教务系统
participant 成绩服务
学生 -> 教务系统 : 查询本学期成绩
alt 登录有效
  教务系统 -> 成绩服务 : 按学号和学期查询
  成绩服务 --> 教务系统 : 已发布的成绩
  教务系统 --> 学生 : 显示成绩列表
else 登录过期
  教务系统 --> 学生 : 提示重新登录
end
@enduml
```

</details>

### 类图 · 成绩应该放在哪个对象里

> 用 PlantUML 画学生、课程和选课记录的类图。学生可以选多门课，课程可以有多名学生。每条选课记录只属于一名学生和一门课程，请标出多重性，并保存学期和成绩。

![学生和课程分别以一对多关系连接选课记录，学期和成绩保存在选课记录中](docs/classes.png)

同一名学生在不同学期可能重复选修同一门课。把学期和成绩放在「选课记录」里，就可以分别记录每次选课的结果。

<details>
<summary>查看类图的 PlantUML 源码</summary>

```plantuml
@startuml
left to right direction
skinparam ranksep 75
hide methods
skinparam shadowing false
class 学生 {
  学号 : String
  姓名 : String
}
class 选课记录 {
  学期 : String
  成绩 : Decimal
}
class 课程 {
  课程号 : String
  课程名 : String
}
学生 "1" -- "0..*" 选课记录
选课记录 "0..*" -- "1" 课程
@enduml
```

</details>

### 状态图 · 审核退回后去哪里

> 用 PlantUML 从左到右画出成绩发布流程。教师提交草稿后进入待审核状态，退回时回到草稿，审核通过后发布，学期结束时归档。

![成绩状态图，待审核可以退回草稿，也可以通过审核后发布并归档](docs/states.png)

「退回修改」的箭头回到草稿。如果产品规则变成退回后需要二次复核，可以继续让 AI 在这份源码上增加复核状态。

<details>
<summary>查看状态图的 PlantUML 源码</summary>

```plantuml
@startuml
left to right direction
hide empty description
skinparam shadowing false
[*] --> 草稿
草稿 --> 待审核 : 教师提交
待审核 --> 草稿 : 退回修改
待审核 --> 已发布 : 审核通过
已发布 --> 已归档 : 学期结束
已归档 --> [*]
@enduml
```

</details>

## 在聊天网页中自动出图

1. 完成[构建](#快速上手)，打开 `chrome://extensions` 或 `edge://extensions`，开启「开发者模式」。
2. 点「加载已解压的扩展程序」，选择仓库根目录下的 **`dist/`**。
3. 打开扩展弹窗，按下表启用目标站点。刷新已打开的聊天页，发送本文开头的提示词。
4. 等 AI 输出完整的 PlantUML 代码块。在匹配的结束标记出现后，扩展就可以开始渲染，后面的解释文字可以继续生成。

| 网页 | 启用方式 | 自动附加格式提示的触发方式 |
| --- | --- | --- |
| [ChatGPT](https://chatgpt.com/) | 默认启用 | 点击发送，或直接按 Enter |
| [DeepSeek](https://chat.deepseek.com/) | 在「站点访问」中授权 | 点击发送 |
| [千问](https://www.qianwen.com/) / [Qwen Chat](https://chat.qwen.ai/) | 勾选「千问 / Qwen Chat」并授权 | 点击发送 |
| [Gemini](https://gemini.google.com/) | 在「站点访问」中授权 | 点击发送 |

**格式提示和图表识别可以分开使用。** 默认开启「发送时附加 PlantUML 格式提示」，扩展会在问题末尾加上一段发给 AI 的指令。若想保留原始提问，取消勾选并保存即可。扩展仍会识别回复中的 PlantUML。

扩展只在 AI 回复中查找图表。推荐让模型每张图单独输出一个代码块，包含完整的开始和结束标记。例如，AI 回复中的原始 Markdown 可以写成这样。

````markdown
```plantuml
@startuml
学生 -> 教务系统 : 查询成绩
教务系统 --> 学生 : 返回成绩
@enduml
```
````

支持 `plantuml`、`puml`、`uml` 语言标签。即使没有语言标签，代码块内的完整配对标记也能帮助识别。刷新页面后，扩展会重新扫描页面上已有的回复。

## 让 AI 调用绘图工具

MCP 是 AI 客户端发现和调用外部工具的协议。接入后，客户端可以发现 **`render_plantuml`**。模型把图表源码作为参数传入，服务返回 PNG。支持 MCP Apps 的宿主还可以展示交互式查看器。

先完成[项目构建](#快速上手)，再在运行服务的机器上安装一次无界面 Chromium。

```sh
npx playwright install chromium --only-shell
```

| 连接方式 | 如何使用 |
| --- | --- |
| stdio | 支持 `mcpServers` 的客户端可合并 `build/mcp.json` 中的配置。客户端会启动本机进程，项目移动后需重新构建配置。 |
| Streamable HTTP | 在仓库目录运行 `npm start`，将客户端地址设为 `http://127.0.0.1:8787/mcp`。浏览器访问 `http://127.0.0.1:8787/` 可打开画板。 |
| ChatGPT 云端 | 需要可访问的 HTTPS 服务或工作区支持的隧道。按[接入指南](docs/guide.md#chatgpt-交互应用)连接并启用工具。 |

**验证工具是否可用**

> 请调用 render_plantuml，画出学生查询成绩的时序图。教务系统先检查登录状态，登录有效时才向成绩服务请求数据。

在客户端查看是否出现 `render_plantuml` 调用记录。下面是一次最小调用的参数，适合在 MCP 调试工具中测试。

```json
{
  "source": "@startuml\n学生 -> 教务系统 : 查询成绩\n教务系统 --> 学生 : 返回成绩\n@enduml"
}
```

- 每次调用只传一张完整的图，去掉 Markdown 围栏。请展开外部引用，服务会拒绝 `!include` 和 `!import`。
- 成功时，`content` 中包含 `image/png` 图片，`_meta.source` 供查看器显示源码。语法错误会返回错误信息，模型可以据此修改后重试。
- 单次源码上限为 24,000 个 UTF-16 代码单元，PNG 上限为 8 MiB。每个服务进程最多同时渲染两张图，单次渲染限时 20 秒。

MCP 工具只在客户端调用时执行。连接 MCP 后，普通 Markdown 回复仍由聊天平台处理。仓库提供 ChatGPT 交互组件源码和接入说明，尚未在 ChatGPT 官方目录上架。

## 数据与权限

| 入口 | 图表源码在哪里处理 |
| --- | --- |
| 本地画板 | 浏览器本页。构建完成后可离线使用。 |
| 扩展默认模式 | 提问照常发给所用 AI 平台。扩展读取回复中的代码块，在本机生成 PNG。 |
| 扩展配置了 PlantUML Server | 扩展会把图表源码编码后发给指定服务器。清空地址并保存即可恢复本地渲染。 |
| MCP 工具 | 运行 MCP 服务的机器会收到源码，并在独立、离线的 Chromium 环境中生成图片。 |

对包含内部系统名称或业务流程的图表，先确认 AI 平台和绘图服务的使用范围。HTTP 服务默认只监听本机，当前版本未内置鉴权。对外提供服务前请配置访问控制、限流和资源配额。

## 常见问题

**为什么 Mermaid 已经显示成图，PlantUML 却还是代码？**

网页可能自带 Mermaid 查看器。PlantUML Auto 专门识别 PlantUML，保留已有的 Mermaid、ASCII 字符画、手写 SVG 和 Markdown 表格。若想重新绘制，可以请 AI 把原来的内容改写成完整的 PlantUML 代码块。

**扩展装好了，怎样定位问题？**

在出现问题的聊天页打开扩展，点「检查当前聊天页」，根据结果逐项排查。

| 检查结果 | 下一步 |
| --- | --- |
| 当前标签页未连接，或出现 `Extension context invalidated` | 检查「站点访问」，刷新原聊天页。更新扩展后，已打开的标签页也需要刷新。 |
| 回复范围外的 PlantUML 有计数，回复中没有 | 确认代码出现在 AI 的回答里。只把代码粘贴到自己的提问中不会触发渲染。 |
| 源码不完整，或缺少结束标记 | 等待回复完成，确认 `@startuml` 与 `@enduml` 分别独占一行。必要时让 AI 重发完整代码块。 |
| 已识别 PlantUML，渲染失败 | 查看源码旁的错误提示。把同一段源码粘贴到本地画板复现，或检查自定义服务器地址和权限。 |

**为什么可以看到图片，却无法复制或全屏？**

浏览器和嵌入组件的宿主可能限制剪贴板、下载或全屏权限。先把聊天页切到前台重试。若仍受限，可复制源码到本地画板导出 PNG。

**需要自己部署 PlantUML Server 吗？**

本地画板、扩展默认模式和 MCP 服务都自带渲染引擎。需要服务端图库等功能时，可在扩展中配置[可选的渲染服务器](docs/guide.md#可选的渲染服务器)。该地址与 MCP 的 `/mcp` 接口用途不同。

## 开发与反馈

| 目录 | 职责 |
| --- | --- |
| [apps/extension](apps/extension) | 网页适配、流式回复识别、站点权限和扩展设置 |
| [apps/mcp-server](apps/mcp-server) | 工具注册、stdio 和 HTTP 接口、隔离渲染 |
| [apps/chatgpt](apps/chatgpt) | MCP Apps 交互组件及宿主通信 |
| [apps/playground](apps/playground) | 本地源码编辑、示例和预览 |
| [packages/core](packages/core) · [packages/viewer](packages/viewer) | 共享源码识别、PNG 生成和图表查看器 |
| [tests](tests) | 单元测试、MCP 调用和浏览器回归测试 |

[开发与验证指南](docs/guide.md#开发与验证)列出了测试命令。网页适配测试使用模拟聊天页面，交互组件测试使用模拟宿主。各平台的实际页面结构和权限可能变化。

遇到问题时，请在 [Issues](https://github.com/Rkgua/PlantUML-auto/issues) 中提供版本号、浏览器或 MCP 客户端、站点域名、诊断结果，以及能复现问题的最短脱敏源码。请勿贴出私人聊天链接、访问令牌或完整业务数据。
