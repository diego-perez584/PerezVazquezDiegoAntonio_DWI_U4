import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const TIMEOUT_MS = 5000;

@Injectable()
export class DiscordService {
  private readonly logger = new Logger(DiscordService.name);

  constructor(private readonly config: ConfigService) {}

  async notify(content: string): Promise<void> {
    const url = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!url) {
      return;
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Los títulos los escribe el usuario: sin esto un "@everyone" avisaría a todo el canal
        body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
    } catch (error) {
      this.logger.warn(
        `No se pudo enviar el aviso a Discord: ${(error as Error).message}`,
      );
    }
  }
}
