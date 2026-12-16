import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);
let profile = null;

function showStatus(message) {
    $('status').textContent = message;
}

function displayDate(date) {
    return new Date(date + 'T00:00:00').toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
}

async function loadExchangeDetails(year) {
    const { data, error } = await supabase
        .from('exchange_details')
        .select('event_date,min_price,max_price')
        .eq('christmas_year', year)
        .maybeSingle();
    if (error) {
        showStatus('Could not load exchange details: ' + error.message);
        return;
    }

    $('exchangeInfo').textContent = data
        ? 'Christmas ' + year + ' · ' + displayDate(data.event_date) +
            ' · Budget: $' + Number(data.min_price).toFixed(2) +
            '–$' + Number(data.max_price).toFixed(2)
        : 'No date or price range has been set for Christmas ' + year + ' yet.';

    if (profile.is_owner) {
        $('exchangeDate').value = data?.event_date || '';
        $('minPrice').value = data?.min_price ?? '';
        $('maxPrice').value = data?.max_price ?? '';
    }
}

$('exchangeYear').addEventListener('change', () => {
    const year = Number($('exchangeYear').value);
    if (Number.isInteger(year) && year >= 2026 && year <= 2100) {
        loadExchangeDetails(year);
    }
});

$('saveExchange').addEventListener('click', async () => {
    const year = Number($('exchangeYear').value);
    const date = $('exchangeDate').value;
    const minPriceText = $('minPrice').value;
    const maxPriceText = $('maxPrice').value;
    const minPrice = Number($('minPrice').value);
    const maxPrice = Number($('maxPrice').value);
    if (!Number.isInteger(year) || year < 2026 || year > 2100 ||
        !date || minPriceText === '' || maxPriceText === '' ||
        !$('exchangeDate').checkValidity() ||
        !$('minPrice').checkValidity() || !$('maxPrice').checkValidity() ||
        !Number.isFinite(minPrice) || !Number.isFinite(maxPrice) ||
        minPrice < 0 || maxPrice < minPrice) {
        showStatus('Enter a valid year, date, and price range (maximum must be at least the minimum).');
        return;
    }

    const button = $('saveExchange');
    button.disabled = true;
    const { error } = await supabase.rpc('save_exchange_details', {
        p_year: year,
        p_date: date,
        p_min_price: minPrice,
        p_max_price: maxPrice
    });
    button.disabled = false;
    if (error) {
        showStatus('Could not save exchange details: ' + error.message);
        return;
    }
    showStatus('Exchange details saved.');
    await loadExchangeDetails(year);
});

if (!configured) {
    showStatus('Configure Supabase in supabase-config.js to view exchange details.');
} else {
    const result = await getCurrentProfile();
    if (result.error) {
        showStatus('Could not load your account: ' + result.error.message);
    } else if (!result.user) {
        showSignInPrompt($('status'), 'Sign in to view your exchange details.');
    } else if (!result.profile || result.profile.status !== 'approved') {
        showStatus('Your account must be approved to view exchange details.');
    } else {
        profile = result.profile;
        $('exchangeSection').classList.remove('hidden');
        $('exchangeYear').value = String(profile.requested_year);
        if (profile.is_owner) {
            $('ownerEditor').classList.remove('hidden');
        }
        showStatus('Welcome, ' + profile.display_name + ' ♡');
        await loadExchangeDetails(profile.requested_year);
    }
}
