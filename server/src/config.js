// src/config.js
// This file MUST be the first import in index.js
// ES modules hoist all imports, so dotenv/config in index.js fires too late.
// By putting it here and importing this file first, env vars load before supabase.js runs.

import { config } from 'dotenv'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Load .env from project root (one level up from src/)
const result = config({ path: join(__dirname, '..', '.env') })

if (result.error) {
  console.warn('[CONFIG] Warning: Could not load .env file:', result.error.message)
} else {
  console.log('[CONFIG] .env loaded successfully')
}

// Validate required vars
const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY']
const missing = required.filter(key => !process.env[key])
if (missing.length > 0) {
  console.error('[CONFIG] Missing required env vars:', missing.join(', '))
  console.error('[CONFIG] Make sure your .env file exists at the project root and contains these keys.')
  process.exit(1)
}