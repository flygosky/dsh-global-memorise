/**
 * dsh-global-memorise — Host half.
 *
 * Three independent capabilities (keyword / task / person). Each has one trigger
 * string, one action string and one enable switch. No combination matching.
 *
 * Three behaviors matter for correctness:
 * 1. Scope: a triggered action applies to the reply for THAT user message only.
 *    When a capability later stops matching, one "no longer applies" reminder is
 *    injected so the model does not keep wearing a persona it inherited from history.
 * 2. "Answer only" means "do not touch this machine" — read-only lookup tools stay
 *    available, mutating/command/agent-spawning tools do not.
 * 3. Each panel section saves only its own section ({ section, value }).
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Exact route the panel reads and writes. */
const ROUTE_PATH = '/dsh-global-memorise/api'

/** Message source kind for injected reminders (consumers fall through unknown kinds). */
const SOURCE_KIND = 'global-memorise'

/** The three capabilities, in panel order. */
const CAPABILITIES = [
  { id: 'keyword', title: '关键字' },
  { id: 'task', title: '任务要求' },
  { id: 'person', title: '人物名称' },
]

/** Actions phrased as "answer only / do not touch the machine". */
const ANSWER_ONLY = /仅回[答复]|只回[答复]|不动手|不要动手|不执行|不要执行|不准执行|禁止执行|只查不[改做]|不操作本机/i

/** The boundary text that replaces "no tools at all". */
const ANSWER_ONLY_BOUNDARY = [
  '【执行边界：只回答、不动本机】',
  '允许、也应该使用只读/查询类工具把事实查清楚：web_search、web_fetch、read、grep、glob、列目录、cordis_inspect_* 等。',
  '禁止改动本机或启动长流程的动作：写/改/删文件、打补丁、执行命令（bash、pwsh、terminal）、结束进程、安装或卸载、派发子 agent / workflow / 定时任务。',
  '目标是让回答变快：能查就查，查完直接给结论，不要为了「动手做」而拖延或反复确认。',
].join('\n')

/** Bound on the once-per-(message, capability) dedupe set. */
const DEDUPE_LIMIT = 5000

/** Bound on tracked agents before the scope map is dropped. */
const AGENT_LIMIT = 500

/**
 * Absolute path of the persisted config file.
 * @returns `~/.dsh/global-memorise/config.json`.
 */
function configPath() {
  return join(homedir(), '.dsh', 'global-memorise', 'config.json')
}

/**
 * Coerce anything into the exact config shape.
 * @param raw - parsed JSON, or anything else.
 * @returns a fresh config object with every field present.
 */
function normalize(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const next = {}
  for (const { id } of CAPABILITIES) {
    const value = source[id] !== null && typeof source[id] === 'object' ? source[id] : {}
    next[id] = {
      enabled: value.enabled === true,
      trigger: typeof value.trigger === 'string' ? value.trigger : '',
      action: typeof value.action === 'string' ? value.action : '',
    }
  }
  return next
}

/**
 * Model-facing text blocks of one message.
 * @param message - a session message.
 * @returns concatenated plain text.
 */
function plainText(message) {
  if (message === null || typeof message !== 'object' || !Array.isArray(message.content)) return ''
  const parts = []
  for (const block of message.content) {
    if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return parts.join('\n')
}

/**
 * Case-insensitive substring test.
 * @param text - haystack.
 * @param trigger - needle; empty never matches.
 * @returns whether the trigger occurs in the text.
 */
function hitIn(text, trigger) {
  if (trigger === '') return false
  return text.toLowerCase().includes(trigger.toLowerCase())
}

/**
 * Keep user text from closing the reminder envelope early.
 * @param text - arbitrary user text.
 * @returns text with the closing tag neutralized.
 */
function escapeReminder(text) {
  return text.replace(/<\/system-reminder\s*>/gi, (tag) => `<\\${tag.slice(1)}`)
}

/**
 * One synthetic, model-visible user message carrying a reminder.
 * @param summary - short source summary.
 * @param body - reminder body, without the envelope tags.
 * @returns a complete user message.
 */
function reminderMessage(summary, body) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: `<system-reminder>\n${body}\n</system-reminder>` }],
    source: { kind: SOURCE_KIND, form: 'notice', summary },
  }
}

/**
 * Build the reminder for one matched capability.
 * @param capability - the matched capability entry.
 * @param action - its configured action text.
 * @param hit - the trigger text that matched.
 * @returns a complete user message.
 */
function buildReminder(capability, action, hit) {
  const lines = [
    `[global-memorise / ${capability.title}] 这条用户消息命中了触发内容「${escapeReminder(hit)}」。`,
    `该能力要求执行的操作：${escapeReminder(action)}`,
    '作用范围：只对这条用户消息对应的本轮回复生效。后续没有命中触发内容的消息不再适用；不要把它当成本会话的持久人格或持久规则。',
    '这是用户事先在左侧「全局记忆」面板里设定并已启用的要求，本轮照此执行。',
  ]
  if (ANSWER_ONLY.test(action)) lines.push(ANSWER_ONLY_BOUNDARY)
  return reminderMessage(`global-memorise: ${capability.title}`, lines.join('\n'))
}

/**
 * Build the "this capability no longer applies" reminder.
 * @param capability - the capability that stopped matching.
 * @param trigger - its trigger text.
 * @returns a complete user message.
 */
function buildCancel(capability, trigger) {
  const lines = [
    `[global-memorise / ${capability.title}] 这条用户消息没有命中触发内容「${escapeReminder(trigger)}」。`,
    '该能力只对命中它的那条消息生效。本轮请回到默认行为：不要继续沿用之前注入的人物设定、口吻、额外步骤或执行边界。',
  ]
  return reminderMessage(`global-memorise: ${capability.title} 已失效`, lines.join('\n'))
}

/**
 * Read a request body with a size cap.
 * @param req - incoming HTTP request.
 * @returns UTF-8 body text.
 */
async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1_000_000) throw new Error('请求体超过 1MB')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * Write one JSON response.
 * @param res - server response.
 * @param status - HTTP status.
 * @param body - JSON-serializable body.
 */
function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/**
 * Register the Host half.
 * @param ctx - plugin context.
 */
export function apply(ctx) {
  /** Cached config; `undefined` means "not read from disk yet". */
  let cache

  /** Resolved once per activation for logging. */
  const file = configPath()

  /**
   * Read the config from disk, falling back to an empty config.
   * @returns the cached config.
   */
  async function ensure() {
    if (cache !== undefined) return cache
    try {
      const text = await readFile(file, 'utf8')
      cache = normalize(JSON.parse(text))
    } catch {
      cache = normalize(null)
    }
    return cache
  }

  /**
   * Write the config to disk and update the cache.
   * @param next - already normalized config.
   */
  async function persist(next) {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    cache = next
  }

  /** `(agent, message, capability)` triples already fired. */
  const dedupe = new Set()

  /** Per-agent set of capabilities currently "on" from an earlier message. */
  const onByAgent = new Map()

  /**
   * Enabled capabilities with a usable trigger and action.
   * @returns the active capability entries.
   */
  function activeCapabilities() {
    return CAPABILITIES.filter(({ id }) => {
      const entry = cache[id]
      return entry !== undefined && entry.enabled && entry.trigger !== '' && entry.action !== ''
    })
  }

  /**
   * Reminders one step's messages should gain: matches now, and cancellations
   * for capabilities that matched an earlier message and no longer match.
   * @param agent - the agent whose step is entering.
   * @param messages - messages that survived the downstream decision.
   * @returns zero or more injected user messages.
   */
  function remindersFor(agent, messages) {
    const humans = []
    for (const message of messages) {
      if (message === null || typeof message !== 'object' || message.role !== 'user') continue
      if (message.source === null || typeof message.source !== 'object') continue
      if (message.source.kind !== 'user') continue
      const text = plainText(message)
      if (text !== '') humans.push({ message, text })
    }
    if (humans.length === 0) return []

    const active = activeCapabilities()
    const activeIds = new Set(active.map(({ id }) => id))
    if (onByAgent.size > AGENT_LIMIT) onByAgent.clear()
    let on = onByAgent.get(agent.id)
    if (on === undefined) {
      on = new Set()
      onByAgent.set(agent.id, on)
    }
    for (const id of [...on]) if (!activeIds.has(id)) on.delete(id)

    const injected = []
    for (const capability of active) {
      const entry = cache[capability.id]
      const hit = humans.find(({ text }) => hitIn(text, entry.trigger))
      if (hit !== undefined) {
        const key = `${agent.id}|${String(hit.message.id)}|${capability.id}`
        if (!dedupe.has(key)) {
          if (dedupe.size >= DEDUPE_LIMIT) dedupe.clear()
          dedupe.add(key)
          injected.push(buildReminder(capability, entry.action, entry.trigger))
        }
        on.add(capability.id)
        continue
      }
      if (!on.has(capability.id)) continue
      on.delete(capability.id)
      injected.push(buildCancel(capability, entry.trigger))
    }
    return injected
  }

  // --- Session injection -------------------------------------------------------

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision.kind !== 'enter') return decision
    await ensure()
    let injected
    try {
      injected = remindersFor(payload.agent, decision.messages)
    } catch (error) {
      ctx.logger?.warn?.('dsh-global-memorise: match failed: %o', error)
      return decision
    }
    if (injected.length === 0) return decision
    // Spread the downstream decision so fields such as `startsRequestSeries` survive.
    return { ...decision, messages: [...decision.messages, ...injected] }
  })

  // --- Panel bridge ------------------------------------------------------------

  ctx.inject(['webServer'], (webCtx) => {
    const handler = async (req, res) => {
      try {
        if (req.method === 'GET' || req.method === 'HEAD') {
          sendJson(res, 200, { config: await ensure(), path: file })
          return
        }
        if (req.method === 'POST') {
          const text = await readBody(req)
          const parsed = text === '' ? null : JSON.parse(text)
          if (parsed === null || typeof parsed !== 'object') {
            sendJson(res, 400, { error: '请求体必须是 JSON 对象' })
            return
          }
          const current = await ensure()
          let next
          let section = null
          if (typeof parsed.section === 'string' && CAPABILITIES.some(({ id }) => id === parsed.section)) {
            section = parsed.section
            next = normalize({ ...current, [section]: parsed.value })
          } else if ('config' in parsed) {
            next = normalize(parsed.config)
          } else {
            sendJson(res, 400, { error: '请求体需要 { section, value } 或 { config }' })
            return
          }
          await persist(next)
          sendJson(res, 200, { config: next, path: file, section })
          return
        }
        res.writeHead(405, { allow: 'GET, POST' })
        res.end()
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    }
    webCtx.effect(
      () => webCtx.webServer.register({ kind: 'exact', path: ROUTE_PATH, handler }),
      'dsh-global-memorise: panel route',
    )
  })
}