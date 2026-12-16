import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../supabase-config.js';

export const configured = SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('REPLACE_') &&
    !SUPABASE_PUBLISHABLE_KEY.includes('REPLACE_');

export const supabase = configured
    ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
    : null;

export async function getCurrentProfile() {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) return { user: null, profile: null, error: sessionError };

    const user = sessionData.session?.user || null;
    if (!user) return { user: null, profile: null, error: null };

    const { data: profile, error } = await supabase
        .from('profiles')
        .select('id,display_name,status,is_owner,requested_year')
        .eq('id', user.id)
        .single();
    return { user, profile, error };
}

export function showSignInPrompt(status, message) {
    status.textContent = message;
    const link = document.createElement('a');
    link.href = 'supabase-app.html';
    link.textContent = 'Sign in or request an account';
    status.append(' ', link);
}
