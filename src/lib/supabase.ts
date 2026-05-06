import { createClient } from '@supabase/supabase-js'

const DEV_SKIP_AUTH = import.meta.env.VITE_DEV_SKIP_AUTH === 'true'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!DEV_SKIP_AUTH) {
  if (!supabaseUrl || supabaseUrl === 'https://your-project-ref.supabase.co') {
    throw new Error(
      'VITE_SUPABASE_URL is not set. Copy .env.example to .env and fill in your Supabase project URL.'
    )
  }

  if (!supabaseAnonKey || supabaseAnonKey === 'your-anon-key-here') {
    throw new Error(
      'VITE_SUPABASE_ANON_KEY is not set. Copy .env.example to .env and fill in your Supabase anon key.'
    )
  }
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-key'
)
