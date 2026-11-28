import { buildIcsCalendar } from './ics.util';

describe('buildIcsCalendar', () => {
  const now = new Date('2026-11-27T18:30:00.000Z');

  it('genera un evento de día completo por tarea', () => {
    const ics = buildIcsCalendar(
      'TaskFlow - Demo',
      [{ uid: 'abc', title: 'Entregar reporte', date: '2026-12-31' }],
      now,
    );

    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('UID:abc@taskflow');
    expect(ics).toContain('DTSTAMP:20261127T183000Z');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('escapa los caracteres especiales de RFC 5545', () => {
    const ics = buildIcsCalendar(
      'Demo',
      [
        {
          uid: 'x',
          title: 'Revisar; código, y pruebas',
          description: 'línea 1\nlínea 2 \\ fin',
          date: '2026-12-01',
        },
      ],
      now,
    );

    expect(ics).toContain('SUMMARY:Revisar\\; código\\, y pruebas');
    expect(ics).toContain('DESCRIPTION:línea 1\\nlínea 2 \\\\ fin');
  });
});
