import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface Holiday {
  date: string;
  localName: string;
  name: string;
}

const NAGER_URL = 'https://date.nager.at/api/v3/PublicHolidays';
const TIMEOUT_MS = 5000;

@Injectable()
export class HolidaysService {
  private readonly logger = new Logger(HolidaysService.name);
  // Solo se guardan respuestas exitosas: una caída temporal no deja la caché envenenada
  private readonly cache = new Map<string, Holiday[]>();

  constructor(private readonly config: ConfigService) {}

  async findByYear(year: number): Promise<Holiday[] | null> {
    const country = this.config.get<string>('HOLIDAYS_COUNTRY_CODE', 'MX');
    const key = `${year}-${country}`;
    const cached = this.cache.get(key);
    if (cached) {
      return cached;
    }

    try {
      const response = await fetch(`${NAGER_URL}/${year}/${country}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const holidays = (await response.json()) as Holiday[];
      this.cache.set(key, holidays);
      return holidays;
    } catch (error) {
      this.logger.warn(
        `No se pudieron consultar los festivos de ${key}: ${(error as Error).message}`,
      );
      return null;
    }
  }

  async findHoliday(date: string): Promise<string | null> {
    const holidays = await this.findByYear(Number(date.slice(0, 4)));
    return (
      holidays?.find((holiday) => holiday.date === date)?.localName ?? null
    );
  }
}
