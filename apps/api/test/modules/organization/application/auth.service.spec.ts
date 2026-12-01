import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from '../../../../src/modules/organization/application/auth.service';
import { PrismaService } from '../../../../src/common/prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';

describe('AuthService', () => {
  let service: AuthService;

  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
    organization: {
      create: jest.fn(),
    },
    userOrganizationRole: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: JwtService,
          useValue: { sign: jest.fn().mockReturnValue('token-123') },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    mockPrisma.user.findFirst.mockReset();
  });

  describe('register', () => {
    it('deve jogar BadRequestException se email já estiver em uso', async () => {
      mockPrisma.user.findFirst.mockResolvedValue({ id: 'exists' });

      await expect(
        service.register({
          name: 'João',
          email: 'j@j.com',
          password: 'password1',
          document: '12345678900',
          organizationName: 'Familia',
          organizationType: 'pessoal' as any,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve avançar e iniciar transação de banco se tudo estiver limpo', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.$transaction.mockResolvedValue({
        user: { id: 'u1', email: 'j@j.com' },
        org: { id: 'o1' },
      });

      const res = await service.register({
        name: 'João',
        email: 'j@j.com',
        password: 'password1',
        document: '12345678900',
        organizationName: 'Familia',
        organizationType: 'pessoal' as any,
      });

      expect(res.access_token).toBe('token-123');
      expect(res.user.id).toBe('u1');
    });
  });

  describe('email normalization', () => {
    it('busca sem diferenciar maiúsculas e grava o e-mail em minúsculas', async () => {
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.$transaction.mockImplementation(
        async (fn: (tx: unknown) => unknown) =>
          fn({
            organization: {
              create: jest.fn().mockResolvedValue({ id: 'o1' }),
            },
            user: {
              create: jest
                .fn()
                .mockImplementation(({ data }: { data: { email: string } }) =>
                  Promise.resolve({ id: 'u1', email: data.email }),
                ),
            },
            userOrganizationRole: { create: jest.fn() },
          }),
      );

      const res = await service.register({
        name: 'João',
        email: '  Joao@Exemplo.COM ',
        password: 'password1',
        document: '12345678900',
        organizationName: 'Familia',
        organizationType: 'pessoal' as any,
      });

      expect(mockPrisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { email: { equals: 'joao@exemplo.com', mode: 'insensitive' } },
        }),
      );
      expect(res.user.email).toBe('joao@exemplo.com');
    });
  });

  // socialLogin foi removido — a autenticação social agora usa loginWithGoogle
  // que verifica tokens diretamente com o google-auth-library.
  // Testes de integração para loginWithGoogle devem ser feitos com mocks do OAuth2Client.
  describe.skip('socialLogin (deprecated)', () => {
    it('foi substituído por loginWithGoogle', () => {
      // Endpoint /auth/social-login removido por questões de segurança.
      // Usar POST /auth/google com idToken verificado via google-auth-library.
    });
  });
});
