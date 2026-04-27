import { db } from '../db.js';
import { DEFAULT_SETTINGS } from '../state.js';
import { el, mount } from '../dom.js';
import { beep } from '../audio.js';

export async function renderSettings({ mount: root }) {
  const profile = await db.firstProfile();
  const stored = (await db.getSettings()) ?? {};
  const settings = { ...DEFAULT_SETTINGS, ...stored };

  const view = el('div', { class: 'screen' }, [
    el('header', { class: 'header' }, [
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, [
        el('a', { class: 'btn icon', href: '#/' }, '←'),
        el('h1', {}, 'Settings')
      ])
    ]),
    el('div', { class: 'body page' }, [
      profileSection(profile),
      defaultsSection(settings),
      dataSection()
    ])
  ]);

  mount(root, view);
}

function profileSection(profile) {
  const nameInput = el('input', {
    class: 'input',
    value: profile?.name ?? '',
    maxLength: 40
  });
  const saveBtn = el(
    'button',
    {
      class: 'btn primary',
      onClick: async () => {
        const name = nameInput.value.trim();
        if (!name || !profile) return;
        await db.update('profiles', profile.id, { name });
        saveBtn.textContent = 'Saved';
        setTimeout(() => (saveBtn.textContent = 'Save'), 1200);
      }
    },
    'Save'
  );
  return el('section', {}, [
    el('h2', {}, 'Profile'),
    el('div', { class: 'row' }, [nameInput, saveBtn])
  ]);
}

function defaultsSection(settings) {
  const update = async (patch) => {
    const merged = { ...settings, ...patch };
    Object.assign(settings, patch);
    await db.putSettings(merged);
  };

  const minInput = el('input', {
    class: 'input',
    type: 'number',
    min: 500,
    max: 60000,
    step: 100,
    value: settings.defaultMinLapTimeMs
  });
  minInput.addEventListener('change', () => update({ defaultMinLapTimeMs: Number(minInput.value) }));

  const maxInput = el('input', {
    class: 'input',
    type: 'number',
    min: 1,
    max: 500,
    value: settings.defaultMaxLaps
  });
  maxInput.addEventListener('change', () => update({ defaultMaxLaps: Number(maxInput.value) }));

  const volumeInput = el('input', {
    type: 'range',
    min: 0,
    max: 1,
    step: 0.05,
    value: settings.beepVolume
  });
  volumeInput.addEventListener('input', () => update({ beepVolume: Number(volumeInput.value) }));

  return el('section', {}, [
    el('h2', {}, 'Defaults'),
    el('label', { class: 'field' }, [el('span', { class: 'label' }, 'Min lap time (ms)'), minInput]),
    el('label', { class: 'field', style: { marginTop: '12px' } }, [
      el('span', { class: 'label' }, 'Max laps per session'),
      maxInput
    ]),
    el('label', { class: 'field', style: { marginTop: '12px' } }, [
      el('span', { class: 'label' }, 'Beep volume'),
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, [
        volumeInput,
        el(
          'button',
          {
            class: 'btn surface',
            onClick: () => beep({ volume: Number(volumeInput.value) })
          },
          'Test'
        )
      ])
    ])
  ]);
}

function dataSection() {
  return el('section', {}, [
    el('h2', {}, 'Data'),
    el(
      'button',
      {
        class: 'btn danger',
        onClick: async () => {
          if (!confirm('Delete all sessions and laps? Your profile is kept.')) return;
          await db.clear('laps');
          await db.clear('sessions');
          alert('All sessions deleted.');
        }
      },
      'Clear all sessions'
    ),
    el(
      'p',
      { style: { fontSize: '12px', color: 'var(--dim)', marginTop: '32px', textAlign: 'center' } },
      'RC Lap Timer · v1 vanilla · stores everything locally.'
    )
  ]);
}
