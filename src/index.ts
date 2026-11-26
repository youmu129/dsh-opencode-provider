// host 半面入口：settings 播种器（种子权威，与 dsh-openrouter / dsh-zhipu /
// dsh-kimi / dsh-aliyun-bailian-provider 同款机制，无用量 pill）。
//
// 本插件不拥有 `llm-pi-ai` 行（patch 层对目标行是整行替换 `config`，多个
// bundle 的 providers 无法合并），改在每次启动、全部条目挂载 settle 后读
// 生效配置，比对 opencode-go 路由与种子：缺失或不一致即经 settings 服务把
// 种子覆写进用户层（profile cordis.patch.yml）——与 Web Models 页「自定义
// 模型 API」完全同一条写入路径（update → mergeLayers，按 provider 键合并，
// 只覆写本路由、不整段覆盖）。种子因此是该路由的唯一事实源：模型跟进只需
// 改种子，重启即自动同步生效配置；代价是用户在 Models 页对该路由的编辑会在
// 下次启动被种子覆平——要自定义或移除请卸载本插件，或在 patch 中禁用本
// 挂载行（disabled: true）。
//
// 路由键取 pi-ai 内置目录的 `opencode-go`（OpenCode Go 订阅网关）：目录提供
// 显示名 / 端点 / 凭证环境变量 / 同 id 模型条目（cost、compat、图像限制）的
// 默认值，显式 models 列表把供给目录替换为种子列出的精选模型。六个种子模型
// 全部在 Go 目录（https://opencode.ai/inference/go/v1/models）；其中 hy4 与
// qwen4-max 不在按量付费的 Console 目录（/inference），只有 OpenCode 客户端
// 专用的 hy4-flash-free / qwen4-max-free，故本路由必须指向 Go 端点。
//
// 路由级 `api` 对整条路由生效（llm-pi-ai 的模型条目不带 api），而 opencode-go
// 目录横跨 openai-completions / anthropic-messages / google-generative-ai /
// openai-responses 四种协议、且 qwen4-max 尚未进入安装版目录（1.5.2），所以
// 路由必须显式声明 `openai-completions`：Console 对每个 Go 文本模型都提供
// OpenAI 兼容端点（原生走其他协议的由 Console 转译），pi-ai 按 provider /
// baseURL 自动识别 OpenCode 线上约定（不发送 store、系统提示保持 system 角色、
// 每会话亲和头 x-opencode-session——Go 要求该头，pi-ai 的 Models.stream 对
// 指向 opencode.ai 的任何路由按 options.sessionId 自动附加，DSH 适配器把会话
// id 透传为该选项）。目录未覆盖、须显式声明的只有输出上限字段（max_tokens，
// 自动检测会误判为 max_completion_tokens）、strict 工具模式与 DeepSeek 的
// 思考开关格式。
//
// 已知代价（与用户手动使用一次 Models 页相同）：播种会把当时生效的
// providers 全量快照进用户层；此后其他 bundle 层对该字典的更新被这份
// 快照遮蔽，直至用户手动编辑用户层文件。
//
// 凭证不落配置：路由经 apiKeyEnv 引用 OPENCODE_API_KEY，由 harness
// 凭证机制按请求解析。

import { isDeepStrictEqual } from 'node:util'

/** The settings namespace (= profile entry id) of the pi-ai adapter row. */
const NS = 'llm-pi-ai'

/** The provider route this plugin seeds (exported for tests). */
export const ROUTE = 'opencode-go'

/** One seeded model; fields follow PiAiProviderProfile's model entry. */
interface SeedModel {
  id: string
  name: string
  contextWindow: number
  maxTokens: number
  input: string[]
  /**
   * 推理档位 → 线上值。声明的档位可选；未声明的档位被 llm-pi-ai 钉为
   * 不支持。`off: null` 表示 off 可选但不指定 reasoning_effort 线上值
   * （openai 格式下即不发送 reasoning 参数，模型按自身默认思考——Go 目录对
   * 无「关闭」档位值的模型即如此声明；DeepSeek 格式下 off 改经
   * thinking: disabled 关闭思考）；`off: 'none'` 发送 reasoning_effort: none。
   */
  reasoningEfforts: Record<string, string | null>
  /**
   * 仅声明 pi-ai 按 provider/baseURL 自动检测不覆盖、或检测结论与 Go 目录
   * 不符的开关（字段级覆盖，其余仍交自动检测与安装版目录同 id 条目）；
   * Go 端点的 OpenAI 兼容实现在目录中统一读取 max_tokens。
   */
  compat?: {
    supportsStrictMode?: boolean
    requiresReasoningContentOnAssistantMessages?: boolean
    maxTokensField?: 'max_tokens'
    thinkingFormat?: 'deepseek'
  }
}

/** The seeded provider profile; fields follow @deepseek-ai/dsh-llm-pi-ai's PiAiProviderProfile. */
interface SeedProfile {
  displayName: string
  apiKeyEnv: string
  api: string
  baseURL: string
  reasoning: string
  models: SeedModel[]
}

/**
 * The opencode-go route: the six curated models below, in picker order.
 *
 * 排序：按模型 id 字典序（OpenCode 目录的模型 id 不带训练方前缀，无法像
 * openrouter 那样按前缀分组，故直接取 id 字典序）。
 *
 * 规格来源（2026-11-27 核实）：OpenCode Go 线上目录
 * `GET https://opencode.ai/inference/go/v1/models` 给出上下文 / 最大输出 /
 * 输入模态 / 推理档位；与 OpenCode 目录的数据源 models.dev（opencode-go
 * 供应商条目）及安装版 pi-ai 目录（1.5.2）的 opencode-go 条目交叉校准。
 * 输入模态按 llm-pi-ai profile 词汇（仅 text / image）声明。档位映射与
 * compat 开关对齐安装版目录的 opencode-go 同 id 条目：档位按线上拼写恒等
 * 映射，目录未列出的档位不声明；仅 qwen4-max（2026-11-16 上线）尚未进入
 * 安装版目录，按线上目录 + models.dev 手工声明。
 *
 * 显式 maxTokens 会成为该模型的每请求默认输出上限；DSH compaction 以
 * contextWindow − 该上限 计算消息预算，归零即抛错，故 maxTokens 必须明显
 * 小于 contextWindow（见 test/seed.test.ts 守卫）。
 */
const PROFILE: SeedProfile = {
  displayName: 'OpenCode Go',
  apiKeyEnv: 'OPENCODE_API_KEY',
  api: 'openai-completions',
  baseURL: 'https://opencode.ai/inference/go/openai/v1',
  // 路由级默认推理等级：全部种子模型均支持 high
  reasoning: 'high',
  models: [
    {
      // DeepSeek V4.1 Flash 的 2026-10-17 快照：1M 上下文、384K 最大输出、
      // 原生视觉（官方 Vision ✓）；Go 目录推理档位 low/high/max，off 不带线上
      // 档位值。compat 两项沿用安装版目录的 opencode-go 同 id 条目：带 tools
      // 的请求须回传 reasoning_content（否则 400），思考开关走 DeepSeek 格式
      // （思考时 thinking 对象 enabled + reasoning_effort；off 时 thinking
      // disabled 关闭思考，不发送 reasoning_effort）；支持 strict 工具模式。Go
      // 上需在 Console 工作区隐私设置把 Regions 放开到 Global 才能调用。
      id: 'deepseek-v4.1-flash',
      name: 'DeepSeek V4.1 Flash',
      contextWindow: 1048576,
      maxTokens: 384000,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, low: 'low', high: 'high', max: 'max' },
      compat: {
        supportsStrictMode: true,
        requiresReasoningContentOnAssistantMessages: true,
        maxTokensField: 'max_tokens',
        thinkingFormat: 'deepseek',
      },
    },
    {
      // Google Gemini 4 Argon（2026-10-13 上线）：Gemini 4 旗舰，面向复杂
      // 软件工程、数理与长程自主 agent；1M 上下文、64K 最大输出、多模态输入；
      // 推理档位 low/medium/high。Go 上原生走 Google 协议，本路由经 Console
      // 转译走 OpenAI 兼容端点；目录条目不带 compat，仅声明输出上限字段。
      id: 'gemini-4-argon',
      name: 'Gemini 4 Argon',
      contextWindow: 1048576,
      maxTokens: 65536,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, low: 'low', medium: 'medium', high: 'high' },
      compat: { maxTokensField: 'max_tokens' },
    },
    {
      // 智谱 GLM-5.3（2026-08-14 上线）：旗舰，面向长程编码与 agent；1M 上下文、
      // 128K 最大输出、仅文本输入；推理档位 low/high/max。
      id: 'glm-5.3',
      name: 'GLM-5.3',
      contextWindow: 1000000,
      maxTokens: 131072,
      input: ['text'],
      reasoningEfforts: { off: null, low: 'low', high: 'high', max: 'max' },
      compat: { supportsStrictMode: true, maxTokensField: 'max_tokens' },
    },
    {
      // 腾讯 Hy4（2026-11-04 上线）：多模态生产力模型，强化 agent 与复杂任务
      // 执行；1M 上下文、64K 最大输出、图像输入；推理档位 none/high（off
      // 线上发送 none）。
      id: 'hy4',
      name: 'Hy4',
      contextWindow: 1048576,
      maxTokens: 65536,
      input: ['text', 'image'],
      reasoningEfforts: { off: 'none', high: 'high' },
      compat: { supportsStrictMode: true, maxTokensField: 'max_tokens' },
    },
    {
      // 月之暗面 Kimi K3.1 Pro（2026-10-23 上线）：多模态、1M 上下文、思考
      // 常开（官方规格关闭思考即 400，off 发送空值即保持默认）；推理档位
      // low/high/max。最大输出取安装版目录的 131072：线上目录与 models.dev
      // 标 1,048,576（等于上下文窗口），照搬则显式上限占满窗口、compaction
      // 消息预算归零。目录条目的会话中途系统消息 / 工具增补两项开关属
      // llm-pi-ai 保留字段，不可在种子声明，由目录同 id 条目按 id 继承。
      id: 'kimi-k3.1-pro',
      name: 'Kimi K3.1 Pro',
      contextWindow: 1048576,
      maxTokens: 131072,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, low: 'low', high: 'high', max: 'max' },
      compat: { supportsStrictMode: true, maxTokensField: 'max_tokens' },
    },
    {
      // 阿里 Qwen4 Max（2026-11-16 上线）：旗舰多模态，面向编码、办公与
      // 复杂 agent 任务；1M 上下文、256K 最大输出、图像输入；推理档位
      // low/high/xhigh（另有开关型 toggle，本路由下 off 不指定线上值）。
      // 尚未进入安装版 pi-ai 目录（1.5.2），规格据线上目录 + models.dev 手工
      // 声明；Go 上原生走 Anthropic Messages 协议，本路由经 Console 转译。
      id: 'qwen4-max',
      name: 'Qwen4 Max',
      contextWindow: 1000000,
      maxTokens: 262144,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, low: 'low', high: 'high', xhigh: 'xhigh' },
      compat: { maxTokensField: 'max_tokens' },
    },
  ],
}

/**
 * 播种判定：生效 providers 里本路由缺失、或与种子不深度一致（无论来自哪个
 * 层：滞后快照、用户在 Models 页的编辑、其他 bundle 的同名注册）即需要覆写；
 * 写入按 provider 键合并，只影响 opencode-go 这一个路由。
 * @param providers 生效配置的 providers 字典（describe().value.providers）。
 * @returns 是否需要播种/覆写。
 */
export function shouldSeed(providers: unknown): boolean {
  const route =
    typeof providers === 'object' && providers !== null
      ? (providers as Record<string, unknown>)[ROUTE]
      : undefined
  return !isDeepStrictEqual(route, PROFILE)
}

/**
 * 种子 profile 的深拷贝（导出供测试断言形状；调用方拿到独立副本）。
 * @returns opencode-go 的 PiAiProviderProfile。
 */
export function seedProfile(): SeedProfile {
  return structuredClone(PROFILE)
}

export const name = 'dsh-opencode-provider'

export function apply(ctx: any): void {
  // 等 loader settle 再读生效配置：apply 时 llm-pi-ai 可能尚未 ACTIVE，
  // describe() 会过滤非 ACTIVE 条目导致误判「组合里没有该适配器」。
  void ctx.loader.await().then(seed).catch(report)

  async function seed(): Promise<void> {
    // settings 为可选依赖（组合里可能没有 dsh-settings），缺失时告警跳过
    const settings = ctx.get('settings')
    if (settings === undefined) {
      ctx.logger.warn('dsh-opencode-provider: settings 服务不可用，跳过 provider 播种（需要 dsh-base 组合）')
      return
    }
    const descriptor = settings.describe().find((row: { ns: string }) => row.ns === NS)
    if (descriptor === undefined) {
      ctx.logger.warn(`dsh-opencode-provider: 组合中没有活跃的 ${NS} 条目，跳过 provider 播种`)
      return
    }
    if (!shouldSeed((descriptor.value ?? {}).providers)) return
    // 无 expectedRevision：启动期没有交互写入方，last-write-wins 即正确语义
    await settings.update(NS, { providers: { [ROUTE]: seedProfile() } })
    ctx.logger.info(`dsh-opencode-provider: ${ROUTE} 缺失或与种子不一致，已覆写为种子到用户层（profile cordis.patch.yml）`)
  }

  function report(error: unknown): void {
    // 播种失败不阻断启动：路由缺失的后果（UNKNOWN_MODEL）比整进程退出轻
    ctx.logger.warn('dsh-opencode-provider: provider 播种失败')
    ctx.logger.warn(error)
  }
}
