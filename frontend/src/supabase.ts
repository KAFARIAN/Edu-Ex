import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY; // the public "anon" or "publishable" key only

/** True when the page was opened from a password-reset email. Read before Supabase clears the address. */
export const openedFromReset = window.location.hash.includes('type=recovery');

export const supabase = url && key ? createClient(url, key) : null;
