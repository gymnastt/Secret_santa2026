import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);

function showStatus(message) {
    $('status').textContent = message;
}

let profile = null;

$('reveal').addEventListener('click', async () => {
    const button = $('reveal');
    button.disabled = true;
    const { data, error } = await supabase.rpc('my_secret_assignment', {
        p_year: profile.requested_year
    });
    button.disabled = false;
    if (error) {
        showStatus('Could not reveal your match: ' + error.message +
            ' If no draw exists yet, ask the organizer to create it.');
        return;
    }
    $('assignment').textContent = '🎁 You are buying a gift for ' + data + '!';
    $('assignment').classList.remove('hidden');
});

if (!configured) {
    showStatus('Configure Supabase in supabase-config.js first.');
} else {
    const result = await getCurrentProfile();
    if (result.error) {
        showStatus('Could not load your account: ' + result.error.message);
    } else if (!result.user) {
        showSignInPrompt($('status'), 'Sign in to reveal your draw.');
    } else if (!result.profile || result.profile.status !== 'approved') {
        showStatus('Your account must be approved before you can view a draw.');
    } else {
        profile = result.profile;
        $('drawYear').textContent = String(profile.requested_year);
        $('drawSection').classList.remove('hidden');
        showStatus('Your draw is private. Reveal it when you are ready.');
    }
}
