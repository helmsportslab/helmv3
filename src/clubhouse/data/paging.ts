// The batched pager now lives in src/lib/supabase/fetch-all-rows-together.ts so the golf actions can use it too (Clubhouse data may not be imported from outside Clubhouse).
export { fetchAllRowsTogether, PAGES_TOGETHER } from '@/lib/supabase/fetch-all-rows-together';
