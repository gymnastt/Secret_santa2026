import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js';

const $ = id => document.getElementById(id);
const configured = SUPABASE_URL.startsWith('https://') &&
    !SUPABASE_URL.includes('REPLACE_') &&
    !SUPABASE_PUBLISHABLE_KEY.includes('REPLACE_');

let supabase;

function showStatus(message) {
    $('status').textContent = message;
}

function showError(error) {
    showStatus('Unable to complete that action: ' + error.message);
}

function setSignedIn(isSignedIn) {
    $('loggedOut').classList.toggle('hidden', isSignedIn);
    $('loggedIn').classList.toggle('hidden', !isSignedIn);
}

async function refreshSession() {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
        showError(sessionError);
        return;
    }

    const user = sessionData.session?.user || null;
    setSignedIn(!!user);
    if (!user) {
        showStatus('Sign in or request an account ♡');
        return;
    }

    const { data: profile, error } = await supabase
        .from('profiles')
        .select('display_name,status')
        .eq('id', user.id)
        .single();
    if (error) {
        showError(error);
        return;
    }

    $('identity').textContent = profile.display_name + ' · ' + user.email;
    $('approval').textContent = profile.status === 'approved'
        ? '✅ Your account is approved.'
        : profile.status === 'pending'
            ? '⏳ Your account is waiting for organizer approval.'
            : '❌ Your account request was not approved.';
    showStatus('Welcome, ' + profile.display_name + ' ♡');
}

$('login').addEventListener('submit', async event => {
    event.preventDefault();
    if (!configured) return;
    const button = event.submitter;
    button.disabled = true;
    try {
        const { error } = await supabase.auth.signInWithPassword({
            email: $('loginEmail').value.trim(),
            password: $('loginPassword').value
        });
        if (error) throw error;
        $('loginPassword').value = '';
        await refreshSession();
    } catch (error) {
        showError(error);
    } finally {
        button.disabled = false;
    }
});

$('signup').addEventListener('submit', async event => {
    event.preventDefault();
    if (!configured) return;
    const button = event.submitter;
    button.disabled = true;
    try {
        const { error } = await supabase.auth.signUp({
            email: $('email').value.trim(),
            password: $('password').value,
            options: {
                data: {
                    display_name: $('name').value.trim(),
                    requested_year: Number($('signupYear').value)
                }
            }
        });
        if (error) throw error;
        $('signup').reset();
        showStatus('Account request submitted! Check your email for a confirmation link, then wait for organizer approval.');
    } catch (error) {
        showError(error);
    } finally {
        button.disabled = false;
    }
});

$('logout').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
        showError(error);
        return;
    }
    await refreshSession();
});

if (!configured) {
    showStatus('Configure Supabase in supabase-config.js first. See SETUP-SUPABASE.md.');
    document.querySelectorAll('#login button, #signup button').forEach(button => {
        button.disabled = true;
    });
} else {
    supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    supabase.auth.onAuthStateChange(() => setTimeout(refreshSession, 0));
    refreshSession();
}
