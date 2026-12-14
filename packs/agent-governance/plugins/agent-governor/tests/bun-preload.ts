// Lets agent sessions run these tests with plain `bun test` (they may not run `claude plugin test`).
// describe/expect/test come from bun:test; a test that takes the mod host fixture `($, on)` needs
// `claude plugin test`, so under bun it is skipped and named as such (the manager runs the full suite).
import { plugin } from 'bun'
import * as bunTest from 'bun:test'

type Fn = (...args: unknown[]) => unknown
const test = Object.assign(
  (name: string, fn: Fn, ...rest: unknown[]) =>
    fn.length > 0 ? bunTest.test.skip(`${name} [mod host: claude plugin test]`, fn as never) : bunTest.test(name, fn as never, ...(rest as [])),
  bunTest.test,
)

plugin({
  name: 'claude-code-testing-shim',
  setup(build) {
    build.module('claude-code/testing', () => ({ exports: { ...bunTest, test }, loader: 'object' }))
  },
})
