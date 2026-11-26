# dsh-opencode-provider

DSH 插件：向 `llm-pi-ai` 用户层播种 OpenCode Go 供应商路由（`https://opencode.ai/inference/go/openai/v1`，需 [OpenCode Go](https://opencode.ai/docs/console/go/) 订阅），**提供下表六个精选模型**。与 dsh-openrouter / dsh-zhipu / dsh-kimi / dsh-aliyun-bailian-provider 同款「种子权威」播种机制，不含用量 pill。

## 功能范围

- **播种**：每次启动 loader settle 后，把生效配置中的 `opencode-go` 路由与种子深度比对（`node:util` isDeepStrictEqual），缺失或不一致即经 settings 服务按 provider 键覆写用户层（profile `cordis.patch.yml`）——与 Web Models 页「自定义模型 API」同一条写入路径，只影响 `opencode-go` 这一个路由；
- **模型种子**（路由走 `openai-completions`；规格据 [OpenCode Go 线上目录](https://opencode.ai/inference/go/v1/models)与 [models.dev](https://models.dev)，2026-11-27 核实）。**排序**：按模型 id 字典序（OpenCode 模型 id 不带训练方前缀，无法按前缀分组）：

  | 模型 id | 显示名 | 上线 | 上下文 | 最大输出 | 输入 | 推理档位 |
  | --- | --- | --- | --- | --- | --- | --- |
  | `deepseek-v4.1-flash` | DeepSeek V4.1 Flash | 2026-10-17 | 1,048,576 | 384,000 | text+image | off / low / high / max |
  | `gemini-4-argon` | Gemini 4 Argon | 2026-10-13 | 1,048,576 | 65,536 | text+image | off / low / medium / high |
  | `glm-5.3` | GLM-5.3 | 2026-08-14 | 1,000,000 | 131,072 | text | off / low / high / max |
  | `hy4` | Hy4 | 2026-11-04 | 1,048,576 | 65,536 | text+image | off / high |
  | `kimi-k3.1-pro` | Kimi K3.1 Pro | 2026-10-23 | 1,048,576 | 131,072* | text+image | off / low / high / max |
  | `qwen4-max` | Qwen4 Max | 2026-11-16 | 1,000,000 | 262,144 | text+image | off / low / high / xhigh |

  路由默认推理等级 `high`（全部模型支持）。`off` 无线上值的模型不发送 reasoning 参数（思考常开）；`hy4` 的 `off` 发送 `reasoning_effort: none`；`deepseek-v4.1-flash` 走 DeepSeek 思考开关格式（`thinking` 对象，off 时 `disabled`）。\* `kimi-k3.1-pro` 线上目录与 models.dev 标最大输出 1,048,576（等于上下文窗口），种子取安装版 pi-ai 目录的 131,072——显式 `maxTokens` 即每请求默认输出上限，照搬窗口值会让 DSH compaction 的消息预算归零。

- **协议取舍**：pi-ai 目录把 `opencode-go` 横跨四种协议、`qwen4-max`（2026-11-16 上线）尚未进入安装版目录，路由级 `api` 只能统一声明 `openai-completions`——Console 对每个 Go 文本模型都提供 OpenAI 兼容端点（原生走 Google / Anthropic 协议的由 Console 转译）。pi-ai 按 baseURL 自动识别 OpenCode 约定（不发 `store`、系统提示保持 `system` 角色、`x-opencode-session` 会话亲和头——Go 必需，按请求携带的会话 id 自动附加），无需配置；须显式声明的只有输出上限字段（`max_tokens`，自动检测会误判为 `max_completion_tokens`）与目录同 id 条目的 strict 工具模式、DeepSeek 思考开关；
- **凭证**：路由经 `apiKeyEnv` 引用 `OPENCODE_API_KEY`，由 DSH 凭证机制按请求解析。凭证只存放于 DSH 凭证机制，不入库、不写入日志与文档。

## 路由为什么是 Go 而不是按量付费 Console

六个模型全部在 Go 目录可用；按量付费 Console 目录（`/inference`）没有 `hy4` 与 `qwen4-max`（仅有 OpenCode 客户端专用的 `hy4-flash-free` / `qwen4-max-free`，其他 harness 调用会 403）。Go 端点需要订阅（Go / Go Plus / Go Teams）；另外 **DeepSeek V4.1 Flash 在 Go 上需在 Console 工作区 Settings › Privacy 把 Regions 放开到 Global**。

## 种子权威的含义

种子是 `opencode-go` 路由的唯一事实源：模型跟进只需改种子并重启，生效配置自动同步。代价是用户在 Models 页对该路由的手工编辑会在下次启动被种子覆平；要自定义或移除请卸载本插件，或在 profile patch 中禁用本挂载行（`disabled: true`）。播种会把当时生效的 providers 全量快照进用户层（与手动使用一次 Models 页相同），此后其他 bundle 层对该字典的更新被这份快照遮蔽，直至用户手动编辑用户层文件。

## 构建与测试

```sh
pnpm install   # 需 pnpm ≥11；esbuild 构建脚本已审并经 pnpm-workspace.yaml 允许
pnpm build     # tsdown：src/index.ts → lib/index.js（host 半面，ESM）
pnpm test      # Node ≥24 原生 type-strip 跑 node:test，单进程聚合入口 test/run-all.ts
```

## 安装

```powershell
dsh plugin --profile web add https://github.com/youmu129/dsh-opencode-provider
```

或本地开发安装：先 `pnpm install && pnpm build`（link 安装不构建被链目录），再经 DSH **Plugins > Add plugin** 选择本目录，或 `dsh plugin --profile <name> add <本目录绝对路径>`。安装后重启 profile，Models 页应出现「OpenCode Go」供应商且含上表六个模型。

## 状态

- 初版（2026-11-27）：六模型种子；build + 9 单测全绿；种子经本机安装版 dsh-llm-pi-ai（0.2.2-rc.1 + pi-ai 1.5.2）严格解析与桩 fetch 校验——六模型全部物化、可选档位与默认档位正确、23 个桩请求符合 Go 线上约定（`max_tokens`、`reasoning_effort` 档位映射、DeepSeek 思考开关、strict 工具模式、`x-opencode-session` 会话头、不发 `store`）。
- 安装（2026-11-27）：经 `plugin_manager install_bundle` link 安装进 web profile，`application: applied`，运行中后端插件行 `active`（HMR 经 profile manifest 变化热载）。播种写入在 HMR 挂载路径不落盘（四家 provider 插件同款已知行为，重启后由标准启动路径完成）；已按 Models 页同款写入路径把种子手工同步进用户层 `cordis.patch.yml` 的 `opencode-go` 路由（经脚本核验与种子深度一致并通过 Config 严格解析 / assertServiceable），`dump-config` 确认生效配置含六模型，重启后种子权威核对为零覆写。
- **待办**：GUI 目检 Models 页出现「OpenCode Go」供应商及六模型（刷新页面）+ `OPENCODE_API_KEY` 凭证录入（Go 订阅 Key，设置 > 凭证）+ 真实请求验证。

## 约定

- 提交遵循元仓库 `git-commit` 技能规范（Conventional Commits 本地化变体）；
- 临时文件放工作台 `tmp/`，不进本仓库；
- 插件机制与 API 以 `repos/deepseek-harness` 源码及本机安装的 DSH 为基准。
