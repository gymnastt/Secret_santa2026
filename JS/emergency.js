import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);
let year = 2027;

function showStatus(message) {
    $('status').textContent = message;
}

function renderRows(container, rows, names) {
    container.replaceChildren(...rows.map(row => {
        const card = document.createElement('article');
        card.className = 'card';
        card.textContent = (names.get(row.giver_id) || 'Member') + ' → ' +
            (names.get(row.recipient_id) || 'Member');
        return card;
    }));
    if (rows.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = 'No entries yet.';
        container.append(empty);
    }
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

    const [preResult, finalResult] = await Promise.all([
        supabase.from('secret_preassignments')
            .select('giver_id,recipient_id')
            .eq('christmas_year', year),
        supabase.from('secret_assignments')
            .select('giver_id,recipient_id')
            .eq('christmas_year', year)
    ]);
    if (preResult.error) {
        showStatus('Could not load submitted existing draws: ' + preResult.error.message);
        return;
    }
    if (finalResult.error) {
        showStatus('Could not load final assignments: ' + finalResult.error.message);
        return;
    }

    const names = new Map(members.map(member => [member.id, member.display_name]));
    $('preDrawCount').textContent = '(' + preResult.data.length + ' submitted)';
    renderRows($('preAssignments'), preResult.data, names);
    renderRows($('assignments'), finalResult.data, names);
    $('createDraw').disabled = finalResult.data.length > 0;
    $('resetDraw').disabled = preResult.data.length === 0 && finalResult.data.length === 0;
}

async function createDraw() {
    if (!window.confirm('Finalize the draw for ' + year + '? Submitted existing matches will be kept, and the remaining members will be assigned now.')) return;
    const button = $('createDraw');
    button.disabled = true;
    const { data, error } = await supabase.rpc('create_secret_draw', {
        p_year: year
    });
    if (error) {
        button.disabled = false;
        showStatus('Could not finalize the draw: ' + error.message);
        return;
    }
    showStatus('Draw finalized for ' + data + ' approved members.');
    await loadAssignments();
}

async function resetDraw() {
    if (!window.confirm('Reset ' + year + '? This clears the final assignments and all submitted existing-draw entries.')) return;
    const button = $('resetDraw');
    button.disabled = true;
    const { data, error } = await supabase.rpc('reset_secret_draw', {
        p_year: year
    });
    if (error) {
        button.disabled = false;
        showStatus('Could not reset the draw: ' + error.message);
        return;
    }
    showStatus('Cleared ' + data + ' stored draw entries for ' + year + '.');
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
