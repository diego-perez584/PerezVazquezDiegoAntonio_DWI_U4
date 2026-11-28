import { ConfigService } from '@nestjs/config';
import { DiscordService } from './discord.service';

function createService(webhookUrl?: string): DiscordService {
  return new DiscordService({
    get: () => webhookUrl,
  } as unknown as ConfigService);
}

describe('DiscordService', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock;
  });

  it('no hace nada si no hay webhook configurado', async () => {
    await createService('').notify('hola');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('envía el mensaje sin permitir menciones', async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await createService('https://discord.test/webhook').notify(
      '@everyone hola',
    );

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://discord.test/webhook');
    expect(JSON.parse(options.body)).toEqual({
      content: '@everyone hola',
      allowed_mentions: { parse: [] },
    });
  });

  it('se traga los errores para no tumbar la petición', async () => {
    fetchMock.mockRejectedValue(new Error('sin red'));

    await expect(
      createService('https://discord.test/webhook').notify('hola'),
    ).resolves.toBeUndefined();
  });
});
