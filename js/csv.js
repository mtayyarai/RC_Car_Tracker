import { formatLapTime } from './timing.js';

export function lapsToCsv(session, laps) {
  const header = 'lap_number,duration_ms,duration_formatted,timestamp_iso';
  const rows = laps
    .slice()
    .sort((a, b) => a.lapNumber - b.lapNumber)
    .map((l) => {
      const iso = new Date(l.timestamp).toISOString();
      return `${l.lapNumber},${l.durationMs},${formatLapTime(l.durationMs)},${iso}`;
    });
  return [
    `# Session: ${session.name}`,
    `# Started: ${new Date(session.startedAt).toISOString()}`,
    header,
    ...rows
  ].join('\n');
}

export function downloadCsv(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function shareOrDownloadCsv(filename, content, title) {
  if (navigator.share && navigator.canShare?.({ files: [new File(['x'], 'x.csv', { type: 'text/csv' })] })) {
    try {
      const file = new File([content], filename, { type: 'text/csv;charset=utf-8' });
      await navigator.share({ files: [file], title });
      return;
    } catch {
      // fall through
    }
  }
  downloadCsv(filename, content);
}
