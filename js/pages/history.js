import { db } from '../db.js';
import { el, mount } from '../dom.js';
import { formatLapTime } from '../timing.js';

export async function renderHistory({ mount: root }) {
  const profile = await db.firstProfile();
  if (!profile) {
    mount(root, screen('History', el('p', { class: 'empty' }, 'Create a profile first.')));
    return;
  }
  const sessions = await db.sessionsByProfile(profile.id);

  if (sessions.length === 0) {
    mount(
      root,
      screen(
        'History',
        el('div', { class: 'empty' }, [
          el('p', {}, 'No sessions yet.'),
          el('a', { class: 'btn primary', href: '#/new' }, 'Start a session')
        ])
      )
    );
    return;
  }

  const items = await Promise.all(
    sessions.map(async (s) => {
      const laps = await db.lapsBySession(s.id);
      const best = laps.length ? Math.min(...laps.map((l) => l.durationMs)) : null;
      return el(
        'li',
        {},
        el(
          'a',
          {
            class: 'list-item',
            href: `#/history/${s.id}`,
            style: { textDecoration: 'none', color: 'inherit', display: 'flex' }
          },
          [
            el('div', { style: { minWidth: 0 } }, [
              el('div', { style: { fontWeight: 600 } }, s.name),
              el(
                'div',
                { class: 'meta' },
                `${new Date(s.startedAt).toLocaleString()}${s.trackName ? ' · ' + s.trackName : ''} · ${s.detectionMethod}`
              )
            ]),
            el('div', { class: 'right' }, [
              el('div', { class: 'time' }, best ? formatLapTime(best) : '–'),
              el('div', { class: 'count' }, `${laps.length} lap${laps.length === 1 ? '' : 's'}`)
            ])
          ]
        )
      );
    })
  );

  mount(root, screen('History', el('ul', { class: 'list' }, items)));
}

function screen(title, body) {
  return el('div', { class: 'screen' }, [
    el('header', { class: 'header' }, [
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, [
        el('a', { class: 'btn icon', href: '#/' }, '←'),
        el('h1', {}, title)
      ])
    ]),
    el('div', { class: 'body' }, body)
  ]);
}
