import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);
let user = null;
let profile = null;

function showStatus(message) {
    $('status').textContent = message;
}

function renderWishlist(member, wishlist) {
    const card = document.createElement('article');
    card.className = 'card';
    const heading = document.createElement('h3');
    heading.textContent = member.display_name + (member.id === user.id ? ' (you)' : '');
    card.append(heading);

    const ideas = (wishlist?.wishes || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (ideas.length) {
        const list = document.createElement('ul');
        ideas.forEach(idea => {
            const item = document.createElement('li');
            item.textContent = idea;
            list.append(item);
        });
        card.append(list);
    } else {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = 'No ideas shared yet.';
        card.append(empty);
    }
    if (wishlist?.updated_at) {
        const updated = document.createElement('small');
        updated.textContent = 'Updated ' + new Date(wishlist.updated_at).toLocaleDateString();
        card.append(updated);
    }
    return card;
}

async function loadWishlists() {
    const [profilesResult, wishlistsResult] = await Promise.all([
        supabase.from('profiles')
            .select('id,display_name')
            .eq('status', 'approved')
            .order('display_name'),
        supabase.from('wishlists')
            .select('user_id,wishes,updated_at')
    ]);
    if (profilesResult.error) {
        showStatus('Could not load group members: ' + profilesResult.error.message);
        return;
    }
    if (wishlistsResult.error) {
        showStatus('Could not load wish lists: ' + wishlistsResult.error.message);
        return;
    }

    const wishlistsByUser = new Map(wishlistsResult.data.map(list => [list.user_id, list]));
    $('directory').replaceChildren(...profilesResult.data.map(member =>
        renderWishlist(member, wishlistsByUser.get(member.id))
    ));
    showStatus('Wish lists are shared with everyone in the approved group.');
}

$('saveWishes').addEventListener('click', async () => {
    const button = $('saveWishes');
    button.disabled = true;
    const { error } = await supabase.from('wishlists').upsert({
        user_id: user.id,
        wishes: $('myWishes').value.trim(),
        updated_at: new Date().toISOString()
    });
    button.disabled = false;
    if (error) {
        showStatus('Could not save your wish list: ' + error.message);
        return;
    }
    showStatus('Saved. Everyone in the approved group can now see your list.');
    await loadWishlists();
});

if (!configured) {
    showStatus('Configure Supabase in supabase-config.js first.');
} else {
    const result = await getCurrentProfile();
    user = result.user;
    profile = result.profile;
    if (result.error) {
        showStatus('Could not load your account: ' + result.error.message);
    } else if (!user) {
        showSignInPrompt($('status'), 'Sign in to view the group wish lists.');
    } else if (!profile || profile.status !== 'approved') {
        showStatus('Your account must be approved before viewing wish lists.');
    } else {
        $('myListSection').classList.remove('hidden');
        $('directorySection').classList.remove('hidden');
        const { data, error } = await supabase
            .from('wishlists')
            .select('wishes')
            .eq('user_id', user.id)
            .maybeSingle();
        if (error) {
            showStatus('Could not load your wish list: ' + error.message);
        } else {
            $('myWishes').value = data?.wishes || '';
            await loadWishlists();
        }
    }
}
