// pwa-kit: feedback/test/feedback.test.mjs v1
// node --experimental-strip-types --test test/feedback.test.mjs, with feedback.ts beside it (change the import to where it lives).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { DAILY_REPORTS, feedbackTool, sendFeedback } from '../functions/feedback.ts'

const sqlite = new DatabaseSync(':memory:')
sqlite.exec(readFileSync(new URL('../db/feedback.sql', import.meta.url), 'utf8'))
const db = { prepare: (q) => ({ bind: (...a) => ({ first: async () => sqlite.prepare(q).get(...a) ?? null, run: async () => sqlite.prepare(q).run(...a) }) }) }

const posted = []
const comments = []
let status = 201, commentsFail = false
globalThis.fetch = async (url, init) => {
  if (url.endsWith('/comments')) { if (commentsFail) throw new Error('down'); comments.push({ url, body: JSON.parse(init.body).body }); return new Response('{}', { status: 201 }) }
  posted.push({ url, headers: init.headers, body: JSON.parse(init.body) })
  return new Response(JSON.stringify({ number: posted.length, html_url: `https://github.com/o/r/issues/${posted.length}` }), { status })
}
const config = { service: 'Test App', repo: 'o/r', public: true, never: 'message contents' }
const send = (report, more = {}) => sendFeedback({ ...config, db, token: 't0k', host: 'app.example', account: 'acc-1', report, pr: 7, ...more })
const bug = { kind: 'bug', title: 'inbox times out', details: 'Called inbox, expected messages, got a 500. Ask @octocat.' }

test('the tool says the report is public and what to leave out', () => {
  const t = feedbackTool(config)
  assert.match(t.description, /PUBLIC GitHub issue in o\/r/)
  assert.match(t.description, /Never include message contents/)
})
test('a report becomes a labelled issue that names no account and notifies nobody', async () => {
  const r = await send(bug)
  assert.deepEqual(r, { ok: true, text: 'Filed as issue #1: https://github.com/o/r/issues/1' })
  const { url, headers, body } = posted[0]
  assert.equal(url, 'https://api.github.com/repos/o/r/issues')
  assert.equal(headers.authorization, 'Bearer t0k')
  assert.equal(headers['user-agent'], 'test-app')
  assert.equal(body.title, 'Bug: inbox times out')
  assert.deepEqual(body.labels, ['from-agent', 'bug'])
  assert.ok(!JSON.stringify(body).includes('acc-1') && !body.body.includes('@octocat'))
  assert.deepEqual(comments, [{ url: 'https://api.github.com/repos/o/r/issues/7/comments', body: 'New report: #1' }])
  assert.equal(sqlite.prepare('SELECT account FROM feedback_reports WHERE issue = 1').get().account, 'acc-1')
})
test('with a private repo nobody is told it is public, or given a link they can\'t open', async () => {
  const d = feedbackTool({ ...config, public: false }).description
  assert.ok(!/PUBLIC|o\/r/.test(d) && d.includes('Only the people who run it'))
  const r = await send(bug, { public: false, account: 'acc-3' })
  assert.match(r.text, /^Sent, as report #\d+\.$/)
})
test('bad input and a refusal from GitHub file nothing and don\'t count', async () => {
  const before = posted.length
  assert.equal((await send({ ...bug, title: 'x' })).ok, false)
  assert.equal((await send({ ...bug, kind: 'rant' })).ok, false)
  assert.equal(posted.length, before)
  status = 403
  const r = await send(bug)
  status = 201
  assert.ok(!r.ok && r.text.includes('GitHub said 403') && r.text.includes('github.com/o/r/issues'))
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM feedback_reports WHERE account = \'acc-1\'').get().n, 1)
})
test('a failed comment doesn\'t fail the report, and the limit is per account', async () => {
  commentsFail = true
  assert.ok((await send(bug)).ok)
  commentsFail = false
  for (let i = 2; i < DAILY_REPORTS; i++) assert.ok((await send(bug)).ok)
  assert.match((await send(bug)).text, /daily limit/)
  assert.ok((await send(bug, { account: 'acc-2' })).ok)
})
