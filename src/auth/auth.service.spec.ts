import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { User } from '../users/user.entity';

describe('AuthService', () => {
  let authService: AuthService;
  let usersService: Pick<UsersService, 'findByEmail' | 'create'>;
  let jwtService: Pick<JwtService, 'sign'>;

  beforeEach(() => {
    usersService = {
      findByEmail: jest.fn(),
      create: jest.fn(),
    };
    jwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
    };
    authService = new AuthService(
      usersService as UsersService,
      jwtService as JwtService,
    );
  });

  describe('register', () => {
    it('hashea la contraseña antes de guardarla', async () => {
      (usersService.findByEmail as jest.Mock).mockResolvedValue(null);
      (usersService.create as jest.Mock).mockImplementation(
        async (name: string, email: string, passwordHash: string) =>
          ({ id: '1', name, email, passwordHash, createdAt: new Date() }) as User,
      );

      await authService.register('Diego', 'diego@test.com', 'password123');

      const [, , passwordHash] = (usersService.create as jest.Mock).mock
        .calls[0];
      expect(passwordHash).not.toBe('password123');
      expect(await bcrypt.compare('password123', passwordHash)).toBe(true);
    });

    it('rechaza un correo ya registrado', async () => {
      (usersService.findByEmail as jest.Mock).mockResolvedValue({
        id: '1',
      } as User);

      await expect(
        authService.register('Diego', 'diego@test.com', 'password123'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('lanza error con contraseña incorrecta', async () => {
      const passwordHash = await bcrypt.hash('correcta123', 10);
      (usersService.findByEmail as jest.Mock).mockResolvedValue({
        id: '1',
        passwordHash,
      } as User);

      await expect(
        authService.login('diego@test.com', 'incorrecta'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('firma un token con contraseña correcta', async () => {
      const passwordHash = await bcrypt.hash('correcta123', 10);
      (usersService.findByEmail as jest.Mock).mockResolvedValue({
        id: '1',
        passwordHash,
      } as User);

      const result = await authService.login('diego@test.com', 'correcta123');
      expect(result.accessToken).toBe('signed-token');
    });
  });
});
