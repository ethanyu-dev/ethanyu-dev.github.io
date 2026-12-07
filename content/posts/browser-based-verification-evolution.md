---
title: "基于 browser use 实现自动化验证的框架演进"
description: "本文记录在实践浏览器自动化验证中的设计以及协议和架构转变的一些具体原因"
date: "2026-12-05"
tags: ["Browser Agent", "架构演进", "CDP", "Playwright", "LLM"]
category: "工程实践"
featured: false
demo: false
draft: false
---

跑通一个 browser use 并不难，但构建一个面向真实业务验收的异步浏览器执行平台，要面对的是另一组完全不同的约束。

浏览器任务不是“大致点完、口头汇报一下成功”就结束的，它必须同时守住四条底线：

1. **证据不可伪造**：结论必须指向远端浏览器节点独立签发并校验哈希的宿主证据（DOM、SCREENSHOT、NETWORK、RUNTIME、FILE），模型自述不算证明。
2. **写操作严禁静默重放**：一旦点击提交、付款、删除等真实写动作进入在途未知状态，宁可止损关闭会话，也不能盲目重试制造重复业务提交。
3. **身份与私密边界可控**：普通任务运行在临时副本中，私密账号材料注入后即销毁，私密阶段禁止外泄页面内容与敏感输入。
4. **真实网页下跑得快、跑得稳、花得省**：面对无 GPU 的 Linux 容器、重 WebGL 首页、动态弹窗、多层 Shadow DOM 与长链路多步验收，必须在轮次延迟、Token 成本与成功率之间取得平衡。

围绕这四条约束，ProofRun（设计的验证框架名称）的模型浏览器执行协议经历了三代清晰的技术跃迁。在日常讨论里常称作 **v1-dom → v2-dom → browser v3**，对应协议层并存的三种模式（`atomic-v1`、`script-v2`、`browser-v3`）：

![ProofRun 浏览器执行协议从 v1-dom、v2-dom 到 browser v3 的三代演进路线图](/images/browser-verification/protocol-evolution-overview.png)

本文按真实的架构演进顺序，还原每一代协议的设计心路、核心原理、实测优缺点，以及 `browser-v3` 在上线遥测中暴露并解决的五个关键工程问题。

## 传统 browser use 架构

以社区广泛使用的开源项目 [browser-use/browser-use](https://github.com/browser-use/browser-use) 为代表，主流通用 Browser Agent 建立了一套非常直观的 ReAct 闭环：把网页同时变成“带编号的可交互节点列表”与“带彩色高亮框的视口截图”，让多模态模型像人一样边看边点。

其典型运行链路通常在同一个进程（或紧耦合会话）内完成：

![传统 browser-use 单进程紧耦合 ReAct 架构与自动化业务验收的五处底层错位](/images/browser-verification/traditional-browser-use-arch.png)

这套架构之所以迅速流行，是因为它抓住了“通用网页助手”最核心的效率杠杆：开发者不再需要手写脆弱的 CSS/XPath 选择器，注入脚本把凌乱的原始 HTML 压缩成了紧凑的数字编号，配合页面高亮框，让模型在订票、信息检索、常规表单填写等开放任务上很快就能跑出不错的效果。

但当我们试图把这套架构直接搬进**企业级自动化业务验收**场景时，五处底层假设上的错位立刻显现了出来——而这也正是 ProofRun 最开始立项与重做底层协议的直接初衷：

1. **“模型自报 `done`”不具备验收公信力**：在通用助手里，模型认为做完了调一次 `done(success=true)` 即可交差；但在验收场景中，按钮点下去了不代表接口没报 500，页面跳转了不代表业务字段真对得上。没有宿主独立签发、带哈希摘要的原始证据（DOM、SCREENSHOT、NETWORK、RUNTIME）做硬绑定，模型完全可能因幻觉或局部误读“自信误报通过”。
2. **页面内注入高亮框会污染被测现场与留证原图**：直接在被测网页里插入彩色边框和编号 DOM 节点，一方面可能触发前端框架的 `MutationObserver`、改变元素遮挡关系或引起局部重排；另一方面截出来的图片本身已被人工标记污染，无法作为客观、洁净的测试留档证据。
3. **缺少写副作用追踪与“未知结果止损”机制**：帮用户查资料时，点击没反应自动重试一次是友好的容错；但在验收下单、支付、创建资源或删除数据时，“命令超时”不等于“服务端未执行”。一旦执行层不区分只读探查与业务写入，在结果未知时继续重试或放任模型补点，就会直接污染业务环境。
4. **启发式静默过滤会误导缺失判定**：`buildDomTree` 为了节省 Token 会直接丢弃不可见、视口外或超出阈值的节点。在任务型浏览里“没看到就往下滚”问题不大，但在验收里，如果宿主不把“因预算或上限省略”与“页面真的没有”明确区分开（显式标记 `omitted` / `truncated`），模型极易把采集裁剪误判成业务缺陷。
5. **单机进程耦合难以支撑远端隔离、租约与人工接管（HITL）**：真实业务验收要求浏览器运行在受监管的独立环境（甚至客户内网节点）中，每个会话必须保证临时 Profile 隔离、私密凭据注入后即焚且不明文回传模型；遇到登录滑块或二次验证时，还需要冻结当前控制代次、平滑交接给人工处理后再恢复执行——这些都无法靠单进程脚本直连本地浏览器解决。

换句话说，传统 `browser-use` 解决的是**“怎么让模型更顺畅地操作浏览器”**，而 ProofRun 从第一天起必须先回答**“怎么让模型的每一步观察、操作与结论都可隔离、防重放、可审计”**。正是带着这个初衷，我们走上了第一代 `v1-dom` 的设计之路。

## 第一代（v1-dom / atomic-v1）：推送式 DOM 与单步原子命令

### 设计出发点：先把黑盒关进可审计的笼子里

ProofRun 起步时，最担心的是“模型黑盒失控”：模型胡乱猜元素、写操作超时后隐式重放、把上下文里被截断的内容当成“页面不存在”、或者靠脑补拼凑验收报告。

因此，第一代 `atomic-v1` 的核心哲学极其克制：**一切观察由宿主采集并推送，一切操作绑定当前快照身份，一切能力由宿主按阶段收窄**。

整条执行链路围绕单轮无状态决策展开：

![第一代 v1-dom (atomic-v1) 推送式原生 DOM 快照与单步原子决策闭环架构图](/images/browser-verification/v1-dom-atomic-arch.png)

远端浏览器节点通过会话私有 CDP 连接与受监管的浏览器会话协作，在底层做了三层边界约束：

- **强身份绑定**：为每个真实文档建立独立的只读观察执行环境（Isolated World），隔离页面前端框架对原生 DOM 对象的重写。每个可操作目标强绑定底层真实 `backendNodeId` 与当轮 `observationId`，跨轮绝不按文案名称模糊重找替代节点。
- **有界采集与诚实缺口**：单次观察对正文（上限 200,000 字符）、可操作目标（上限 2,000 项、描述上限 256 KB）、表格（最多 4 张）、原生 `<select>` 选项（超过 200 项报告省略）以及 `head` 元数据（`canonical`、`ogTitle`、`hreflang` 等）均设硬上限；任何裁剪必须保留 `omitted` / `truncated` 标记，明确禁止模型据此断言“业务对象不存在”。
- **单轮不可变快照同源派生**：在清理掉早期的多路候选排序、多模型路由与复杂计划状态后，决策循环收敛为单一 LLM 路径，每轮只构建一次不可变的轮快照（`RoundSnapshot`）——发给模型的正文、本轮开放的工具能力清单、截图归属以及宿主的动作参数校验全部从同一份快照派生，彻底消除了“工具枚举与宿主校验口径不一致”的漂移问题。

### v1-dom 的优点

- **极高的安全与审计确定性**：每轮请求完全独立自足，任何一轮决策帧都可以在控制面原样重现；单步原子命令让写副作用与租约代次、人工交接（HITL）的边界非常清晰。
- **对模型能力要求低**：模型不需要会写脚本，也不强依赖视觉能力，只要在宿主收窄后的工具枚举里做选择题即可完成常规流程。
- **原生 DOM 语义完备**：对禁用态、只读态、密码脱敏、open Shadow DOM、表格结构与 `head` 元数据都有专门的节点级探针支持。

### 暴露出的四个结构性瓶颈

随着真实业务场景越来越重，v1-dom 暴露出来的不是“某个 bug 没修好”，而是**“推送式全量 DOM + 动态工具枚举 + 单步原子交互”这套范式本身的天花板**：

1. **固定协议税反客为主**：在基准夹具测量中，即便是一个只有 40 个控件、80 行正文、开启 6 个工具的简单页面，系统提示（4.5k）加工具 Schema（15.7k）就达到正文（7.1k）的近 3 倍；一旦 19 个工具与规则模块全开、页面有 400 个控件，仅共享的进度落账 Schema 重复 19 份就占 36k，加上随控件数膨胀的目标枚举，**工具 Schema 高达 65.6k、系统提示 10.7k，固定开销约 76k 字符，直接超过了默认 64k 的正文预算本身**。
2. **动态 Schema 击碎前缀 KV Cache**：为了让模型只能选合法目标，v1 每轮都会把当前页的 `targets` 和 `evidence` 动态塞进工具 Schema 枚举；再加上每轮重建无状态简报，导致 LLM 的前缀缓存几乎每轮全失效，输入 Token 费用与首字延迟居高不下。
3. **推式裁剪的两难困境**：节点把整页推给执行器，超预算就只能沿固定裁剪链往下砍（历史 → 控件摘要 → 正文 → 表格行 → 目标数）。但 v1 协议里**没有按需查询或快照分页工具**——当所需字段刚好落在被省略的 200 个下拉选项之外，或者在屏幕外的深层容器里时，模型明明知道有缺口，却没有定向深查的手段。
4. **原子往返放大延迟**：在一个表单里填 4 个字段再点提交，v1 需要严格走 5 轮“LLM 思考 → 控制面校验 → 浏览器节点执行 → 全量 DOM 采集 → 回传裁剪 → 下一轮思考”。即便这 5 步都在同一个静态页面内完成，也必须反复承受全套采集和模型往返开销。

当“把上下文裁剪链修得更精密”已经救不了范式本身的固定开销时，团队决定做一次方向反转。

## 第二代（v2-dom / script-v2）：从 Push 转向受控脚本 Pull

### 设计心路：把浏览器“探查与组合”的权力还给模型

v2-dom（协议名 `script-v2`）诞生于一个非常直接的反问：

> 既然宿主永远猜不准模型下一步到底要看 DOM 里的哪一个字段，而模型本身就擅长写 Playwright 代码，那为什么不砍掉繁琐的推送裁剪链和庞大的动态工具枚举，改用极简的静态工具协议，让模型自己写一小段异步 JS 脚本按需拉取和批量操作？

`script-v2` 首个版本核心做了三件事情：

### 核心设计原理

**1. 6+2 极简静态工具协议**

协议层将暴露给模型的工具大幅压缩为 6 个核心工具 + 2 个工作区工具：

- `browser_snapshot`：采集轻量页面摘要（默认上限 4,000 字符）、URL、标题、下载状态与可选视口截图。
- `browser_run(mode="read" | "act", intent, script)`：在受控 Playwright 沙箱中执行一段 ≤ 16,000 字符的异步 JS 函数体。
- `verification_record` / `verification_finish` / `verification_block` / `verification_intervene`：进度落账与流程控制。
- `bash` / `read_image`：仅在挂载工作区时处理本地文件与下载产物。

所有工具 Schema 和系统提示**跨轮保持逐字节静态**，不再往 Schema 里塞任何动态控件或证据枚举，动态合法性全部由宿主在执行前校验。

**2. 操作系统级双层沙箱与宿主 RPC 代理**

让大模型写 JS 直接连上浏览器节点，安全性是第一红线。脚本执行器没有停留在脆弱的进程内 `vm` 沙箱，而是采用了**宿主进程 + 操作系统隔离客体子进程**的双层架构：

![第二代 v2-dom (script-v2) 静态协议、常驻暖机 Daemon 与 OS 双层脚本沙箱架构图](/images/browser-verification/v2-dom-script-arch.png)

每段模型脚本都在无环境变量、无网络、只读根文件系统的独立客体子进程中拉起（macOS 使用 `sandbox-exec` 最小权限 profile，Linux 使用 `bwrap --unshare-all --cap-drop ALL --remount-ro /`，并叠加 Node `--permission --no-addons --max-old-space-size=48` 与内核 `ulimit -t` CPU 秒数硬上限）。

客体进程内拿不到真实 Playwright 实例或文件系统句柄，只能通过受限匿名管道（单次上限 4 MiB / 512 次 RPC 调用）操作宿主暴露的代理对象：`page`、`evidence`、`net`、`downloads`、`step`、`sleep`。**沙箱显式禁用 `page.evaluate` / `locator.evaluate` / `evaluateAll`**，一方面防止绕过真实可信事件，另一方面确保所有写动作都必须穿过宿主守卫。

**3. 读写分轨与写副作用三态裁决**

宿主代理层将 `mode="read"` 与 `mode="act"` 严格分轨：`read` 模式在运行时直接拦截任何写交互（连 `scrollIntoViewIfNeeded` 也会被拒绝），不扣写动作额度，绝不触发写未知止损；`act` 模式则通过写动作守卫精确追踪在途状态与 `step()` 检查点，在脚本退出或异常时作出三态裁决：

```typescript
// 核心写安全裁决：精确区分「未派发」「写后报错」与「在途未知」
let operationStatus: 'TIMED_OUT' | 'FAILED' | 'UNKNOWN';
let effect: 'NOT_STARTED' | 'COMPLETED' | 'MAY_HAVE_HAPPENED';

if (tracker.writeUncertain) {
  // 真实写动作已派发但超时或断连，服务端是否落库未知 → 立即触发会话止损关闭
  operationStatus = 'UNKNOWN';
  effect = 'MAY_HAVE_HAPPENED';
} else if (tracker.writeDispatched) {
  // 已派发的写动作均由宿主确认完成，后续只读等待报错不抹除既成事实，附检查点防重放
  operationStatus = timedOut ? 'TIMED_OUT' : 'FAILED';
  effect = 'COMPLETED';
} else {
  // 写前定位或参数预检失败，尚未产生任何页面副作用 → 会话安全保活，允许下一轮修正
  operationStatus = timedOut ? 'TIMED_OUT' : 'FAILED';
  effect = 'NOT_STARTED';
}
```

### 真实运行中的四轮“补丁式进化”

然而，`script-v2` 一投入真实页面验证，纯 Pull 模式的短板立刻暴露了出来。在随后的密集迭代中，团队针对实测痛点连续补上了四块关键拼图，几乎一步步把它改造出了半个下一代引擎的雏形：

| 演进阶段 | 暴露的线上问题 | 补上的核心机制 |
| --- | --- | --- |
| 视口持久化与防遮挡 | 访客任务跨页面导航丢失视口；模型看不到顶层 Cookie 弹窗导致点击超时；长脚本超时后不知卡在哪一行 | 持久化标签页视口；每轮持续复用当前视口图；顶层弹窗控件置顶；动作短超时 + 写前预检；独立证据子超时与末尾调用链归因（如 `…locator.first.hover`） |
| 紧凑 ARIA HUD | 纯 Pull 让模型像“蒙眼摸象”，经常先写一轮脚本探查 DOM 结构，再写第二轮脚本去点 | 引入基于 `ariaSnapshot` 的轻量推送 **ARIA HUD**，分配 `[ref=eN]` 句柄（支持 `page.getByRef('eN')`），弹窗缩进块置顶、空容器自动折叠，附带失败网络摘要；超长返回值自动旁路落盘 |
| 多轮滑动窗口与预设检查 | 每轮从头重发全量简报，模型丢失连续思考链，KV Cache 利用率仍不理想；模型反复写笨重脚本查 SEO/字体/破图 | 引入**锚点 + 追加式多轮滑动窗口对话**，原样回传思考模型的 `reasoning_content`，人工交接自动清窗重起锚；增加一次只读返回语言、SEO、破图、字体与横向溢出的 `page.inspect()` |
| 常驻暖机守护进程 | 每次 `browser_run` 冷启动 Node 进程 + 重新建立 CDP 连接，单次冷启动白白吃掉数百毫秒到数秒 | 脚本宿主升级为 `--daemon` 单会话常驻 NDJSON 守护模式，通过递增序号对齐回执并跨轮复用同会话 CDP 连接；用户脚本仍每次在独立 OS 沙箱子进程执行，兼顾性能与隔离 |

### v2-dom 的优点

- **静态契约 + 滑动窗口显著降低了上下文税**：彻底摆脱了 76k 级别的动态 Schema 膨胀，前缀 KV Cache 终于开始稳定生效。
- **多步组合能力强**：面对填表、条件分支、复杂表格遍历或自定义筛选逻辑，一段短脚本就能顶过去五六轮原子交互。
- **沉淀出关键基础设施**：常驻 `--daemon` 暖机守护进程、CDP 连接缓存、紧凑 HUD、多轮增量对话以及预设页面检查，都成为了后续演进的直接地基。

### 为什么 v2-dom 的补丁打到了尽头？

四轮补丁打完后，团队发现一个越来越清晰的现象：**我们一直在给“模型手写自由脚本”造成的熵增擦屁股。**

1. **自由代码是天然的高出错面**：即便提示词约束得再严，模型依然会频繁写出脆弱的选择器、手滑调用被禁用的 `page.evaluate()`（执行器甚至不得不专门匹配报错文本来提示改用 `page.inspect()`）、或者把 `waitForLoadState('networkidle')`、长循环和多次截屏塞进同一段脚本，轻易撞穿 15 秒超时墙。
2. **脚本内部的“中途跳变”不可控**：一段 `act` 脚本如果写着“点按钮 A → 填框 B → 点提交 C”，结果点完 A 后页面意外跳了路由、弹了登录框或原生对话框，脚本后续代码继续盲跑，轻则超时失败，重则因为写操作已经在途而触发 `MAY_HAVE_HAPPENED` 误杀整条浏览器会话。
3. **视觉与 DOM 依然割裂**：v2 虽然补上了每轮视口截图和 ARIA HUD，但截图上是“干净画面”，`[ref=eN]` 只存在于文本树里。对于样式复杂、缺乏良好 ARIA 标签的前端组件或自定义 Shadow DOM，视觉模型看得见按钮在哪，却经常对不上 HUD 里的哪一个编号。
4. **收尾与取证仍有协议冗余**：写交互脚本结束后常常还要额外调截屏留证或快照刷新，结案前又必须先调一次 `verification_record` 再调一次 `verification_finish`，常规短步骤白白多耗 2～3 轮模型请求。

到这一步，答案已经呼之欲出：**v1 是“过度约束的单步原子”，v2 是“过度自由的通用脚本”，真正缺少的是站在两者中间的甜点层。**

## 第三代（browser v3 / browser-v3）：确定性短批处理与视觉双接地

### 核心思想：95% 的动作不需要图灵完备，只需要确定性短批处理

复盘 `script-v2` 的真实任务日志后，一个事实非常醒目：绝大多数业务验收步骤根本不需要写通用 JavaScript 代码，它们无非是两类操作——**在同一页面内连贯执行 1～6 个确定性 UI 动作**，以及**读取页面健康、网络、表格、链接、下载、控制台等标准维度的事实**。真正需要写查询脚本做复杂交叉比对的，只占极少数长尾场景。

于是，`browser-v3` 应运而生。它没有抛弃 v1 的安全边界，也没有浪费 v2 沉淀的守护进程，而是沿着四个核心设计原理重构了整个协议层。

### 原理一：7+2 静态分层协议，按 Tool 职责拆分批量交互、预设检查与只读查询

`browser-v3` 继续坚持逐字节静态 Schema，但把浏览器能力清晰拆成了三个职责绝不重叠的工具：

- **`Tool (browser_do)` — 确定性短批处理交互**：单次接收 1～6 个结构化子动作，覆盖 `navigate`、`go_back`、`go_forward`、`reload`、`click`、`fill`、`select`、`check`、`press`、`hover`、`scroll`、`wait`、`viewport`、`tab`、`cookies_clear` 共 15 种原子能力。最关键的是：**每次 `Tool (browser_do)` 结束后，宿主自动采集最新页面的合法 `DOM` 与 `SCREENSHOT` 证据并返回双接地**，省去了额外发起快照或截图轮次的开销。
- **`Tool (browser_inspect)` — 零代码预设只读检查**：内置 9 种高频只读检查预设——`page_health`、`network`、`elements`、`tables`、`links`、`downloads`、`runtime`、`screenshot`、`dom_evidence`。模型无需编写脚本，只传检查类型即可拿到 ≤ 8 KB 的合法 JSON，全部不扣写动作额度、永不触发写未知止损。
- **`Tool (browser_query)` — 兜底自定义只读查询**：仅当上述 9 种固定预设无法覆盖复杂表格或跨组件 DOM 交叉比对等长尾场景时启用；脚本体上限压到 4 KB，返回 ≤ 6 KB 合法 JSON，运行在纯只读沙箱中。**既保留了应对复杂查询的灵活性，又彻底把自由脚本从“写操作主路径”剥离了出去。**

配合**步骤入口自动导航**与 **`verification_finish` 内联落账**，一个典型的表单提交与验收步骤，在 `browser-v3` 下只需要两次紧凑的静态工具调用即可闭环。第一轮基于首屏自动接地，单次批处理串联“关浮层 → 填表 → 提交 → 等待回执”并由宿主自动签发证据：

```json
{
  "type": "browser.do",
  "groundingId": "g-8f2a1c",
  "intent": "关闭隐私提示浮层，填写联系邮箱并提交试用申请",
  "actions": [
    { "kind": "click", "ref": "e2" },
    { "kind": "fill", "ref": "e7", "value": "qa-verify@example.com" },
    { "kind": "click", "ref": "e9" },
    { "kind": "wait", "text": "申请已提交" }
  ]
}
```

第二轮直接引用上一轮自动产出的宿主证据 ID 内联落账结案，省去了过去单独调用 `record` 的一轮往返：

```json
{
  "type": "verification.finish",
  "summary": "试用申请已正常提交并展示成功回执。",
  "criteria": [
    {
      "criterionId": "c-submit-ok",
      "verdict": "PASSED",
      "summary": "页面展示「申请已提交」提示，无异常网络或控制台报错。",
      "evidenceRefs": ["art-dom-04", "art-shot-04"]
    }
  ],
  "evidenceRefs": ["art-dom-04", "art-shot-04"]
}
```

### 原理二：双接地（Dual Grounding）与零污染 Agent 侧 SoM

为了让多模态视觉模型与文本模型都能“看得清、指得准”，v3 设计了一套**语义接地 + 视觉接地**协同机制：

**语义接地**在浏览器内通过单次零 DOM 变更的遍历完成全部采集：

- 最多抽取 120 个可交互元素，按 `overlay`（顶层遮罩弹窗，强制置顶）、`nav`、`main`、`footer` 四个区域分组渲染，同时带回每个元素在主视口内的整数包围盒坐标 `box`。
- 公开给模型的是极简的 `[e7] textbox "工作邮箱"` 与 `groundingId` 版本号，避免把冗长的选择器暴露进上下文；**宿主侧在内存按标签页私密保存每个编号对应的定位配方**，支持跨 Frame 与穿透多层 open Shadow DOM 精确还原：

```typescript
interface GroundingRefRecipe {
  frameIndex: number;
  /** 从文档根到目标元素的链式选择器段，每跨越一层 open Shadow Root 追加一段 */
  cssChain: string[];
  role?: string;
  name?: string;
  nth?: number;
}

function resolveGroundingLocator(page: Page, recipe: GroundingRefRecipe): Locator {
  const frame = page.frames()[recipe.frameIndex] ?? page.mainFrame();
  if (recipe.cssChain.length === 1 && recipe.cssChain[0]) {
    return frame.locator(recipe.cssChain[0]).first();
  }
  if (recipe.cssChain.length > 1) {
    // Playwright CSS 引擎默认穿透 open shadow root，按 >> 链式拼接精确命中深层自定义控件
    return frame.locator(recipe.cssChain.join(' >> ')).first();
  }
  if (recipe.role) {
    const byRole = recipe.name
      ? frame.getByRole(recipe.role as any, { name: recipe.name, exact: true })
      : frame.getByRole(recipe.role as any);
    return byRole.nth(recipe.nth ?? 0);
  }
  return frame.locator(':root');
}
```

- 随每次接地附带**一行式页面健康摘要**，将常规检查指标直接摊平在上下文里：

```text
lang="en" | navLang="en-US" | ready=complete | overflowX=false | brokenImg=0 | failedFonts=0 | failedNet=0 | consoleErr=0 | canonical=https://example.com/ | hreflangs=en,zh-CN
```

绝大多数只关心语言、断图、字体报错、横向溢出或 SEO 声明的验收项，模型看一眼这行摘要就能直接结合当页宿主证据结案，连 `Tool (browser_inspect)` 都不用再调。

**视觉接地**则解决了一个很微妙的安全与工程矛盾：如果在浏览器里往 DOM 注入 Set-of-Mark（SoM）彩色标号框再截屏，既会触发目标页面的 `MutationObserver` 与布局抖动，更会**污染归档给用户审计的原始 `SCREENSHOT` 证据**。

ProofRun 的解法是彻底的**物理分层**——浏览器节点只截取并归档 100% 洁净的原始 PNG，Agent 侧再用零依赖纯 TypeScript PNG 解编解码与 5×7 点阵字渲染器，仅在发往视觉模型的内存临时副本上按区域配色绘制 `[eN]` 徽章：

![第三代 browser v3 (browser-v3) 确定性短批处理、四重早停屏障与零污染双接地物理分流架构图](/images/browser-verification/browser-v3-arch.png)

这样一来，审计看到的永远是干净无污染的真实页面截图，视觉模型看到的则是与简报元素表 `[eN]` 一一对齐的带标号画面，双方互不侵扰。

### 原理三：三级副作用追踪与四重早停屏障

v3 能放心让模型一次发 1～6 步批处理，核心依赖执行引擎的两道确定性护栏：

**第一道护栏：三级副作用分类**

| 层级 | 包含动作 | 异常时的会话处理策略 |
| --- | --- | --- |
| Tier 0 `READ` | `wait` | 永不触发写未知止损，返回失败回执，会话继续存活 |
| Tier 1 `UI_NAV` | `navigate`、`go_back`、`go_forward`、`reload`、`hover`、`scroll`、`viewport`、`tab(switch)` | 导航或视图失败只标记子步失败并回收最新接地，绝不连坐杀会话 |
| Tier 2 `MUTATING` | `click`、`fill`、`select`、`check`、`press`、`tab(close)`、`cookies_clear` | 先做无副作用预检（预检失败仍保活）；**仅进入真实派发后若结果未知**，才置 `UNKNOWN / MAY_HAVE_HAPPENED` 触发会话止损 |

**第二道护栏：四重页面跳变早停屏障**

批处理里每执行完一个可能引发状态变化的子动作，执行器立即对比动作前后的浏览器状态；一旦发现原生弹窗、URL 跳变、标签页切换或新浮层出现，立即中止剩余动作并返回最新双接地：

```typescript
// 子动作完成后的四重跳变早停屏障：防止后续携带旧 ref 的子动作误点新页面或遮罩层
const urlAfter = activePage.url();
const tabCountAfter = browser.contexts().flatMap((c) => c.pages()).length;
const overlaysAfter = await countVisibleOverlays(activePage);
const remainingUsesRef = actions.slice(i + 1).some((next) => Boolean(next.ref));

let stopReason: string | undefined;
if (dialogOpened) stopReason = 'DIALOG_OPENED';
else if (urlAfter !== urlBefore) stopReason = 'PAGE_NAVIGATED';
else if (tabCountAfter !== tabCountBefore || action.kind === 'tab') stopReason = 'TAB_CHANGED';
else if (isDomReplacingNav(action.kind) && remainingUsesRef) stopReason = 'PAGE_NAVIGATED';
else if (overlaysAfter > overlaysBefore) stopReason = 'OVERLAY_OPENED';

if (stopReason) {
  for (let rest = i + 1; rest < actions.length; rest++) {
    stepReceipts.push({ index: rest, kind: actions[rest].kind, status: 'SKIPPED', reason: stopReason });
  }
  break; // 立即跳出批处理，进入有界稳定等待（≤1200ms）并采集最新页面双接地
}
```

模型既享受了批处理“一次填完表单再提交”的吞吐优势，又绝不会因为中途跳页而在新文档上盲目误点。

### 原理四：复用暖机单一 CDP 闭环与多图滑动窗口

在执行底座上，`browser-v3` 直接复用了 `script-v2` 打磨好的 `--daemon` 常驻守护进程与会话级 CDP 连接缓存，所有 `do / inspect / query` 都在单一 CDP 连接闭环里完成；外层浏览器节点继续守住静态参数校验、写开关门禁、Cookie 清理白名单以及私密模式脱敏哈希。

在模型对话层，多轮追加式滑动窗口进一步升级为支持多张视口图并存：全程静态系统提示词 + 锚点全量简报 + 后续轮次仅追加增量差异与最新视口图，同时原样保留深度思考模型的 `reasoning_content`，把前缀 KV Cache 命中率与跨轮视觉记忆同时拉了起来。

## 真实遥测驱动的五次关键打磨

设计图纸画得再漂亮，放到真实线上页面和无 GPU 的 Linux 容器里跑一轮，总会暴露出一批纸面推导绝对想不到的底层问题。`browser-v3` 首版上线后的三十多个小时里，真实端到端遥测连续挖出了五个极具代表性的工程瓶颈，也构成了这套架构最扎实的一段心路：

### 1. 跳过冗余切页与理顺失败项结案语义

遥测发现两个现象：其一，当页面正在渲染重 JS 或 WebGL 特效出现短暂主线程卡顿时，节点每次执行命令前的标签页归属检查都会无条件发一条切页指令探活，结果把“其实已经在当前活动页”的正常会话误判成切页无响应；其二，当目标网站确实存在缺陷、验收项应该判 `FAILED` 时，模型容易把“核查动作是否完成”与“站点是否通过”混为一谈，把任务要求状态填成 `incomplete`，进而自己触发自己反复重查直到预算耗尽。

修复方式直击根源：节点切页前先查轻量的标签页列表，确认目标页本就处于激活态则直接跳过冗余切页；同时在协议约束与提示词里明确区分两层语义——**只要核查与取证动作已完成，即便部分或全部验收标准因被测站点真实缺陷判为 `FAILED`，核查进度状态仍应填 `complete` 以正常结案**。

### 2. Schema 单分支精准报错与接地健康补全

静态工具协议顶层使用 `oneOf` 约束全部工具定义。早期校验失败时，如果直接把 JSON Schema 校验器的前几条原始错误拼出来回传模型——模型调 `verification_finish` 少填了一个字段，收到的却是另外几个无关工具分支（例如提示 `browser_do` 缺少 `actions`）的报错，越改越乱。改为按当前调用的工具类型精准过滤对应 `oneOf` 分支并高亮未允许的额外字段后，单轮自愈率立竿见影。同期还将 `navigator.language`、`canonical` 与 `hreflangs` 补进了一行式健康摘要，省去了模型为核对国际化与 SEO 而额外调用 `Tool (browser_inspect)` 的轮次。

### 3. 单次原子 Hit-Test 绕过 `getContentQuads` 卡死 + 直连 CDP 快速截屏

这是无 GPU 容器环境下最痛的一次性能排障。在 Linux SwiftShader 软件渲染重 WebGL 页面的场景下，Playwright 标准交互链路暴露出两处致命慢点：

- **点击预检反复超时**：标准 `waitFor` + `isDisabled` + `click({ trial: true })` 会在内部反复调用 `DOM.getContentQuads` 并等待连续两帧 `requestAnimationFrame`（2-rAF）布局稳定；重页面帧率一掉，明明就在顶层无遮挡的按钮也会超时失败。
- **单张截图耗时 8～10 秒**：标准 `page.screenshot()` 会等待网页字体就绪并注入动画暂停样式，在慢字体或复杂动效页上极易吃光单步预算。

针对这两处瓶颈，我们做了两项底层旁路优化。第一项是用**单次往返零副作用的浏览器内原子命中核验**替代多轮 `getContentQuads` 与 2-rAF 等待，核验通过后直接用返回的视口中心坐标派发真实鼠标点击：

```typescript
// 单次往返零副作用可操作性与顶层命中校验（绕过无 GPU 重页面下易卡死的 DOM.getContentQuads）
const hit = await locator.evaluate((el, checkEnabled) => {
  const htmlEl = el as HTMLElement;
  if (!htmlEl.isConnected) return { ok: false, occluder: '控件已从文档移除' };
  if (htmlEl.closest('[inert]')) return { ok: false, occluder: '控件位于 inert 不可交互子树内' };

  const st = getComputedStyle(htmlEl);
  if (
    st.display === 'none' ||
    st.visibility !== 'visible' ||
    st.pointerEvents === 'none' ||
    parseFloat(st.opacity || '1') === 0
  ) {
    return { ok: false, occluder: '控件不可见或禁用指针事件' };
  }
  if (checkEnabled && ((htmlEl as HTMLButtonElement).disabled || htmlEl.getAttribute('aria-disabled') === 'true')) {
    return { ok: false, disabled: true };
  }

  htmlEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const rect = htmlEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  if (rect.width < 2 || rect.height < 2 || cx < 0 || cy < 0 || cx >= innerWidth || cy >= innerHeight) {
    return { ok: false, occluder: '控件中心不在当前视口内' };
  }

  const root = htmlEl.getRootNode();
  const topHit = root instanceof ShadowRoot ? root.elementFromPoint(cx, cy) : document.elementFromPoint(cx, cy);
  if (topHit && (htmlEl === topHit || htmlEl.contains(topHit) || topHit.contains(htmlEl))) {
    return { ok: true, point: { x: cx, y: cy } };
  }
  return { ok: false, occluder: `中心点被 <${topHit?.tagName.toLowerCase() ?? 'unknown'}> 遮挡` };
}, requireEnabled);

// 命中通过后直连视口坐标派发真实鼠标事件，既绝不放行真实遮挡，又彻底消除帧率卡顿假死
if (hit.ok && hit.point) {
  await activePage.mouse.click(hit.point.x, hit.point.y);
}
```

第二项是对普通视口截屏优先直连 **CDP `Page.captureScreenshot`**（设 3,500 ms 快速超时并校验 PNG 魔数），跳过字体就绪等待与样式注入；仅当快速通道失败或显式请求整页/局部元素截图时，才自动回退标准 `page.screenshot()`。

### 4. 消除步中“失忆重置”与冗余 CDP 往返

上线遥测里还出现过一个很诡异的行为：模型在同一个步骤里明明第 2 轮已经看过的页面，跑到第 4 轮突然又点回去重新检查。

追查对话窗口状态后才发现根因：最初为了保守控制视觉输入 Token，滑动窗口默认只保留 2 张视口图。结果一个常规 4～5 轮的步骤刚做到一半，第 3 张视口图进入时就触发了锚点重置（Anchor Reset），模型瞬间丢掉了前两轮的增量对话历史与视觉记忆，产生“步中失忆”。

我们将单锚点窗口放宽到**默认保留 5 张视口图（上限 6 张）、最多连续追加 14 轮、72,000 字符软上限**，让绝大多数单步任务可以在同一个连贯窗口里跑完。同时清掉了四处隐藏的每命令冗余 CDP 往返：

- 在常驻连接缓存中维护 `targetId → Page` 映射，免去每条命令新建临时 CDP 会话查询 `Target.getTargetInfo`；
- 按需挂载下载监听，纯滚动、视口调整或非下载类的 `Tool (browser_inspect)` 调用不再反复执行 `Page.enable + Page.getFrameTree`；
- 单标签页场景直接复用已知 `targetId` 与页面标题；
- 需要同时刷新接地与视口截图时，不再串行发两条独立的 `Tool (browser_inspect)` 命令，而是合并为单次带截图的轻量等待批处理。

### 5. 配置默认值对齐与入口自动导航回执落账

最后一块拼图来自两个容易忽视的工程细节：一是将运行环境的窗口图片上限默认配置同步对齐到 5 张，防止外部默认配置把窗口重新压回 2 张；二是把步骤启动时的“入口 URL 自动导航”显式写入近期操作回执列表（记录请求入口 URL、重定向后的实际落地 URL 以及首屏自动证据 ID），防止模型第一轮在操作历史里没看到导航记录，误以为还没打开页面而白白重复发起一次 `navigate`。

## 三代协议全景对比与取舍

把 `v1-dom`、`v2-dom` 与 `browser v3` 放到同一张架构维度表里对照，就能非常清楚地看到每一步演进到底换来了什么、又放弃了什么：

| 维度 | v1-dom (`atomic-v1`) | v2-dom (`script-v2`) | browser v3 (`browser-v3`) |
| --- | --- | --- | --- |
| **核心范式** | 推送式 DOM 快照 + 单步原子命令 | 轻量推送/HUD + 受控 JS 脚本直写 | 确定性短批处理 + 双接地 + 预设只读检查 |
| **工具契约** | ~19 个工具，动态塞入目标与证据枚举（固定开销最高 ~76k） | 6+2 逐字节静态工具协议 | 7+2 逐字节静态协议：`Tool (browser_do / browser_inspect / browser_query)` |
| **页面感知** | 全量 DOM/目标/表格推送 + 固定链条裁剪 | 轻正文 + 紧凑 ARIA HUD (`ref=eN`) + 视口图 | 语义接地（120 元素分区 + 1 行健康摘要）+ Agent 侧零污染 SoM 标号图 |
| **底层执行** | 远端节点 CLI + 原生私有 CDP | 常驻 `--daemon` 暖机 + 每次独立 OS 沙箱子进程 | 复用 `--daemon` 暖机与连接缓存单一 CDP 闭环（仅 `query` 启只读沙箱） |
| **对话与缓存** | 单轮无状态自足重建（KV Cache 命中率低） | 锚点 + 追加式滑动窗口（保留思考链） | 锚点 + 多图滑动窗口（默认 5 图 / 14 轮 / 72k，防步中失忆） |
| **多步与跳变安全** | 无批处理，每步 1 轮 LLM 往返 | 脚本内可自由组合，但中途跳页/弹窗难早停 | 1..6 步批处理 + 四重跳变早停屏障（未执行动作安全 `SKIPPED`） |
| **写副作用止损** | 单条原子命令级判定 | 整段 `act` 脚本级追踪 + `checkpoints` | 子动作三级分类（`READ / UI_NAV / MUTATING`）+ 原子 Hit-Test 预检 |
| **取证与落账** | 独立观察 + 独立 `record` + `finish` | 独立 `snapshot`/脚本留证 + `record` + `finish` | 入口自动导航 + `browser_do` 自动留证 + `finish` 内联落账 |

同样需要诚实面对的是，**`browser-v3` 并不是在所有场景下都碾压前两代的银弹**，它同样带着明确的设计取舍与边界：

- **复杂非标准组件仍有物理边界**：定位配方基于 `cssChain` 与 open Shadow DOM，面对 closed Shadow DOM、纯 Canvas/WebGL 内部自绘 UI 或深层跨域 iframe，依然存在局限，需要结合视觉坐标或专门策略扩展。
- **视觉能力与 Token 成本的权衡**：SoM 标号图依赖多模态视觉模型与精确的视口缩放比（整页图或比例漂移时会安全回退无标号原图）；5 图滑动窗口虽然消除了步中失忆，但视觉输入 Token 也会随之上升，需要按模型供应商的图像计费和缓存折扣权衡窗口大小。
- **全链路工程维护复杂度显著提高**：相比早期封装单一命令工具，`browser-v3` 横跨协议契约、远端浏览器节点、常驻 CDP 执行器、编排驱动、多轮视觉对话管理与控制台观测多层，协议升级与跨组件版本协商的纪律要求高得多。
- **三代协议各有适用区间**：需要纯文本受限环境或历史强审计兼容时，`atomic-v1` 仍然稳妥；遇到必须在浏览器侧做动态循环翻页或高度定制化的复杂交互编排时，`script-v2` 具备更强的图灵表达能力；而对于绝大多数标准业务验证与通用网页任务，`browser-v3` 在速度、稳定性、证据闭环与安全边界上达到了目前最优的综合平衡。

## 沉淀下来的五条工程判断

回头看从 `v1-dom` 到 `v2-dom` 再到 `browser v3` 的整段历程，真正值得带走并迁移到其他 Agent 系统里的，并不是某几个具体接口的名字，而是五条被真实线上踩坑反复验证过的工程判断：

1. **把静态契约当成一等基础设施**。动态内容（页面元素、证据 ID、当前状态）放进消息体，工具 Schema 与 System Prompt 必须跨轮逐字节静态。只有先稳住前缀，多轮滑动窗口和 KV Cache 才谈得上收益。
2. **在“单步原子”和“自由代码”之间找确定性甜点**。完全原子化太慢，完全自由写代码太脆且副作用难控。用**短批处理（1..6 步）+ 状态跳变早停屏障 + 三级副作用分类**，可以在不牺牲写安全底线的前提下吃掉大部分多步吞吐红利。
3. **高频检查做固定预设，长尾复杂查询留受限只读工具**。把语言、SEO、破图、字体、网络错误做成 1 行常驻健康摘要和 9 种零代码的 `Tool (browser_inspect)` 预设，再用严格只读的 `Tool (browser_query)` 兜底复杂交叉查询，既大幅减少模型试错轮次，又不让自由脚本污染写安全主路径。
4. **审计证据与模型感知视图必须物理隔离**。永远不要为了方便模型看图去修改被测页面的 DOM 或污染归档截图。节点只产洁净原始证据，SoM 视觉标号只在 Agent 侧临时副本上叠加，安全与效果可以兼得。
5. **决定线上成功率的，往往不是 Prompt 技巧而是底座遥测**。无 GPU SwiftShader 下 `getContentQuads` 的隐性卡死、字体阻塞导致 10 秒截屏、切页冗余探活、以及 2 图窗口引发的步中失忆——这些问题靠凭空改提示词永远解决不了，只有把全链路耗时、回执和上下文窗口全部观测起来，逐个从底座啃掉，Agent 才会真正从“演示能跑”进化到“生产敢用”。
