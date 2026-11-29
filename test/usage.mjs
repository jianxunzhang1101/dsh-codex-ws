// Offline regression for cached-token accounting: DSH `inputTokens` must exclude
// `cacheReadTokens`, while the Responses `input_tokens` already includes them.
import assert from 'node:assert/strict'
import { ResponseStreamMapper } from '../lib/responses.js'

function usageFrom(usage, type = 'response.completed') {
  const chunks = new ResponseStreamMapper().handleEvent({ type, response: { model: 'gpt-test', usage } })
  const found = chunks.filter((c) => c.type === 'usage')
  assert.equal(found.length, 1, `${type} should emit exactly one usage chunk`)
  return found[0].usage
}

const cases = [
  ['partial cache hit', () => {
    const usage = { input_tokens: 3194, input_tokens_details: { cached_tokens: 2944 }, output_tokens: 5, total_tokens: 3199 }
    const expected = { inputTokens: 250, outputTokens: 5, totalTokens: 3199, cacheReadTokens: 2944 }
    assert.deepEqual(usageFrom(usage), expected)
    assert.deepEqual(usageFrom(usage, 'response.incomplete'), expected)
  }],
  ['full cache hit', () => {
    assert.deepEqual(
      usageFrom({ input_tokens: 1000, input_tokens_details: { cached_tokens: 1000 }, output_tokens: 10, total_tokens: 1010 }),
      { inputTokens: 0, outputTokens: 10, totalTokens: 1010, cacheReadTokens: 1000 },
    )
  }],
  ['explicit zero is kept', () => {
    assert.deepEqual(
      usageFrom({ input_tokens: 500, input_tokens_details: { cached_tokens: 0 }, output_tokens: 7, total_tokens: 507 }),
      { inputTokens: 500, outputTokens: 7, totalTokens: 507, cacheReadTokens: 0 },
    )
  }],
  ['missing cache count', () => {
    for (const usage of [
      { input_tokens: 500, output_tokens: 7, total_tokens: 507 },
      { input_tokens: 500, input_tokens_details: {}, output_tokens: 7, total_tokens: 507 },
      { input_tokens: 500, input_tokens_details: { cached_tokens: null }, output_tokens: 7, total_tokens: 507 },
    ]) {
      assert.deepEqual(usageFrom(usage), { inputTokens: 500, outputTokens: 7, totalTokens: 507 })
    }
  }],
  ['invalid cache count is ignored', () => {
    for (const cached of [600, -1, 1.5, 'abc', '', Number.MAX_SAFE_INTEGER + 2]) {
      const got = usageFrom({ input_tokens: 500, input_tokens_details: { cached_tokens: cached }, output_tokens: 7, total_tokens: 507 })
      assert.deepEqual(got, { inputTokens: 500, outputTokens: 7, totalTokens: 507 }, `cached_tokens=${String(cached)}`)
    }
  }],
  ['prompt_tokens_details and total fallback', () => {
    const got = usageFrom({ prompt_tokens: 800, prompt_tokens_details: { cached_tokens: 300 }, completion_tokens: 20 })
    assert.deepEqual(got, { inputTokens: 500, outputTokens: 20, totalTokens: 820, cacheReadTokens: 300 })
    assert.equal('cacheWriteTokens' in got, false)
  }],
]

let failed = 0
for (const [name, run] of cases) {
  try {
    run()
    console.log(`ok - ${name}`)
  } catch (error) {
    failed++
    console.log(`not ok - ${name}\n  ${error.message.split('\n').join('\n  ')}`)
  }
}
if (failed) {
  console.log(`usage: ${failed}/${cases.length} failed`)
  process.exit(1)
}
console.log(`usage: ${cases.length}/${cases.length} passed`)
