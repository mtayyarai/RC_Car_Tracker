import { db } from '../db.js';
import { el, mount } from '../dom.js';

export async function renderSplash({ mount: root }) {
  const profile = await db.firstProfile();
  if (!profile) {
    mount(root, firstRunView());
  } else {
    mount(root, splashView(profile));
  }
}

function firstRunView() {
  let busy = false;
  let error = null;

  const input = el('input', {
    class: 'input',
    placeholder: 'Your name',
    autofocus: true,
    maxLength: 40
  });
  const errorBox = el('p', { class: 'text-danger', style: { fontSize: '14px', minHeight: '20px' } }, '');
  const submit = el(
    'button',
    {
      class: 'btn primary full',
      onClick: async () => {
        if (busy) return;
        const name = input.value.trim();
        if (!name) return;
        busy = true;
        error = null;
        errorBox.textContent = '';
        submit.textContent = 'Saving…';
        submit.disabled = true;
        try {
          await db.createProfile(name);
          location.hash = '/';
          location.reload(); // simplest way to re-bootstrap state
        } catch (err) {
          error = err.message ?? 'Failed';
          errorBox.textContent = error;
          busy = false;
          submit.textContent = 'Continue';
          submit.disabled = false;
        }
      }
    },
    'Continue'
  );

  input.addEventListener('input', () => {
    submit.disabled = !input.value.trim();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit.click();
  });
  submit.disabled = true;

  return el('div', { class: 'splash' }, [
    el('div', {}, [
      el('h1', {}, 'Welcome'),
      el('p', { style: { marginTop: '8px' } }, 'Set a display name to get started.')
    ]),
    el('div', { class: 'actions' }, [input, errorBox, submit]),
    el(
      'p',
      { style: { fontSize: '12px', color: 'var(--dim)' } },
      'Stored on this device only. No account, no upload.'
    )
  ]);
}

function splashView(profile) {
  return el('div', { class: 'splash' }, [
    el('div', {}, [
      el('h1', {}, 'RC Lap Timer'),
      el('p', { style: { marginTop: '8px' } }, `Hi ${profile.name}. Ready to race?`)
    ]),
    el('div', { class: 'actions' }, [
      el('a', { class: 'btn primary', href: '#/new' }, 'New Session'),
      el('a', { class: 'btn surface', href: '#/history' }, 'History'),
      el('a', { class: 'btn surface', href: '#/settings' }, 'Settings')
    ])
  ]);
}
