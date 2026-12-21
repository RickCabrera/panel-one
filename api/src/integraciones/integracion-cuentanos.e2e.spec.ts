import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';

import { crearFixtures, FX, limpiarFixtures, USUARIOS } from '../../test/fixtures-auth';
import { AppModule } from '../app.module';
import { TokensService } from '../auth/tokens.service';
import { configurarApp } from '../configurar-app';
import { hashLlaveCuentanos, PREFIJO_LLAVE_CUENTANOS } from './cuentanos-key';
import { mesaBuscada } from './integracion-cuentanos.service';

// E2E de la integración con Cuéntanos sobre la app REAL contra Postgres REAL, con las fixtures
// sintéticas de F1-011. Cuéntanos lee, con la llave de la sucursal, las cuentas de una mesa.

type Usuario = (typeof USUARIOS)[keyof typeof USUARIOS];

const T = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 20, h, m));

describe('Integración con Cuéntanos (e2e)', () => {
  const prisma = new PrismaClient();
  let app: INestApplication;

  const tokenDe = (u: Usuario) =>
    app.get(TokensService).firmarAccess({ id: u.id, rol: u.rol, empresaId: u.empresaId });

  async function llaveDe(sucursalId: string, u: Usuario = USUARIOS.adminEmpresaA) {
    return request(app.getHttpServer())
      .post(`/sucursales/${sucursalId}/cuentanos/llave`)
      .set('Authorization', `Bearer ${await tokenDe(u)}`);
  }

  function cuentas(llave: string | undefined, query: Record<string, string>) {
    const r = request(app.getHttpServer()).get('/integraciones/cuentanos/cuentas').query(query);
    return llave === undefined ? r : r.set('X-Cuentanos-Key', llave);
  }

  const RANGO = { desde: T(12).toISOString(), hasta: T(23).toISOString() };

  async function cheque(
    id: string,
    sucursalId: string,
    empresaId: string,
    mesa: string,
    total: string,
    extra = {},
  ) {
    await prisma.cheque.create({
      data: {
        id,
        sucursalId,
        empresaId,
        folio: `F-${id.slice(-4)}`,
        folioSr: `SR-${id.slice(-4)}`,
        abiertoAt: T(18),
        cerradoAt: T(19),
        mesa,
        comensales: 2,
        subtotal: total,
        impuestos: '0',
        descuentos: '0',
        propina: '50.00',
        total,
        ...extra,
      },
    });
    await prisma.chequePago.create({
      data: { chequeId: id, empresaId, formaRaw: 'EFECTIVO', forma: 'efectivo', monto: total },
    });
  }

  beforeAll(async () => {
    await prisma.$connect();
    await limpiarFixtures(prisma);
    await crearFixtures(prisma);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configurarApp(modulo.createNestApplication<NestExpressApplication>());
    await app.init();
    await cheque(
      'c0000000-0000-4000-8000-000000000001',
      FX.sucursalA1,
      FX.empresaA,
      '15',
      '800.00',
    );
    await cheque(
      'c0000000-0000-4000-8000-000000000002',
      FX.sucursalA1,
      FX.empresaA,
      '15-A',
      '350.00',
    );
    await cheque(
      'c0000000-0000-4000-8000-000000000003',
      FX.sucursalA1,
      FX.empresaA,
      '16',
      '999.00',
    );
    // Fuera del rango pedido.
    await cheque(
      'c0000000-0000-4000-8000-000000000004',
      FX.sucursalA1,
      FX.empresaA,
      '15',
      '111.00',
      {
        abiertoAt: T(2),
        cerradoAt: T(3),
      },
    );
    // Otra sucursal de la misma empresa: no la ve la llave de A1.
    await cheque(
      'c0000000-0000-4000-8000-000000000005',
      FX.sucursalA2,
      FX.empresaA,
      '15',
      '222.00',
    );
    await prisma.mesaSnapshot.create({
      data: {
        sucursalId: FX.sucursalA1,
        empresaId: FX.empresaA,
        capturadoAt: T(19, 30),
        payload: {
          mesas: [
            { mesa: '15-B', folio: null, abiertoAt: T(18).toISOString(), total: '120.00' },
            { mesa: '4', folio: null, abiertoAt: T(19).toISOString(), total: '60.00' },
          ],
        },
      },
    });
  });

  afterAll(async () => {
    await app?.close();
    await limpiarFixtures(prisma);
    await prisma.$disconnect();
  });

  it('normaliza la mesa buscada', () => {
    expect(mesaBuscada(' Mesa 05 ')).toBe('5');
    expect(mesaBuscada('15')).toBe('15');
  });

  it('el administrador genera la llave; en la base sólo queda su hash', async () => {
    const res = await llaveDe(FX.sucursalA1);
    expect(res.status).toBe(201);
    const llave = res.body.llave as string;
    expect(llave.startsWith(PREFIJO_LLAVE_CUENTANOS)).toBe(true);
    const s = await prisma.sucursal.findUniqueOrThrow({ where: { id: FX.sucursalA1 } });
    expect(s.cuentanosKeyHash).toBe(hashLlaveCuentanos(llave));
    const estado = await request(app.getHttpServer())
      .get(`/sucursales/${FX.sucursalA1}/cuentanos`)
      .set('Authorization', `Bearer ${await tokenDe(USUARIOS.adminEmpresaA)}`);
    expect(estado.body).toEqual({ sucursalId: FX.sucursalA1, conectada: true });
  });

  it('un visor no genera llaves; otra empresa ve 404', async () => {
    expect((await llaveDe(FX.sucursalA1, USUARIOS.visorA)).status).toBe(403);
    expect((await llaveDe(FX.sucursalB1)).status).toBe(404);
  });

  it('con la llave, las cuentas de la mesa (incluidas las divididas) y las abiertas', async () => {
    const llave = (await llaveDe(FX.sucursalA1)).body.llave as string;
    const res = await cuentas(llave, { mesa: '15', ...RANGO });
    expect(res.status).toBe(200);
    expect(res.body.cuentas.map((c: { mesa: string }) => c.mesa).sort()).toEqual(['15', '15-A']);
    const c15 = res.body.cuentas.find((c: { mesa: string }) => c.mesa === '15');
    expect(c15).toMatchObject({
      total: '800.00',
      propina: '50.00',
      comensales: 2,
      cancelado: false,
      pagos: [{ forma: 'EFECTIVO', monto: '800.00' }],
    });
    expect(res.body.abiertas).toEqual([
      { mesa: '15-B', folio: null, abiertoAt: T(18).toISOString(), total: '120.00' },
    ]);
    expect(res.body.snapshotAt).toBe(T(19, 30).toISOString());
  });

  it('sin llave, con llave falsa, rotada o revocada: 401', async () => {
    expect((await cuentas(undefined, { mesa: '15', ...RANGO })).status).toBe(401);
    expect(
      (await cuentas(`${PREFIJO_LLAVE_CUENTANOS}inventada`, { mesa: '15', ...RANGO })).status,
    ).toBe(401);
    const vieja = (await llaveDe(FX.sucursalA1)).body.llave as string;
    const nueva = (await llaveDe(FX.sucursalA1)).body.llave as string;
    expect((await cuentas(vieja, { mesa: '15', ...RANGO })).status).toBe(401);
    expect((await cuentas(nueva, { mesa: '15', ...RANGO })).status).toBe(200);
    const del = await request(app.getHttpServer())
      .delete(`/sucursales/${FX.sucursalA1}/cuentanos/llave`)
      .set('Authorization', `Bearer ${await tokenDe(USUARIOS.adminEmpresaA)}`);
    expect(del.status).toBe(204);
    expect((await cuentas(nueva, { mesa: '15', ...RANGO })).status).toBe(401);
  });

  it('rango de más de 48 h o invertido: 400', async () => {
    const llave = (await llaveDe(FX.sucursalA1)).body.llave as string;
    expect(
      (
        await cuentas(llave, {
          mesa: '15',
          desde: T(0).toISOString(),
          hasta: new Date(T(0).getTime() + 49 * 3600_000).toISOString(),
        })
      ).status,
    ).toBe(400);
    expect(
      (await cuentas(llave, { mesa: '15', desde: RANGO.hasta, hasta: RANGO.desde })).status,
    ).toBe(400);
  });
});
