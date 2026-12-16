import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);
let year = 2027;

function showStatus(message) {
    $('status').textContent = message;
}

async function loadAssignments() {
    const { data: members, error: membersError } = await supabase
        .from('profiles')
        .select('id,display_name')
        .eq('status', 'approved')
        .eq('requested_year', year)
        .order('display_name');
    if (membersError) {
        showStatus('Could not load members: ' + membersError.message);
        return;
    }
    const { data: assignments, error } = await supabase
        .from('secret_assignments')
        .select('giver_id,recipient_id')
        .eq('christmas_year', year);
    if (error) {
        showStatus('Could not load assignments: ' + error.message);
        return;
    }

    const names = new Map(members.map(member => [member.id, member.display_name]));
    $('assignments').replaceChildren(...assignments.map(assignment => {
        const card = document.createElement('article');
        card.className = 'card';
        card.textContent = names.get(assignment.giver_id) + ' → ' +
            names.get(assignment.recipient_id);
        return card;
    }));
    if (assignments.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = 'There is no draw for this year yet.';
        $('assignments').append(empty);
    }
}

async function createDraw() {
    if (!window.confirm('Create a new draw for ' + year + '? This replaces any existing assignments for that year.')) return;
    const button = $('createDraw');
    button.disabled = true;
    const { data, error } = await supabase.rpc('create_secret_draw', {
        p_year: year
    });
    button.disabled = false;
    if (error) {
        showStatus('Could not create the draw: ' + error.message);
        return;
    }
    showStatus('Draw created for ' + data + ' approved members.');
    await loadAssignments();
}

async function resetDraw() {
    if (!window.confirm('Clear every assignment for ' + year + '? Participants will no longer be able to reveal their match.')) return;
    const button = $('resetDraw');
    button.disabled = true;
    const { data, error } = await supabase.rpc('reset_secret_draw', {
        p_year: year
    });
    button.disabled = false;
    if (error) {
        showStatus('Could not clear the draw: ' + error.message);
        return;
    }
    showStatus('Cleared ' + data + ' assignments for ' + year + '.');
    await loadAssignments();
}

for (let optionYear = 2026; optionYear <= 2100; optionYear++) {
    const option = document.createElement('option');
    option.value = String(optionYear);
    option.textContent = String(optionYear);
    $('drawYear').append(option);
}
$('drawYear').value = String(year);
$('drawYear').addEventListener('change', async () => {
    year = Number($('drawYear').value);
    await loadAssignments();
});
$('createDraw').addEventListener('click', createDraw);
$('resetDraw').addEventListener('click', resetDraw);

if (!configured) {
    showStatus('Configure Supabase in supabase-config.js first.');
} else {
    const result = await getCurrentProfile();
    if (result.error) {
        showStatus('Could not load your account: ' + result.error.message);
    } else if (!result.user) {
        showSignInPrompt($('status'), 'Sign in to access organizer tools.');
    } else if (!result.profile || result.profile.status !== 'approved' || !result.profile.is_owner) {
        showStatus('Emergency tools are only available to the approved organizer.');
    } else {
        year = result.profile.requested_year;
        $('drawYear').value = String(year);
        $('ownerTools').classList.remove('hidden');
        showStatus('Organizer-only access verified.');
        await loadAssignments();
    }
}
