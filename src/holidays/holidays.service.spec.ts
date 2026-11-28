import { ConfigService } from '@nestjs/config';
import { HolidaysService } from './holidays.service';

describe('HolidaysService', () => {
  let service: HolidaysService;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock;
    service = new HolidaysService({
      get: (_key: string, fallback: string) => fallback,
    } as unknown as ConfigService);
  });

  it('detecta un festivo y reutiliza la caché del año', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => [
        { date: '2026-12-25', localName: 'Navidad', name: 'Christmas Day' },
      ],
    });

    expect(await service.findHoliday('2026-12-25')).toBe('Navidad');
    expect(await service.findHoliday('2026-12-24')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/2026/MX');
  });

  it('no lanza error si la API falla y vuelve a intentar después', async () => {
    fetchMock.mockRejectedValueOnce(new Error('timeout'));

    expect(await service.findHoliday('2026-12-25')).toBeNull();

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { date: '2026-12-25', localName: 'Navidad', name: 'Christmas Day' },
      ],
    });
    expect(await service.findHoliday('2026-12-25')).toBe('Navidad');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('trata una respuesta HTTP de error como "no se pudo verificar"', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });

    expect(await service.findByYear(2026)).toBeNull();
  });
});
