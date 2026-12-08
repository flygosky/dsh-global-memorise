/**
 * Minimal verification for dsh-global-memorise.
 *
 * Runs the Host half's `agent/pre-step` waterfall against a fake agent loop, so
 * matching, per-message scope, dedupe, and cancellation are exercised without a
 * model turn. Uses a throwaway home directory, so the real
 * ~/.dsh/global-memorise/config.json is never read or written.
 *
 *   node verify.mjs
 *
 * Expected: `RESULT: PASS`.
 */
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const fixture = {
  keyword: { enabled: true, trigger: '233', action: '仅回答，不执行任何 agent' },
  task: { enabled: true, trigger: '解释代码', action: '必须一步一步详细解释代码' },
  person: { enabled: true, trigger: '大肥鱼', action: '用傲娇可爱的语气回答，可可爱爱' },
}

const home = await mkdtemp(join(tmpdir(), 'gm-verify-'))
await mkdir(join(home, '.dsh', 'global-memorise'), { recursive: true })
await writeFile(join(home, '.dsh', 'global-memorise', 'config.json'), JSON.stringify(fixture, null, 2))
process.env.USERPROFILE = home
process.env.HOME = home

const listeners = new Map()
const fakeCtx = {
  on(name, fn) {
    listeners.set(name, fn)
  },
  inject() {},
  effect() {
    return () => {}
  },
  logger: { warn: (...args) => console.warn('[warn]', ...args) },
}

const here = new URL('./index.js', import.meta.url)
const mod = await import(pathToFileURL(decodeURIComponent(here.pathname).replace(/^\/([A-Za-z]:)/, '$1')).href)
mod.apply(fakeCtx)

const pre = listeners.get('agent/pre-step')
if (pre === undefined) throw new Error('agent/pre-step listener missing')

const makeMessage = (id, text) => ({ id, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } })
const next = (messages) => async () => ({ kind: 'enter', messages, startsRequestSeries: true })
const run = (agentId, message) => pre({ agent: { id: agentId }, messages: [message] }, next([message]))
const dump = (label, out) => {
  console.log(`\n### ${label}: ${out.messages.length - 1} injected`)
  for (const message of out.messages.slice(1)) console.log(message.content[0].text)
}

const step1 = await run('s1', makeMessage('m1', '大肥鱼，先看这段 233 的代码，然后解释代码'))
dump('step1 (233 + 解释代码 + 大肥鱼)', step1)

const step2 = await run('s1', makeMessage('m2', '告诉我我的电脑配置是什么233'))
dump('step2 (只有 233，人物设定应失效)', step2)

const replay = await run('s1', makeMessage('m2', '告诉我我的电脑配置是什么233'))
console.log(`\n### replay same message: ${replay.messages.length - 1} injected`)

const step3 = await run('s1', makeMessage('m3', '今天天气不错'))
dump('step3 (什么都没命中，关键字应失效)', step3)

const step4 = await run('s1', makeMessage('m4', '再说一句无关的'))
console.log(`### step4 (同样什么都没命中，不应重复提醒): ${step4.messages.length - 1} injected`)

const other = await run('s2', makeMessage('n1', '另一个会话的普通消息'))
console.log(`### other agent, nothing fired before: ${other.messages.length - 1} injected`)

const texts = (out) => out.messages.slice(1).map((message) => message.content[0].text)
const cancels = (out) => texts(out).filter((text) => text.includes('这条用户消息没有命中触发内容')).length
const hits = (out) => texts(out).filter((text) => text.includes('这条用户消息命中了触发内容')).length

console.log(`\ncounts | step1 hits=${hits(step1)} | step2 hits=${hits(step2)} cancels=${cancels(step2)} | step3 cancels=${cancels(step3)}`)

const checks = [
  ['step1 injects 3', hits(step1) === 3],
  ['step1 keeps startsRequestSeries', step1.startsRequestSeries === true],
  ['step1 answer-only boundary allows lookups', texts(step1).some((text) => text.includes('web_search'))],
  ['step1 answer-only boundary forbids machine changes', texts(step1).some((text) => text.includes('写/改/删文件'))],
  ['step1 reminder is scoped to one message', texts(step1).every((text) => !text.includes('命中了') || text.includes('只对这条用户消息'))],
  ['step2 injects only the keyword reminder', hits(step2) === 1],
  ['step2 cancels the two stale capabilities', cancels(step2) === 2],
  ['replay injects nothing', replay.messages.length === 1],
  ['step3 cancels the stale keyword capability', hits(step3) === 0 && cancels(step3) === 1],
  ['step4 injects nothing', step4.messages.length === 1],
  ['other agent injects nothing', other.messages.length === 1],
]

console.log('')
let ok = true
for (const [label, pass] of checks) {
  console.log(`${pass ? 'ok  ' : 'FAIL'}  ${label}`)
  ok = ok && pass
}
console.log('\nRESULT:', ok ? 'PASS' : 'FAIL')
process.exitCode = ok ? 0 : 1