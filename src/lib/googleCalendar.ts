export interface CalendarEventParams {
  title: string;
  startDate: Date;
  endDate?: Date;
  location?: string | null;
  details?: string | null;
  authUserEmail?: string | null;
}

export interface ParsedIcsEvent {
  title: string;
  startDate: Date;
  location: string | null;
  details: string | null;
}

function formatUtcCalendarTimestamp(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  const seconds = String(date.getUTCSeconds()).padStart(2, '0');
  return `${year}${month}${day}T${hours}${minutes}${seconds}Z`;
}

export function buildGoogleCalendarUrl(params: CalendarEventParams): string {
  const start = params.startDate;
  const end =
    params.endDate ?? new Date(start.getTime() + 60 * 60 * 1000);

  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', params.title.trim());
  url.searchParams.set(
    'dates',
    `${formatUtcCalendarTimestamp(start)}/${formatUtcCalendarTimestamp(end)}`
  );

  if (params.location?.trim()) {
    url.searchParams.set('location', params.location.trim());
  }

  if (params.details?.trim()) {
    url.searchParams.set('details', params.details.trim());
  }

  if (params.authUserEmail?.trim()) {
    url.searchParams.set('authuser', params.authUserEmail.trim());
  }

  return url.toString();
}

export function buildOpenGoogleCalendarHomeUrl(
  authUserEmail?: string | null
): string {
  const url = new URL('https://calendar.google.com/calendar/u/0/r');
  if (authUserEmail?.trim()) {
    url.searchParams.set('authuser', authUserEmail.trim());
  }
  return url.toString();
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function unescapeIcsText(text: string): string {
  return text
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function triggerIcsDownload(content: string, filename: string): void {
  const blob = new Blob([content], {
    type: 'text/calendar;charset=utf-8',
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  const safeName = filename
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  link.download = `${safeName || 'agenda-saude-diaria'}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function downloadIcsFile(
  params: CalendarEventParams & { filename?: string }
): void {
  downloadMultipleEventsIcs([params], params.filename || params.title);
}

export function downloadMultipleEventsIcs(
  events: CalendarEventParams[],
  filename: string
): void {
  const nowStamp = formatUtcCalendarTimestamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Saude Diaria//Agenda Integrada//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  events.forEach((ev, idx) => {
    const start = ev.startDate;
    const end = ev.endDate ?? new Date(start.getTime() + 60 * 60 * 1000);
    const uid = `saudediaria-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}@saudediaria.app`;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${formatUtcCalendarTimestamp(start)}`);
    lines.push(`DTEND:${formatUtcCalendarTimestamp(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title.trim())}`);
    if (ev.location?.trim()) {
      lines.push(`LOCATION:${escapeIcsText(ev.location.trim())}`);
    }
    if (ev.details?.trim()) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.details.trim())}`);
    }
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  triggerIcsDownload(lines.join('\r\n'), filename);
}

function parseIcsDateValue(rawValue: string): Date | null {
  const clean = rawValue.trim();
  // YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS
  const dateTimeMatch = clean.match(
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/
  );
  if (dateTimeMatch) {
    const [, y, m, d, hh, mm, ss, z] = dateTimeMatch;
    if (z === 'Z') {
      return new Date(
        Date.UTC(
          Number(y),
          Number(m) - 1,
          Number(d),
          Number(hh),
          Number(mm),
          Number(ss)
        )
      );
    }
    return new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hh),
      Number(mm),
      Number(ss)
    );
  }

  // All-day YYYYMMDD
  const dateOnlyMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    return new Date(Number(y), Number(m) - 1, Number(d), 9, 0, 0);
  }

  return null;
}

export function parseIcsContent(icsText: string): ParsedIcsEvent[] {
  // Unfold RFC 5545 folded lines
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const rawBlocks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  const events: ParsedIcsEvent[] = [];

  for (const block of rawBlocks) {
    const body = block.split(/END:VEVENT/i)[0] ?? '';
    const lines = body.split(/\r?\n/);

    let title = '';
    let startDate: Date | null = null;
    let location: string | null = null;
    let details: string | null = null;

    for (const line of lines) {
      const colonIndex = line.indexOf(':');
      if (colonIndex === -1) continue;
      const keyPart = line.slice(0, colonIndex).toUpperCase();
      const valuePart = line.slice(colonIndex + 1);
      const propName = keyPart.split(';')[0];

      if (propName === 'SUMMARY') {
        title = unescapeIcsText(valuePart);
      } else if (propName === 'DTSTART') {
        startDate = parseIcsDateValue(valuePart);
      } else if (propName === 'LOCATION') {
        location = unescapeIcsText(valuePart) || null;
      } else if (propName === 'DESCRIPTION') {
        details = unescapeIcsText(valuePart) || null;
      }
    }

    if (title && startDate && !Number.isNaN(startDate.getTime())) {
      events.push({ title, startDate, location, details });
    }
  }

  return events;
}

export function buildGoogleMapsUrl(locationText: string): string {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', locationText.trim());
  return url.toString();
}
