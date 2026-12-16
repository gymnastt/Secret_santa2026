import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);

function showStatus(message) {
    $('status').textContent = message;
}

async function loadRequests() {
    const { data, error } = await supabase
        .from('profiles')
        .select('id,display_name,email,requested_year')
        .eq('status', 'pending')
        .order('created_at');
    if (error) {
        showStatus('Could not load requests: ' + error.message);
        return;
    }

    $('requestCount').textContent = '(' + data.length + ')';
    $('requests').replaceChildren(...data.map(request => {
        const card = document.createElement('article');
        card.className = 'card';
        const details = document.createElement('p');
        details.textContent = request.display_name + ' · ' + request.email +
            ' · Christmas ' + request.requested_year;
        const approve = document.createElement('button');
        approve.type = 'button';
        approve.textContent = 'Approve';
        const reject = document.createElement('button');
        reject.type = 'button';
        reject.className = 'danger';
        reject.textContent = 'Reject';

        async function review(approved) {
            if (!window.confirm((approved ? 'Approve ' : 'Reject ') + request.display_name + '?')) return;
            approve.disabled = true;
            reject.disabled = true;
            const { error: reviewError } = await supabase.rpc('review_account', {
                p_user: request.id,
                p_approve: approved
            });
            approve.disabled = false;
            reject.disabled = false;
            if (reviewError) {
                showStatus('Could not review this request: ' + reviewError.message);
                return;
            }
            showStatus('Request reviewed.');
            await loadRequests();
        }

        approve.addEventListener('click', () => review(true));
        reject.addEventListener('click', () => review(false));
        card.append(details, approve, reject);
        return card;
    }));
    if (data.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = 'There are no pending account requests.';
        $('requests').append(empty);
    }
}

$('refresh').addEventListener('click', loadRequests);

if (!configured) {
    showStatus('Configure Supabase in supabase-config.js first.');
} else {
    const { user, profile, error } = await getCurrentProfile();
    if (error) {
        showStatus('Could not load your account: ' + error.message);
    } else if (!user) {
        showSignInPrompt($('status'), 'Sign in to access your inbox.');
    } else if (!profile || profile.status !== 'approved' || !profile.is_owner) {
        showStatus('This inbox is only available to the approved organizer.');
    } else {
        $('inbox').classList.remove('hidden');
        showStatus('Organizer inbox');
        await loadRequests();
    }
}
