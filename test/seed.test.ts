// 播种器静态与 apply 级校验：
// 1. 种子 profile 满足 llm-pi-ai 路由的硬性要求（api、baseURL、非空
//    models —— 缺失会提交到 Host 才被拒）；
// 2. 规格基准守卫：种子恰为 Go 目录的六个精选模型，关键字段与 OpenCode Go
//    线上目录 / models.dev / 安装版 pi-ai 目录同 id 条目一致（模型跟进改种子
//    时须同步本基准）；显式 maxTokens 须给 compaction 消息预算留足余量；
// 3. patch 不目标 `llm-pi-ai` 行（多 bundle 覆盖问题的回归守卫）；
// 4. shouldSeed 判定：路由缺失或与种子不深度一致（任意层来源）即覆写，
//    深度一致才跳过；
// 5. apply 级守卫：不一致经 settings 覆写为种子、一致不写、缺 settings /
//    缺 llm-pi-ai 条目时告警跳过不抛错。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, name, ROUTE, seedProfile, shouldSeed } from '../src/index.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

test('seed profile satisfies the route requirements', () => {
  const profile = seedProfile()
  assert.ok(profile.api.length > 0, 'api 必填')
  assert.ok(/^https?:\/\//.test(profile.baseURL), 'baseURL 必须是 http(s) URL')
  assert.ok(profile.apiKeyEnv.length > 0, 'apiKeyEnv 必填（凭证引用名）')
  assert.ok(profile.models.length > 0, '至少一个模型，否则 Host 以 resolves no models 拒绝')
  for (const model of profile.models) {
    assert.ok(model.id.length > 0, '模型 id 必填')
    assert.ok(model.contextWindow > 0, '模型 contextWindow 必须为正')
    assert.ok(model.maxTokens > 0, '模型 maxTokens 必须为正')
    assert.ok(model.input.length > 0, '模型 input 非空')
    assert.ok(Object.keys(model.reasoningEfforts).length > 0, '模型需声明推理等级映射')
  }
})

test('seed offers exactly the six curated Go models with the documented specs', () => {
  const profile = seedProfile()
  assert.equal(ROUTE, 'opencode-go')
  assert.equal(profile.displayName, 'OpenCode Go')
  assert.equal(profile.apiKeyEnv, 'OPENCODE_API_KEY')
  assert.equal(profile.api, 'openai-completions')
  assert.equal(profile.baseURL, 'https://opencode.ai/inference/go/openai/v1')
  // 路由级默认推理等级：全部种子模型均支持 high
  assert.equal(profile.reasoning, 'high')

  // 恰为这六个模型；顺序即选择器顺序：模型 id 字典序
  const ids = profile.models.map((m) => m.id)
  assert.deepEqual(ids, [
    'deepseek-v4.1-flash',
    'gemini-4-argon',
    'glm-5.3',
    'hy4',
    'kimi-k3.1-pro',
    'qwen4-max',
  ])
  assert.deepEqual(ids, [...ids].sort(), '模型应按 id 字典序排列')
  const byId = new Map(profile.models.map((m) => [m.id, m]))

  // 规格基准（2026-11-27 核实）：上下文 / 最大输出 / 输入模态 / 推理档位据
  // OpenCode Go 线上目录（GET /inference/go/v1/models）与 models.dev 的
  // opencode-go 条目；档位按线上拼写恒等映射、目录未列出的档位不声明；
  // compat 仅声明 Go 端点的输出上限字段与目录同 id 条目的 strict 工具模式、
  // DeepSeek 思考开关（其余交自动检测与目录条目继承）
  const expected: Record<string, {
    name: string
    contextWindow: number
    maxTokens: number
    input: string[]
    reasoningEfforts: unknown
    compat?: unknown
  }> = {
    'deepseek-v4.1-flash': {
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
    'gemini-4-argon': {
      name: 'Gemini 4 Argon',
      contextWindow: 1048576,
      maxTokens: 65536,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, low: 'low', medium: 'medium', high: 'high' },
      compat: { maxTokensField: 'max_tokens' },
    },
    'glm-5.3': {
      name: 'GLM-5.3',
      contextWindow: 1000000,
      maxTokens: 131072,
      input: ['text'],
      reasoningEfforts: { off: null, low: 'low', high: 'high', max: 'max' },
      compat: { supportsStrictMode: true, maxTokensField: 'max_tokens' },
    },
    'hy4': {
      name: 'Hy4',
      contextWindow: 1048576,
      maxTokens: 65536,
      input: ['text', 'image'],
      reasoningEfforts: { off: 'none', high: 'high' },
      compat: { supportsStrictMode: true, maxTokensField: 'max_tokens' },
    },
    // 最大输出取安装版 pi-ai 目录的 131072，而非线上目录的 1,048,576（等于
    // 上下文窗口，显式声明会让 compaction 消息预算归零）
    'kimi-k3.1-pro': {
      name: 'Kimi K3.1 Pro',
      contextWindow: 1048576,
      maxTokens: 131072,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, low: 'low', high: 'high', max: 'max' },
      compat: { supportsStrictMode: true, maxTokensField: 'max_tokens' },
    },
    'qwen4-max': {
      name: 'Qwen4 Max',
      contextWindow: 1000000,
      maxTokens: 262144,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, low: 'low', high: 'high', xhigh: 'xhigh' },
      compat: { maxTokensField: 'max_tokens' },
    },
  }
  assert.deepEqual([...byId.keys()].sort(), Object.keys(expected).sort(), '模型集合应与基准一致')
  for (const [id, spec] of Object.entries(expected)) {
    const model = byId.get(id)!
    assert.equal(model.name, spec.name, `${id} name`)
    assert.equal(model.contextWindow, spec.contextWindow, `${id} contextWindow`)
    assert.equal(model.maxTokens, spec.maxTokens, `${id} maxTokens`)
    assert.deepEqual(model.input, spec.input, `${id} input`)
    assert.deepEqual(model.reasoningEfforts, spec.reasoningEfforts, `${id} reasoningEfforts`)
    assert.deepEqual(model.compat, spec.compat, `${id} compat`)
    // Go 端点的 OpenAI 兼容实现读取 max_tokens；自动检测会误判为
    // max_completion_tokens，每个模型都须显式声明
    assert.equal(model.compat?.maxTokensField, 'max_tokens', `${id} 须声明 maxTokensField: max_tokens`)
    // 显式 maxTokens 即每请求默认输出上限：compaction 以 contextWindow −
    // 该上限为消息预算，至少留出半个窗口
    assert.ok(
      model.contextWindow - model.maxTokens >= model.contextWindow / 2,
      `${id} maxTokens ${model.maxTokens} 占用 contextWindow ${model.contextWindow} 过半，compaction 消息预算不足`,
    )
  }
  // 路由默认档位须被每个模型支持（否则 Host 描述模型时丢弃默认值）
  for (const model of profile.models) {
    assert.ok(Object.keys(model.reasoningEfforts).includes(profile.reasoning), `${model.id} 应支持路由默认档位 ${profile.reasoning}`)
  }
})

test('patch inserts own row and never targets the llm-pi-ai row', () => {
  const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')
  assert.ok(patch.includes('- id: dsh-opencode-provider'), 'patch 应插入 dsh-opencode-provider 自身挂载行')
  assert.ok(!/^\s*-\s+id:\s*llm-pi-ai\s*$/m.test(patch),
    'patch 不得目标 llm-pi-ai 行（整行替换会覆盖其他 bundle 的 providers）')
})

test('shouldSeed overwrites when the route is missing or does not match the seed', () => {
  // 缺失 / 其他路由 → 需要播种
  assert.equal(shouldSeed(undefined), true)
  assert.equal(shouldSeed({}), true)
  assert.equal(shouldSeed({ openrouter: {} }), true)
  // 按量付费 Console 的同名族路由（opencode）不是本路由
  assert.equal(shouldSeed({ opencode: {} }), true)
  // 与种子深度一致（无论来自哪个层）才跳过
  assert.equal(shouldSeed({ 'opencode-go': seedProfile() }), false)
  // 存在但不匹配：空对象 / 多余模型（目录全量）/ 滞后快照（缺最新模型）/
  // 仅顺序不同 / 用户编辑 → 覆写为种子
  assert.equal(shouldSeed({ 'opencode-go': {} }), true)
  const extra = seedProfile()
  extra.models.push({ ...extra.models[0], id: 'glm-5.3-flash' })
  assert.equal(shouldSeed({ 'opencode-go': extra }), true)
  assert.equal(shouldSeed({ 'opencode-go': staleSeed() }), true)
  const reordered = seedProfile()
  reordered.models.reverse()
  assert.equal(shouldSeed({ 'opencode-go': reordered }), true)
  const edited = seedProfile()
  edited.displayName = 'My OpenCode'
  assert.equal(shouldSeed({ 'opencode-go': edited }), true)
})

test('seed overwrites a mismatched route through the settings service', async () => {
  // apply 级守卫：生效路由与种子不一致（如用户层仍是缺 qwen4-max 的旧快照）
  // 时经 settings.update 按 provider 键覆写为种子；一致时不产生写入。
  const updates: Array<[string, unknown]> = []
  const stale = staleSeed()
  const makeSettings = (mismatch: boolean) => ({
    describe: () => [
      { ns: 'llm-pi-ai', value: { providers: { 'opencode-go': mismatch ? stale : seedProfile() } } },
    ],
    update: async (ns: string, patch: unknown) => {
      updates.push([ns, patch])
    },
  })
  const makeCtx = (mismatch: boolean) => ({
    logger: { warn: () => {}, info: () => {} },
    loader: { await: async () => {} },
    get: (n: string) => (n === 'settings' ? makeSettings(mismatch) : undefined),
  })
  // 不一致 → 恰好写入一次，payload 为种子
  apply(makeCtx(true))
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(updates.length, 1, '不匹配时应恰好写入一次')
  const [ns, patch] = updates[0] as [string, { providers: Record<string, unknown> }]
  assert.equal(ns, 'llm-pi-ai')
  assert.deepEqual(patch.providers[ROUTE], seedProfile())
  // 一致 → 不再写入
  apply(makeCtx(false))
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(updates.length, 1, '与种子一致时不应写入')
  assert.equal(name, 'dsh-opencode-provider')
})

test('seed skips quietly when settings or the pi-ai row is absent', async () => {
  const warnings: unknown[] = []
  const baseCtx = {
    logger: { warn: (msg: unknown) => warnings.push(msg), info: () => {} },
    loader: { await: async () => {} },
  }
  // 缺 settings 服务 → 告警跳过，不抛错
  apply({ ...baseCtx, get: () => undefined })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(warnings.length, 1)
  // 有 settings 但组合无活跃 llm-pi-ai 条目 → 告警跳过，不写入
  const updates: unknown[] = []
  apply({
    ...baseCtx,
    get: (n: string) => n === 'settings'
      ? { describe: () => [], update: async (...args: unknown[]) => { updates.push(args) } }
      : undefined,
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(warnings.length, 2)
  assert.equal(updates.length, 0)
})

/**
 * 滞后快照：用户层仍是未收录 qwen4-max（2026-11-16 上线）之前的种子，
 * 模拟已播种到用户层的旧版（重启后应被当前种子覆写）。
 */
function staleSeed() {
  const stale = seedProfile()
  stale.models = stale.models.filter((m) => m.id !== 'qwen4-max')
  return stale
}
