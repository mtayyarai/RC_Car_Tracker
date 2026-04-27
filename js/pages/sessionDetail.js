import { db } from '../db.js';
import { el, mount } from '../dom.js';
import { averageLap, bestLap, formatLapTime } from '../timing.js';
import { lapsToCsv, shareOrDownloadCsv } from '../csv.js';

export async function renderSessionDetail({ mount: root, params }) {
  const sessionId = Number(params.id);
  const session = await db.get('sessions', sessionId);
  const laps = await db.lapsBySession(sessionId);

  if (!session) {
    mount(root, screen('Not found', el('p', { class: 'empty' }, 'This session no longer exists.')));
    return;
  }

  const best = bestLap(laps);
  const bestId = best ? laps.find((l) => l.durationMs === best.durationMs)?.id : null;
  const avg = averageLap(laps);
  const total = laps.reduce((s, l) => s + l.durationMs, 0);

  const exportBtn = el(
    'button',
    {
      class: 'btn primary',
      disabled: laps.length === 0,
      onClick: async () => {
        const csv = lapsToCsv(session, laps);
        const filename = `rc-laps-${session.name.replace(/[^a-z0-9]+/gi, '-')}-${session.startedAt}.csv`;
        await shareOrDownloadCsv(filename, csv, session.name);
      }
    },
    'Export CSV'
  );
  const deleteBtn = el(
    'button',
    {
      class: 'btn danger',
      onClick: async () => {
        if (!confirm('Delete this session and all its laps?')) return;
        await db.deleteSession(sessionId);
        location.hash = '/history';
      }
    },
    'Delete'
  );

  const lapList =
    laps.length === 0
      ? el('p', { class: 'text-center text-muted', style: { fontSize: '14px' } }, 'No laps recorded.')
      : el(
          'ul',
          {
            class: 'list',
            style: {
              border: '1px solid var(--border)',
              borderRadius: '16px',
              background: 'var(--surface)',
              overflow: 'hidden'
            }
          },
          laps.map((l) =>
            el('li', {}, [
              el(
                'div',
                {
                  class: 'list-item',
                  style: { cursor: 'default' }
                },
                [
                  el('span', { class: 'text-muted' }, `Lap ${l.lapNumber}`),
                  el(
                    'span',
                    { class: `time ${l.id === bestId ? 'text-success' : ''}`, style: { fontFamily: 'ui-monospace, Menlo, monospace' } },
                    formatLapTime(l.durationMs)
                  )
                ]
              )
            ])
          )
        );

  mount(
    root,
    screen(
      session.name,
      el('div', { class: 'page' }, [
        el('div', { class: 'meta', style: { color: 'var(--muted)', fontSize: '14px', marginBottom: '24px' } }, [
          new Date(session.startedAt).toLocaleString(),
          session.trackName ? ` · ${session.trackName}` : '',
          ` · ${session.detectionMethod}`
        ]),
        el('div', { class: 'grid-2' }, [
          stat('Laps', String(laps.length)),
          stat('Best', best ? formatLapTime(best.durationMs) : '–', true),
          stat('Average', avg !== null ? formatLapTime(avg) : '–'),
          stat('Total', formatLapTime(total))
        ]),
        el('div', { class: 'row', style: { marginTop: '24px' } }, [exportBtn, deleteBtn]),
        el('div', { style: { marginTop: '24px' } }, lapList)
      ])
    )
  );
}

function stat(label, value, accent = false) {
  return el('div', { class: 'stat' }, [
    el('div', { class: 'label' }, label),
    el('div', { class: `value ${accent ? 'accent' : ''}` }, value)
  ]);
}

function screen(title, body) {
  return el('div', { class: 'screen' }, [
    el('header', { class: 'header' }, [
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, [
        el('a', { class: 'btn icon', href: '#/history' }, '←'),
        el('h1', {}, title)
      ])
    ]),
    el('div', { class: 'body' }, body)
  ]);
}
