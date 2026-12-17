import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);
let user = null;
let profile = null;
let items = [];
let pendingItemImage = '';
let saveTimer = null;
let wishlistChangeVersion = 0;
let savingWishlist = false;
let saveAgain = false;

function showStatus(message) {
    $('status').textContent = message;
}

function showWishlistError(prefix, error) {
    const message = error?.message || 'Unknown error';
    const needsMigration = [
        'favorite_candy', 'favorite_color', 'items', 'item_urls', 'notes'
    ].some(column => message.includes(column)) &&
        (message.includes('does not exist') || message.includes('schema cache'));
    showStatus(needsMigration
        ? 'Your wish list could not be saved. Run supabase-wishlist-fields-migration.sql in Supabase to add the missing wish-list fields.'
        : prefix + message);
}

function getWishlistItems(wishlist) {
    if (Array.isArray(wishlist?.items) && wishlist.items.length) {
        return wishlist.items.filter(item => item && typeof item.url === 'string').map(item => ({
            url: item.url,
            name: typeof item.name === 'string' ? item.name : '',
            price: typeof item.price === 'string' || typeof item.price === 'number'
                ? String(item.price)
                : '',
            image: typeof item.image === 'string' ? item.image : ''
        }));
    }
    return (wishlist?.item_urls || '').split(/\r?\n/).map(url => url.trim()).filter(Boolean)
        .map(url => ({ url, name: '', price: '', image: '' }));
}

function isWebUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
        return false;
    }
}

function renderWishlist(member, wishlist) {
    const card = document.createElement('article');
    card.className = 'card';
    const heading = document.createElement('h3');
    heading.textContent = member.display_name + (member.id === user.id ? ' (you)' : '');
    card.append(heading);

    const details = [
        ['Favorite color', wishlist?.favorite_color],
        ['Favorite candy', wishlist?.favorite_candy]
    ];
    details.forEach(([label, value]) => {
        if (!value) return;
        const detail = document.createElement('p');
        const strong = document.createElement('strong');
        strong.textContent = label + ': ';
        detail.append(strong, document.createTextNode(value));
        card.append(detail);
    });

    const giftItems = getWishlistItems(wishlist);
    if (giftItems.length) {
        const heading = document.createElement('h4');
        heading.textContent = 'Gift ideas';
        card.append(heading);
        const items = document.createElement('div');
        items.className = 'wishlist-items';
        giftItems.forEach(gift => {
            items.append(renderGiftCard(gift));
        });
        card.append(items);
    }

    const legacyIdeas = !wishlist?.favorite_color && !wishlist?.favorite_candy && !wishlist?.item_urls &&
        !giftItems.length
        ? (wishlist?.wishes || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
        : [];
    if (legacyIdeas.length) {
        const heading = document.createElement('h4');
        heading.textContent = 'Previously shared ideas';
        card.append(heading);
        const list = document.createElement('ul');
        legacyIdeas.forEach(idea => {
            const item = document.createElement('li');
            item.textContent = idea;
            list.append(item);
        });
        card.append(list);
    }

    if (!details.some(([, value]) => value) && !giftItems.length && !legacyIdeas.length &&
        !wishlist?.notes) {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = member.id === user.id
            ? "You haven't added wishes yet."
            : "This person hasn't added wishes yet.";
        card.append(empty);
    }
    if (wishlist?.notes) {
        const notesHeading = document.createElement('h4');
        notesHeading.textContent = 'Notes';
        const notes = document.createElement('p');
        notes.textContent = wishlist.notes;
        card.append(notesHeading, notes);
    }
    if (wishlist?.updated_at) {
        const updated = document.createElement('small');
        updated.textContent = 'Updated ' + new Date(wishlist.updated_at).toLocaleDateString();
        card.append(updated);
    }
    return card;
}

function renderGiftCard(gift) {
    const card = document.createElement('a');
    card.className = 'wishlist-product';
    const validUrl = isWebUrl(gift.url);
    if (validUrl) {
        card.href = gift.url;
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
    } else {
        card.setAttribute('aria-disabled', 'true');
    }
    card.setAttribute('aria-label', [gift.name || gift.url, gift.price].filter(Boolean).join(', '));

    if (isWebUrl(gift.image)) {
        const image = document.createElement('img');
        image.src = gift.image;
        image.alt = gift.name || 'Gift idea';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => {
            const placeholder = document.createElement('span');
            placeholder.className = 'wishlist-product-placeholder';
            placeholder.textContent = 'Photo unavailable';
            image.replaceWith(placeholder);
        });
        card.append(image);
    } else {
        const placeholder = document.createElement('span');
        placeholder.className = 'wishlist-product-placeholder';
        placeholder.textContent = 'No photo available';
        card.append(placeholder);
    }

    const details = document.createElement('span');
    details.className = 'wishlist-product-details';
    const name = document.createElement('strong');
    name.textContent = gift.name || gift.url;
    details.append(name);
    if (gift.price) {
        const price = document.createElement('span');
        price.className = 'wishlist-product-price';
        price.textContent = gift.price;
        details.append(price);
    }
    card.append(details);
    return card;
}

function renderMyItems() {
    $('myWishlistItems').replaceChildren(...items.map((gift, index) => {
        const item = document.createElement('div');
        item.className = 'wishlist-edit-item';
        item.append(renderGiftCard(gift));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'item-remove';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove item ' + (index + 1));
        remove.addEventListener('click', () => {
            items.splice(index, 1);
            renderMyItems();
            wishlistChangeVersion++;
            void saveWishlist();
        });
        const actions = document.createElement('div');
        actions.className = 'wishlist-item-actions';
        actions.append(remove);
        item.append(actions);
        return item;
    }));
    if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = 'No gift ideas added yet.';
        $('myWishlistItems').append(empty);
    }
}

async function lookupItemDetails() {
    const value = $('itemUrl').value.trim();
    if (!isWebUrl(value)) {
        showStatus('Enter a valid http:// or https:// item link first.');
        return;
    }

    pendingItemImage = '';
    const button = $('lookupItem');
    button.disabled = true;
    try {
        const response = await fetch(value, {
            mode: 'cors',
            credentials: 'omit',
            referrerPolicy: 'no-referrer'
        });
        if (!response.ok) throw new Error('The website returned ' + response.status + '.');
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        const readMeta = selectors => selectors
            .map(selector => page.querySelector(selector)?.getAttribute('content')?.trim())
            .find(Boolean) || '';
        const name = readMeta(['meta[property="og:title"]', 'meta[name="twitter:title"]']) ||
            page.querySelector('title')?.textContent?.trim() || '';
        const priceValue = readMeta([
            'meta[property="product:price:amount"]',
            'meta[property="og:price:amount"]',
            'meta[itemprop="price"]'
        ]);
        const currency = readMeta([
            'meta[property="product:price:currency"]',
            'meta[property="og:price:currency"]'
        ]);
        const imageValue = readMeta([
            'meta[property="og:image"]',
            'meta[name="twitter:image"]',
            'meta[property="product:image"]'
        ]);
        if (name && !$('itemName').value.trim()) $('itemName').value = name;
        if (priceValue && !$('itemPrice').value.trim()) {
            $('itemPrice').value = [currency, priceValue].filter(Boolean).join(' ');
        }
        if (imageValue) {
            const imageUrl = new URL(imageValue, value);
            if (isWebUrl(imageUrl.href)) pendingItemImage = imageUrl.href;
        }
        showStatus(name || priceValue || imageValue
            ? 'Item details filled where the website provides them. Review and add the item.'
            : 'No item details were found. Enter the name, price, and photo URL manually if available.');
    } catch (error) {
        showStatus('Could not read details from this website: ' + error.message +
            ' You can still enter the item name, price, and optional photo URL yourself.');
    } finally {
        button.disabled = false;
    }
}

async function loadWishlists() {
    const [profilesResult, wishlistsResult, assignmentResult] = await Promise.all([
        supabase.from('profiles')
            .select('id,display_name')
            .eq('status', 'approved')
            .order('display_name'),
        supabase.from('wishlists')
            .select('user_id,wishes,favorite_color,favorite_candy,item_urls,items,notes,updated_at'),
        supabase.from('secret_assignments')
            .select('recipient_id')
            .eq('christmas_year', profile.requested_year)
            .eq('giver_id', user.id)
            .maybeSingle()
    ]);
    if (profilesResult.error) {
        showStatus('Could not load group members: ' + profilesResult.error.message);
        return;
    }

    const members = profilesResult.data;
    const statusMessages = [];
    let wishlists = wishlistsResult.data || [];
    let wishlistsUnavailable = false;
    if (wishlistsResult.error) {
        const message = wishlistsResult.error.message || '';
        const needsMigration = [
            'favorite_candy', 'favorite_color', 'items', 'item_urls', 'notes'
        ].some(column => message.includes(column)) &&
            (message.includes('does not exist') || message.includes('schema cache'));
        if (needsMigration) {
            let legacyResult = await supabase.from('wishlists')
                .select('user_id,wishes,item_urls,updated_at');
            if (legacyResult.error && legacyResult.error.message.includes('item_urls') &&
                (legacyResult.error.message.includes('does not exist') ||
                    legacyResult.error.message.includes('schema cache'))) {
                legacyResult = await supabase.from('wishlists')
                    .select('user_id,wishes,updated_at');
            }
            if (legacyResult.error) {
                wishlistsUnavailable = true;
                statusMessages.push('Could not load wish lists: ' + legacyResult.error.message);
            } else {
                wishlists = legacyResult.data || [];
                statusMessages.push('Run supabase-wishlist-fields-migration.sql to add the missing wish-list fields.');
            }
        } else {
            wishlistsUnavailable = true;
            statusMessages.push('Could not load wish lists: ' + wishlistsResult.error.message);
        }
    }

    if (assignmentResult.error) {
        const message = assignmentResult.error.message || '';
        const missingDrawTable = message.includes('secret_assignments') &&
            (message.includes('does not exist') || message.includes('schema cache'));
        statusMessages.push(missingDrawTable
            ? 'Run supabase-features-migration.sql to enable draws and show your drawn person.'
            : 'Could not load your draw: ' + message);
    }

    const wishlistsByUser = new Map(wishlists.map(list => [list.user_id, list]));
    const drawnMember = members.find(member => member.id === assignmentResult.data?.recipient_id);
    $('assignedSection').classList.remove('hidden');
    if (assignmentResult.error) {
        $('assignedWishlist').textContent = 'Your drawn person could not be loaded.';
    } else if (drawnMember) {
        $('assignedWishlist').replaceChildren(
            renderWishlist(
                drawnMember,
                wishlistsUnavailable ? null : wishlistsByUser.get(drawnMember.id)
            )
        );
    } else {
        $('assignedWishlist').textContent =
            'Your draw is not available yet. Once the organizer finalizes the draw, your recipient’s wish list will appear here.';
    }

    const otherMembers = members.filter(member =>
        member.id !== user.id && member.id !== drawnMember?.id
    );
    const buttons = otherMembers.map(member => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'person-button';
        button.textContent = member.display_name;
        button.setAttribute('aria-label', 'View ' + member.display_name + "'s wish list");
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => {
            const isOpen = button.getAttribute('aria-pressed') === 'true';
            if (isOpen) {
                $('selectedWishlist').replaceChildren();
                $('selectedWishlistSection').classList.add('hidden');
            }
            if (wishlistsUnavailable) {
                if (!isOpen) {
                    const message = document.createElement('p');
                    message.className = 'subtle';
                    message.textContent = 'This wish list could not be loaded. Please try again later.';
                    $('selectedWishlist').replaceChildren(message);
                    $('selectedWishlistSection').classList.remove('hidden');
                }
            } else if (!isOpen) {
                $('selectedWishlist').replaceChildren(
                    renderWishlist(member, wishlistsByUser.get(member.id))
                );
                $('selectedWishlistSection').classList.remove('hidden');
            }
            $('peopleButtons').querySelectorAll('button').forEach(personButton => {
                personButton.setAttribute(
                    'aria-pressed',
                    String(!isOpen && personButton === button)
                );
            });
        });
        return button;
    });
    if (buttons.length) {
        $('peopleButtons').replaceChildren(...buttons);
    } else {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = 'There are no other wish lists to browse.';
        $('peopleButtons').replaceChildren(empty);
    }
    $('otherListsSection').classList.remove('hidden');
    statusMessages.push('Choose a group member to open their wish list.');
    showStatus(statusMessages.join(' '));
}

$('lookupItem').addEventListener('click', lookupItemDetails);
$('itemUrl').addEventListener('input', () => {
    pendingItemImage = '';
});

$('addItem').addEventListener('click', () => {
    const value = $('itemUrl').value.trim();
    if (!isWebUrl(value)) {
        showStatus('Item links must start with http:// or https://.');
        return;
    }
    const itemName = $('itemName').value.trim();
    if (!itemName) {
        showStatus('Add a name for this item.');
        return;
    }
    if (items.some(item => item.url.toLowerCase() === value.toLowerCase())) {
        showStatus('That item is already on your list.');
        return;
    }
    const gift = {
        url: new URL(value).href,
        name: itemName,
        price: $('itemPrice').value.trim(),
        image: pendingItemImage
    };
    if (items.concat(gift).map(item => item.url).join('\n').length > 5000) {
        showStatus('Your item links have reached the 5,000-character limit.');
        return;
    }
    items.push(gift);
    $('itemUrl').value = '';
    $('itemName').value = '';
    $('itemPrice').value = '';
    pendingItemImage = '';
    renderMyItems();
    wishlistChangeVersion++;
    void saveWishlist();
});

function scheduleWishlistSave() {
    wishlistChangeVersion++;
    if (saveTimer !== null) clearTimeout(saveTimer);
    showStatus('Changes will save automatically.');
    saveTimer = setTimeout(() => {
        saveTimer = null;
        void saveWishlist();
    }, 750);
}

async function saveWishlist() {
    if (saveTimer !== null) {
        clearTimeout(saveTimer);
        saveTimer = null;
    }
    if (savingWishlist) {
        saveAgain = true;
        return;
    }
    if (!user) return;

    const button = $('saveWishes');
    const versionBeingSaved = wishlistChangeVersion;
    savingWishlist = true;
    button.disabled = true;
    showStatus('Saving your wish list...');
    try {
        const { error } = await supabase.from('wishlists').upsert({
            user_id: user.id,
            favorite_color: $('favoriteColor').value.trim(),
            favorite_candy: $('favoriteCandy').value.trim(),
            item_urls: items.map(item => item.url).join('\n'),
            items,
            notes: $('wishlistNotes').value.trim(),
            updated_at: new Date().toISOString()
        });
        if (error) {
            showWishlistError('Could not save your wish list: ', error);
            return;
        }
        if (versionBeingSaved === wishlistChangeVersion) {
            showStatus('Saved. Everyone in the approved group can now see your list.');
        }
    } catch (requestError) {
        showStatus('Could not save your wish list: ' +
            (requestError?.message || 'The request could not reach Supabase. Check your connection and try again.'));
    } finally {
        savingWishlist = false;
        button.disabled = false;
        if (saveAgain || (versionBeingSaved !== wishlistChangeVersion && saveTimer === null)) {
            saveAgain = false;
            void saveWishlist();
        }
    }
}

$('saveWishes').addEventListener('click', saveWishlist);
['favoriteColor', 'favoriteCandy', 'wishlistNotes'].forEach(id => {
    $(id).addEventListener('input', scheduleWishlistSave);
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
        const { data, error } = await supabase
            .from('wishlists')
            .select('favorite_color,favorite_candy,item_urls,items,notes')
            .eq('user_id', user.id)
            .maybeSingle();
        if (error) {
            showWishlistError('Could not load your wish list: ', error);
        } else {
            $('favoriteColor').value = data?.favorite_color || '';
            $('favoriteCandy').value = data?.favorite_candy || '';
            items = getWishlistItems(data);
            $('wishlistNotes').value = data?.notes || '';
        }
        renderMyItems();
        await loadWishlists();
    }
}
