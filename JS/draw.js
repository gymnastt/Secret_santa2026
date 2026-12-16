import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);
let user = null;
let profile = null;
let hasPreassignment = false;

function showStatus(message) {
    $('status').textContent = message;
}

function showPreDrawStatus(message) {
    $('preDrawStatus').textContent = message;
}

async function loadPreDraw() {
    const { data: members, error: membersError } = await supabase
        .from('profiles')
        .select('id,display_name')
        .eq('status', 'approved')
        .eq('requested_year', profile.requested_year)
        .neq('id', user.id)
        .order('display_name');
    if (membersError) {
        showPreDrawStatus('Could not load group members: ' + membersError.message);
        return;
    }

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose the person you already drew';
    $('priorRecipient').replaceChildren(
        placeholder,
        ...members.map(member => {
            const option = document.createElement('option');
            option.value = member.id;
            option.textContent = member.display_name;
            return option;
        })
    );

    const { data, error } = await supabase
        .from('secret_preassignments')
        .select('recipient_id')
        .eq('christmas_year', profile.requested_year)
        .eq('giver_id', user.id)
        .maybeSingle();
    if (error) {
        showPreDrawStatus('Could not load your saved entry: ' + error.message);
        return;
    }

    hasPreassignment = !!data;
    if (data) {
        $('alreadyDrew').checked = true;
        $('priorRecipient').value = data.recipient_id;
        $('clearPreDraw').classList.remove('hidden');
        showPreDrawStatus('Your existing draw is saved privately. The organizer will finalize the rest when everyone is ready.');
    } else {
        showPreDrawStatus('If you have not drawn yet, no entry is needed. The organizer will assign you when the draw is finalized.');
    }
    $('priorDrawFields').classList.toggle('hidden', !$('alreadyDrew').checked);
}

$('alreadyDrew').addEventListener('change', () => {
    $('priorDrawFields').classList.toggle('hidden', !$('alreadyDrew').checked);
    if (!$('alreadyDrew').checked && hasPreassignment) {
        showPreDrawStatus('Your saved entry is still active. Use “Remove my saved entry” if you no longer want it included.');
    }
});

$('savePreDraw').addEventListener('click', async () => {
    const recipient = $('priorRecipient').value;
    if (!recipient) {
        showPreDrawStatus('Choose the exact person you already drew.');
        return;
    }

    const button = $('savePreDraw');
    button.disabled = true;
    const { error } = await supabase.rpc('save_my_preassignment', {
        p_year: profile.requested_year,
        p_recipient: recipient
    });
    button.disabled = false;
    if (error) {
        showPreDrawStatus('Could not save your existing draw: ' + error.message);
        return;
    }
    hasPreassignment = true;
    $('clearPreDraw').classList.remove('hidden');
    showPreDrawStatus('Your existing draw is saved privately. The organizer will finalize the rest when everyone is ready.');
});

$('clearPreDraw').addEventListener('click', async () => {
    const button = $('clearPreDraw');
    button.disabled = true;
    const { error } = await supabase.rpc('clear_my_preassignment', {
        p_year: profile.requested_year
    });
    button.disabled = false;
    if (error) {
        showPreDrawStatus('Could not remove your saved entry: ' + error.message);
        return;
    }
    hasPreassignment = false;
    $('alreadyDrew').checked = false;
    $('priorRecipient').value = '';
    $('priorDrawFields').classList.add('hidden');
    button.classList.add('hidden');
    showPreDrawStatus('Your saved entry was removed.');
});

$('reveal').addEventListener('click', async () => {
    const button = $('reveal');
    button.disabled = true;
    const { data, error } = await supabase.rpc('my_secret_assignment', {
        p_year: profile.requested_year
    });
    button.disabled = false;
    if (error) {
        showStatus('Your assignment is not available yet. The organizer must finalize the draw first.');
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
        showSignInPrompt($('status'), 'Sign in to enter or reveal your draw.');
    } else if (!result.profile || result.profile.status !== 'approved') {
        showStatus('Your account must be approved before joining a draw.');
    } else {
        user = result.user;
        profile = result.profile;
        $('drawYear').textContent = String(profile.requested_year);
        $('drawSection').classList.remove('hidden');
        showStatus('Your draw and any existing-draw entry are private.');
        await loadPreDraw();
    }
}
