import { configured, getCurrentProfile, showSignInPrompt, supabase } from './supabase-page.js';

const $ = id => document.getElementById(id);

function showStatus(message) {
    $('status').textContent = message;
}

function addField(form, labelText, name, value, type, attributes = {}) {
    const label = document.createElement('label');
    label.textContent = labelText;
    const input = document.createElement(type === 'select' ? 'select' : 'input');
    input.name = name;
    input.id = name + '-' + form.dataset.accountId;

    if (type === 'select') {
        for (const [optionValue, optionLabel] of [
            ['pending', 'Pending'],
            ['approved', 'Approved'],
            ['rejected', 'Rejected']
        ]) {
            const option = document.createElement('option');
            option.value = optionValue;
            option.textContent = optionLabel;
            input.append(option);
        }
    } else {
        input.type = type;
    }

    const initialValue = value ?? '';
    input.value = initialValue;
    if (type === 'select') {
        for (const option of input.options) {
            option.defaultSelected = option.value === initialValue;
        }
    } else {
        input.defaultValue = initialValue;
    }
    for (const [attribute, attributeValue] of Object.entries(attributes)) {
        input.setAttribute(attribute, attributeValue);
    }
    label.htmlFor = input.id;
    form.append(label, input);
    return input;
}

async function loadAccounts() {
    const { data, error } = await supabase
        .from('profiles')
        .select('id,display_name,email,status,requested_year,is_owner,created_at')
        .order('created_at');
    if (error) {
        showStatus('Could not load accounts: ' + error.message);
        return;
    }

    $('accountCount').textContent = '(' + data.length + ')';
    $('accounts').replaceChildren(...data.map(account => {
        const card = document.createElement('article');
        card.className = 'card';

        const heading = document.createElement('h3');
        heading.textContent = account.display_name + (account.is_owner ? ' (organizer)' : '');
        const details = document.createElement('p');
        details.textContent = account.email + ' · ' + account.status +
            ' · Christmas ' + account.requested_year;
        const created = document.createElement('small');
        created.textContent = 'Created ' + new Date(account.created_at).toLocaleDateString();
        card.append(heading, details, created);

        if (account.is_owner) {
            const protectedNote = document.createElement('p');
            protectedNote.className = 'subtle';
            protectedNote.textContent = 'Organizer accounts cannot be edited or deleted here.';
            card.append(protectedNote);
        } else {
            const edit = document.createElement('button');
            edit.type = 'button';
            edit.textContent = 'Edit';
            edit.setAttribute('aria-expanded', 'false');

            const form = document.createElement('form');
            form.className = 'account-edit-form hidden';
            form.dataset.accountId = account.id;

            const displayName = addField(form, 'Display name', 'display_name', account.display_name, 'text', {
                required: '',
                maxlength: '60'
            });
            const email = addField(form, 'Email', 'email', account.email, 'email', {
                required: '',
                maxlength: '254'
            });
            const year = addField(form, 'Christmas year', 'requested_year', account.requested_year, 'number', {
                required: '',
                min: '2026',
                max: '2100',
                step: '1'
            });
            const status = addField(form, 'Approval status', 'status', account.status, 'select');

            const save = document.createElement('button');
            save.type = 'submit';
            save.textContent = 'Save changes';
            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.textContent = 'Cancel';
            form.append(save, cancel);

            edit.addEventListener('click', () => {
                const isOpen = form.classList.toggle('hidden') === false;
                if (!isOpen) form.reset();
                edit.textContent = isOpen ? 'Cancel edit' : 'Edit';
                edit.setAttribute('aria-expanded', String(isOpen));
                if (isOpen) displayName.focus();
            });
            cancel.addEventListener('click', () => {
                form.reset();
                form.classList.add('hidden');
                edit.textContent = 'Edit';
                edit.setAttribute('aria-expanded', 'false');
            });
            form.addEventListener('submit', async event => {
                event.preventDefault();
                save.disabled = true;
                edit.disabled = true;
                showStatus('Saving changes to ' + account.display_name + '…');

                const updatedName = displayName.value.trim();
                const updatedEmail = email.value.trim();
                const updatedYear = Number(year.value);
                const updatedStatus = status.value;
                const { error: updateError } = await supabase.functions.invoke('update-account', {
                    body: {
                        userId: account.id,
                        displayName: updatedName,
                        email: updatedEmail,
                        requestedYear: updatedYear,
                        status: updatedStatus
                    }
                });
                if (updateError) {
                    save.disabled = false;
                    edit.disabled = false;
                    const message = updateError.context?.status === 404
                        ? 'Account saving is not deployed yet. Run `supabase functions deploy update-account` from a Supabase CLI session linked to this project.'
                        : updateError.message;
                    showStatus('Could not update this account: ' + message);
                    return;
                }

                account.display_name = updatedName;
                account.email = updatedEmail;
                account.requested_year = updatedYear;
                account.status = updatedStatus;
                heading.textContent = updatedName;
                details.textContent = updatedEmail + ' · ' + updatedStatus +
                    ' · Christmas ' + updatedYear;
                displayName.defaultValue = updatedName;
                email.defaultValue = updatedEmail;
                year.defaultValue = String(updatedYear);
                for (const option of status.options) {
                    option.defaultSelected = option.value === updatedStatus;
                }
                form.reset();
                form.classList.add('hidden');
                edit.textContent = 'Edit';
                edit.setAttribute('aria-expanded', 'false');
                save.disabled = false;
                edit.disabled = false;
                showStatus('Saved changes for ' + updatedName + '.');
            });

            card.append(edit, form);

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'danger';
            remove.textContent = 'Delete account';
            remove.addEventListener('click', async () => {
                if (!window.confirm(
                    'Permanently delete ' + account.display_name +
                    '\'s account, wish list, draw data, chat memberships, and messages?'
                )) return;

                remove.disabled = true;
                const { error: deleteError } = await supabase.functions.invoke('delete-account', {
                    body: { userId: account.id }
                });
                if (deleteError) {
                    remove.disabled = false;
                    showStatus('Could not delete this account: ' + deleteError.message);
                    return;
                }
                showStatus('Deleted ' + account.display_name + '\'s account.');
                await loadAccounts();
            });
            card.append(remove);
        }
        return card;
    }));

    if (data.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'subtle';
        empty.textContent = 'There are no accounts yet.';
        $('accounts').append(empty);
    }
    showStatus('Organizer account list.');
}

$('refreshAccounts').addEventListener('click', loadAccounts);

if (!configured) {
    showStatus('Configure Supabase in supabase-config.js first.');
} else {
    const { user, profile, error } = await getCurrentProfile();
    if (error) {
        showStatus('Could not load your account: ' + error.message);
    } else if (!user) {
        showSignInPrompt($('status'), 'Sign in to manage accounts.');
    } else if (!profile || profile.status !== 'approved' || !profile.is_owner) {
        showStatus('Account management is only available to the approved organizer.');
    } else {
        $('accountSection').classList.remove('hidden');
        await loadAccounts();
    }
}
