import { afterEach } from 'vitest'

import os from 'os'
import path from 'path'
import { loadEnvConfig } from '@next/env'

// Runs before every test file's own imports, so no test can ever reach the development database. .env is read here
// (as Next does) rather than later by Prisma, so TEST_DATABASE_URL is known from the start: with it the app's database
// client uses that database, without it the client points at nothing and the integration suites skip themselves.
loadEnvConfig(process.cwd())
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://no-test-database@127.0.0.1:1/none'
// Files uploaded by tests go to a temporary folder, never to the development files or a bucket
process.env.STORAGE_PROVIDER = 'local'
process.env.LOCAL_STORAGE_DIR = path.join(os.tmpdir(), 'sahakar-test-storage')

// jest-dom matchers and RTL cleanup are only relevant (and only loadable) in a DOM test.
if (typeof document !== 'undefined') {
  const { cleanup } = await import('@testing-library/react')
  await import('@testing-library/jest-dom/vitest')
  afterEach(() => cleanup())
}
