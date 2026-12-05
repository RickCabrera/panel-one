import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { QueryClient } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Rol, UsuarioAdmin } from '../api/tipos';
import { Proveedores, Rutas } from '../App';
import { terminarSesion } from '../auth/sesion';
import { crearQueryClient } from '../consultas/queryClient';
import {
  EMPRESA_A,
  EMPRESA_B,
  instalarApiFalsa,
  json,
  sesion,
  SUCURSAL_A1,
  SUCURSAL_A2,
  usuario,
  type Manejador,
} from '../test/apiFalsa';

// Vista de Administración (F1-060) contra una API falsa. Las reglas de permisos
// las garantiza la API (e2e de /api); aquí se prueba que la UI no OFRECE lo que no
// toca, que manda exactamente lo que dice el contrato y que la API key y las
// contraseñas no se quedan en ningún lado.

const A = EMPRESA_A.id;
const KEY = 'msr_key-sintetica-de-prueba-F1-060';
const PASSWORD = 'contrasena-sintetica-larga';

function usuarioAdmin(parcial: Partial<UsuarioAdmin> & { id: string }): UsuarioAdmin {
  return {
    email: `${parcial.id}@demo.local`,
    nombre: `Usuario ${parcial.id}`,
    rol: 'visor',
    empresaId: A,
    activo: true,
    ...parcial,
  };
}

const VISOR = usuarioAdmin({ id: 'u-visor', nombre: 'Vero Visor' });

function apiAdmin(rol: Rol, extra: Record<string, Manejador> = {}) {
  const yo = usuario(rol);
  const empresas = rol === 'admin_global' ? [EMPRESA_A, EMPRESA_B] : [EMPRESA_A];
  const yoComoFila = usuarioAdmin({
    id: yo.id,
    email: yo.email,
    nombre: yo.nombre,
    rol,
    empresaId: yo.empresaId,
  });
  return instalarApiFalsa({
    'POST /auth/refresh': () => json(200, sesion(yo)),
    'GET /empresas': () => json(200, empresas),
    'GET /sucursales': () => json(200, [SUCURSAL_A1, SUCURSAL_A2]),
    'GET /usuarios': (l) =>
      json(
        200,
        l.query.get('empresaId')
          ? [VISOR, ...(yo.empresaId ? [yoComoFila] : [])]
          : [yoComoFila, VISOR],
      ),
    ...extra,
  });
}

function montar(ruta: string): QueryClient {
  const queryClient = crearQueryClient();
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retry: false },
  });
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Proveedores queryClient={queryClient}>
        <Rutas />
      </Proveedores>
    </MemoryRouter>,
  );
  return queryClient;
}

const pestanas = () => screen.getAllByRole('tab').map((t) => t.textContent);

afterEach(() => {
  cleanup();
  terminarSesion('cerrada');
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Administración: lo que se ofrece según el rol', () => {
  it('admin_empresa: sin pestaña Empresas (ni por URL) y sin la opción admin_global', async () => {
    apiAdmin('admin_empresa');
    montar(`/admin?empresa=${A}&tab=empresas`);

    await screen.findByRole('row', { name: 'Centro' });
    // F1-061 agregó Agentes; Empresas sigue fuera.
    expect(pestanas()).toEqual(['Sucursales', 'Usuarios', 'Agentes', 'Alertas']);
    expect(screen.getByRole('tab', { name: 'Sucursales' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await userEvent.click(screen.getByRole('tab', { name: 'Usuarios' }));
    const alta = await screen.findByRole('form', { name: 'Nuevo usuario' });
    const opciones = within(alta)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(opciones).toEqual(['Visor', 'Administrador']);
    expect(
      screen.queryByRole('region', { name: 'Administradores globales' }),
    ).not.toBeInTheDocument();
  });

  it('admin_global: ve Empresas y la lista de globales, pero NO crea ni da de baja admin_global aquí (membresías)', async () => {
    apiAdmin('admin_global', {
      'GET /usuarios': (l) =>
        json(
          200,
          l.query.get('empresaId')
            ? [VISOR]
            : [
                VISOR,
                usuarioAdmin({
                  id: 'otro-g',
                  email: 'otro@demo.local',
                  rol: 'admin_global',
                  empresaId: null,
                }),
              ],
        ),
    });
    montar(`/admin?empresa=${A}&tab=usuarios`);

    expect(await screen.findByRole('tab', { name: 'Empresas' })).toBeInTheDocument();
    const globales = await screen.findByRole('region', { name: 'Administradores globales' });
    const otro = await within(globales).findByRole('row', { name: 'otro@demo.local' });
    // Los admins internos se manejan en Plataforma › Administradores: aquí ni baja ni contraseña.
    expect(within(otro).queryByRole('button', { name: 'Dar de baja' })).toBeNull();
    expect(within(otro).queryByRole('button', { name: /contraseña/i })).toBeNull();
    expect(
      within(globales).getByRole('link', { name: 'Plataforma › Administradores' }),
    ).toHaveAttribute('href', '/plataforma/administradores');

    const alta = screen.getByRole('form', { name: 'Nuevo usuario' });
    const opciones = within(alta)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(opciones).toEqual(['Visor', 'Administrador']);
  });

  it('admin_global da de alta una empresa y la lista se vuelve a pedir', async () => {
    const api = apiAdmin('admin_global', {
      'POST /empresas': (l) => json(201, { id: 'e-nueva', activo: true, ...(l.cuerpo as object) }),
    });
    montar(`/admin?empresa=${A}&tab=empresas`);

    const alta = await screen.findByRole('form', { name: 'Nueva empresa' });
    const antes = api.contar('GET', '/empresas');
    await userEvent.type(within(alta).getByLabelText('Nombre de la empresa'), 'Pozolería');
    await userEvent.click(within(alta).getByRole('button', { name: 'Agregar empresa' }));

    await waitFor(() => expect(api.contar('GET', '/empresas')).toBeGreaterThan(antes));
    expect(
      api.llamadas.find((l) => l.metodo === 'POST' && l.ruta !== '/auth/refresh')?.cuerpo,
    ).toEqual({ nombre: 'Pozolería' });
  });
});

describe('Sucursales', () => {
  it('UI-02: sin sucursales, el estado vacío dice qué hacer y su botón lleva al alta', async () => {
    apiAdmin('admin_empresa', { 'GET /sucursales': () => json(200, []) });
    montar(`/admin?empresa=${A}`);

    expect(await screen.findByText('Esta empresa todavía no tiene sucursales.')).toBeVisible();
    expect(screen.getByText(/Conecta tu primera sucursal/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Agregar mi primera sucursal' }));
    const alta = screen.getByRole('form', { name: 'Nueva sucursal' });
    expect(within(alta).getByLabelText('Nombre de la sucursal')).toHaveFocus();
  });

  it('alta: manda empresa del alcance, nombre y zona IANA, y refresca la lista', async () => {
    const api = apiAdmin('admin_empresa', {
      'POST /sucursales': (l) =>
        json(201, { id: 's-nueva', activo: true, ...(l.cuerpo as object) }),
    });
    montar(`/admin?empresa=${A}`);

    const alta = await screen.findByRole('form', { name: 'Nueva sucursal' });
    await screen.findByRole('row', { name: 'Centro' });
    const antes = api.contar('GET', '/sucursales');
    await userEvent.type(within(alta).getByLabelText('Nombre de la sucursal'), 'Playa');
    await userEvent.selectOptions(within(alta).getByLabelText('Zona horaria'), 'America/Cancun');
    await userEvent.click(within(alta).getByRole('button', { name: 'Agregar sucursal' }));

    await waitFor(() => expect(api.contar('GET', '/sucursales')).toBeGreaterThan(antes));
    expect(
      api.llamadas.find((l) => l.metodo === 'POST' && l.ruta !== '/auth/refresh')?.cuerpo,
    ).toEqual({
      empresaId: A,
      nombre: 'Playa',
      zonaHoraria: 'America/Cancun',
    });
  });

  it('editar: sólo manda lo que cambió y avisa que cambiar la zona mueve el histórico', async () => {
    const api = apiAdmin('admin_empresa', {
      [`PATCH /sucursales/${SUCURSAL_A1.id}`]: (l) =>
        json(200, { ...SUCURSAL_A1, ...(l.cuerpo as object) }),
    });
    montar(`/admin?empresa=${A}`);

    const fila = await screen.findByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    const dialogo = screen.getByRole('dialog', { name: 'Editar Centro' });
    expect(within(dialogo).queryByRole('note')).not.toBeInTheDocument();
    await userEvent.selectOptions(within(dialogo).getByLabelText('Zona horaria'), 'America/Merida');
    expect(within(dialogo).getByRole('note')).toHaveTextContent('mueve de día las ventas pasadas');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.llamadas.find((l) => l.metodo === 'PATCH')?.cuerpo).toEqual({
      zonaHoraria: 'America/Merida',
    });
  });

  it('API key: avisa que corta al agente, la muestra UNA vez, no se cierra sola y no queda en ningún lado', async () => {
    const api = apiAdmin('admin_empresa', {
      [`POST /sucursales/${SUCURSAL_A1.id}/api-key`]: () =>
        json(201, { sucursalId: SUCURSAL_A1.id, apiKey: KEY }),
    });
    const queryClient = montar(`/admin?empresa=${A}`);

    const fila = await screen.findByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'API key del agente' }));
    const confirmar = screen.getByRole('dialog', { name: 'API key de Centro' });
    expect(confirmar).toHaveTextContent('deja de servir en este momento');
    expect(api.contar('POST', `/sucursales/${SUCURSAL_A1.id}/api-key`)).toBe(0);
    await userEvent.click(within(confirmar).getByRole('button', { name: 'Generar key nueva' }));

    const mostrar = await screen.findByText(/no se volverá a mostrar/);
    expect(screen.getByDisplayValue(KEY)).toBeInTheDocument();
    // Ni Escape ni un clic afuera la cierran: sólo el botón.
    await userEvent.keyboard('{Escape}');
    expect(mostrar).toBeInTheDocument();

    // No quedó en la caché de TanStack (ni de queries ni de mutaciones).
    const enCache = JSON.stringify([
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
      queryClient
        .getMutationCache()
        .getAll()
        .map((m) => m.state),
    ]);
    expect(enCache).not.toContain(KEY);

    await userEvent.click(screen.getByRole('button', { name: 'Ya la copié, cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(KEY);
    expect(screen.queryByDisplayValue(KEY)).not.toBeInTheDocument();
    expect(api.contar('POST', `/sucursales/${SUCURSAL_A1.id}/api-key`)).toBe(1);
  });

  it('Conectar sucursal: genera el código al confirmar, lo muestra con su vigencia y los 3 pasos, y no queda en ningún lado', async () => {
    const CODIGO = 'K7P4-42XQ';
    const api = apiAdmin('admin_empresa', {
      'GET /sucursales': () => json(200, [SUCURSAL_A1, { ...SUCURSAL_A2, activo: false }]),
      [`POST /sucursales/${SUCURSAL_A1.id}/codigo-enlace`]: () =>
        json(201, {
          sucursalId: SUCURSAL_A1.id,
          codigo: CODIGO,
          expiraAt: new Date(Date.now() + 30 * 60_000).toISOString(),
          vigenciaSegundos: 1800,
        }),
    });
    const queryClient = montar(`/admin?empresa=${A}`);

    // Una sucursal dada de baja no se puede conectar.
    const inactiva = await screen.findByRole('row', { name: 'Tijuana' });
    expect(
      within(inactiva).queryByRole('button', { name: 'Conectar sucursal' }),
    ).not.toBeInTheDocument();

    const fila = screen.getByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Conectar sucursal' }));
    const dialogo = screen.getByRole('dialog', { name: 'Conectar Centro' });
    expect(dialogo).toHaveTextContent('vence en 30 minutos');
    expect(api.contar('POST', `/sucursales/${SUCURSAL_A1.id}/codigo-enlace`)).toBe(0);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Generar código' }));

    expect(await screen.findByTestId('codigo-enlace')).toHaveTextContent(CODIGO);
    expect(screen.getByRole('timer')).toHaveTextContent(/Vence en (30:00|29:5\d)/);
    const pasos = within(screen.getByRole('list', { name: 'Pasos en la PC del restaurante' }));
    expect(pasos.getAllByRole('listitem')).toHaveLength(3);
    expect(pasos.getAllByRole('listitem')[1]).toHaveTextContent(
      'Doble clic en Instalar-YoControlo',
    );
    // Con el código a la vista, Escape no lo cierra.
    await userEvent.keyboard('{Escape}');
    expect(screen.getByTestId('codigo-enlace')).toBeInTheDocument();

    const enCache = JSON.stringify([
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
      queryClient
        .getMutationCache()
        .getAll()
        .map((m) => m.state),
    ]);
    expect(enCache).not.toContain(CODIGO);

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(CODIGO);
    expect(api.contar('POST', `/sucursales/${SUCURSAL_A1.id}/codigo-enlace`)).toBe(1);
  });

  it('Conectar sucursal (INST-02): el enlace de descarga sale de GET /sistema; sin él, "pídele a soporte"', async () => {
    const DESCARGA =
      'https://github.com/RickCabrera/panel-one/releases/download/instalador/Instalar-YoControlo.zip';
    apiAdmin('admin_empresa', {
      'GET /sucursales': () => json(200, [SUCURSAL_A1]),
      [`POST /sucursales/${SUCURSAL_A1.id}/codigo-enlace`]: () =>
        json(201, {
          sucursalId: SUCURSAL_A1.id,
          codigo: 'K7P4-42XQ',
          expiraAt: new Date(Date.now() + 30 * 60_000).toISOString(),
          vigenciaSegundos: 1800,
        }),
      'GET /sistema': () =>
        json(200, { modoDemo: false, colorAcento: null, descargaAgente: DESCARGA }),
    });
    montar(`/admin?empresa=${A}`);
    const fila = await screen.findByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Conectar sucursal' }));
    const dialogo = screen.getByRole('dialog', { name: 'Conectar Centro' });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Generar código' }));
    const enlace = await within(dialogo).findByRole('link', { name: 'Instalar-YoControlo.zip' });
    expect(enlace).toHaveAttribute('href', DESCARGA);
    expect(dialogo).not.toHaveTextContent('pídele a soporte');
  });

  it('Conectar sucursal con Yo Atiendo: el mismo código, sin instalador, con la dirección del API', async () => {
    apiAdmin('admin_empresa', {
      'GET /sucursales': () => json(200, [SUCURSAL_A1]),
      [`POST /sucursales/${SUCURSAL_A1.id}/codigo-enlace`]: () =>
        json(201, {
          sucursalId: SUCURSAL_A1.id,
          codigo: 'K7P4-42XQ',
          expiraAt: new Date(Date.now() + 30 * 60_000).toISOString(),
          vigenciaSegundos: 1800,
        }),
    });
    montar(`/admin?empresa=${A}`);
    const fila = await screen.findByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Conectar sucursal' }));
    const dialogo = screen.getByRole('dialog', { name: 'Conectar Centro' });
    await userEvent.click(within(dialogo).getByRole('radio', { name: 'Yo Atiendo' }));
    expect(dialogo).toHaveTextContent('No hay que instalar nada');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Generar código' }));
    expect(await within(dialogo).findByTestId('codigo-enlace')).toHaveTextContent('K7P4-42XQ');
    const pasos = within(dialogo).getByTestId('pasos-yo-atiendo');
    expect(pasos).toHaveTextContent('Ajustes › Yo Controlo');
    expect(within(pasos).getByTestId('direccion-api')).toHaveTextContent(
      `${window.location.origin}/api`,
    );
    expect(within(dialogo).queryByRole('link', { name: 'Instalar-YoControlo.zip' })).toBeNull();
    // Cambiar de opción con el código a la vista enseña los pasos del agente con el mismo código.
    await userEvent.click(within(dialogo).getByRole('radio', { name: 'SoftRestaurant' }));
    expect(within(dialogo).queryByTestId('pasos-yo-atiendo')).toBeNull();
    expect(within(dialogo).getByTestId('codigo-enlace')).toHaveTextContent('K7P4-42XQ');
  });

  it('Conectar sucursal (INST-02): una descarga que no es https no se enlaza', async () => {
    apiAdmin('admin_empresa', {
      'GET /sucursales': () => json(200, [SUCURSAL_A1]),
      [`POST /sucursales/${SUCURSAL_A1.id}/codigo-enlace`]: () =>
        json(201, {
          sucursalId: SUCURSAL_A1.id,
          codigo: 'K7P4-42XQ',
          expiraAt: new Date(Date.now() + 30 * 60_000).toISOString(),
          vigenciaSegundos: 1800,
        }),
      'GET /sistema': () =>
        json(200, {
          modoDemo: false,
          colorAcento: null,
          descargaAgente: 'http://inseguro.test/a.zip',
        }),
    });
    montar(`/admin?empresa=${A}`);
    const fila = await screen.findByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Conectar sucursal' }));
    const dialogo = screen.getByRole('dialog', { name: 'Conectar Centro' });
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Generar código' }));
    expect(await within(dialogo).findByText(/pídele a soporte/)).toBeInTheDocument();
    expect(within(dialogo).queryByRole('link', { name: 'Instalar-YoControlo.zip' })).toBeNull();
  });

  it('Conectar sucursal: un código vencido lo dice y ofrece generar otro', async () => {
    let n = 0;
    const api = apiAdmin('admin_empresa', {
      [`POST /sucursales/${SUCURSAL_A1.id}/codigo-enlace`]: () =>
        json(201, {
          sucursalId: SUCURSAL_A1.id,
          codigo: n++ === 0 ? 'AAAA-AAAA' : 'BBBB-BBBB',
          expiraAt:
            n === 1
              ? new Date(Date.now() - 1000).toISOString()
              : new Date(Date.now() + 1_800_000).toISOString(),
          vigenciaSegundos: 1800,
        }),
    });
    montar(`/admin?empresa=${A}`);

    const fila = await screen.findByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Conectar sucursal' }));
    await userEvent.click(screen.getByRole('button', { name: 'Generar código' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Venció');
    await userEvent.click(screen.getByRole('button', { name: 'Generar otro' }));
    await waitFor(() => expect(screen.getByTestId('codigo-enlace')).toHaveTextContent('BBBB-BBBB'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(api.contar('POST', `/sucursales/${SUCURSAL_A1.id}/codigo-enlace`)).toBe(2);
  });

  it('Conectar sucursal: un error de la API se muestra y no hay código', async () => {
    apiAdmin('admin_empresa', {
      [`POST /sucursales/${SUCURSAL_A1.id}/codigo-enlace`]: () =>
        json(404, { statusCode: 404, message: 'Recurso no encontrado', error: 'Not Found' }),
    });
    montar(`/admin?empresa=${A}`);
    const fila = await screen.findByRole('row', { name: 'Centro' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Conectar sucursal' }));
    await userEvent.click(screen.getByRole('button', { name: 'Generar código' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByTestId('codigo-enlace')).not.toBeInTheDocument();
  });

  it('dar de baja manda activo=false', async () => {
    const api = apiAdmin('admin_empresa', {
      [`PATCH /sucursales/${SUCURSAL_A2.id}`]: () => json(200, { ...SUCURSAL_A2, activo: false }),
    });
    montar(`/admin?empresa=${A}`);
    const fila = await screen.findByRole('row', { name: 'Tijuana' });
    await userEvent.click(within(fila).getByRole('button', { name: 'Dar de baja' }));
    await waitFor(() => expect(api.contar('PATCH', `/sucursales/${SUCURSAL_A2.id}`)).toBe(1));
    expect(api.llamadas.find((l) => l.metodo === 'PATCH')?.cuerpo).toEqual({ activo: false });
  });
});

describe('Usuarios', () => {
  it('uno mismo: sin "Dar de baja" ni "Restablecer contraseña", y con el rol bloqueado al editar', async () => {
    apiAdmin('admin_empresa');
    montar(`/admin?empresa=${A}&tab=usuarios`);

    const yo = await screen.findByRole('row', { name: 'ana@demo.local' });
    expect(within(yo).queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument();
    expect(
      within(yo).queryByRole('button', { name: 'Restablecer contraseña' }),
    ).not.toBeInTheDocument();
    const otro = screen.getByRole('row', { name: VISOR.email });
    expect(within(otro).getByRole('button', { name: 'Dar de baja' })).toBeInTheDocument();

    await userEvent.click(within(yo).getByRole('button', { name: 'Editar' }));
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByLabelText('Rol')).toBeDisabled();
  });

  it('editar a otro: el rol sólo ofrece visor y administrador, y manda lo que cambió', async () => {
    const api = apiAdmin('admin_empresa', {
      [`PATCH /usuarios/${VISOR.id}`]: (l) => json(200, { ...VISOR, ...(l.cuerpo as object) }),
    });
    montar(`/admin?empresa=${A}&tab=usuarios`);

    const fila = await screen.findByRole('row', { name: VISOR.email });
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    const dialogo = screen.getByRole('dialog');
    const rol = within(dialogo).getByLabelText('Rol');
    expect(
      within(rol)
        .getAllByRole('option')
        .map((o) => o.getAttribute('value')),
    ).toEqual(['visor', 'admin_empresa']);
    await userEvent.selectOptions(rol, 'admin_empresa');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.contar('PATCH', `/usuarios/${VISOR.id}`)).toBe(1));
    expect(api.llamadas.find((l) => l.metodo === 'PATCH')?.cuerpo).toEqual({
      rol: 'admin_empresa',
    });
  });

  it('restablecer contraseña: manda la nueva, confirma, y un error de la API se muestra', async () => {
    let status = 400;
    const api = apiAdmin('admin_empresa', {
      [`POST /usuarios/${VISOR.id}/password`]: () =>
        status === 204
          ? new Response(null, { status: 204 })
          : json(400, { statusCode: 400, message: ['password must be longer'] }),
    });
    montar(`/admin?empresa=${A}&tab=usuarios`);

    const fila = await screen.findByRole('row', { name: VISOR.email });
    await userEvent.click(within(fila).getByRole('button', { name: 'Restablecer contraseña' }));
    const dialogo = screen.getByRole('dialog');
    await userEvent.type(within(dialogo).getByLabelText(/Contraseña nueva/), PASSWORD);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Restablecer' }));
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('password must be longer');
    expect(within(dialogo).getByLabelText(/Contraseña nueva/)).toHaveValue('');

    status = 204;
    await userEvent.type(within(dialogo).getByLabelText(/Contraseña nueva/), PASSWORD);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Restablecer' }));
    expect(await within(dialogo).findByRole('status')).toHaveTextContent('Contraseña restablecida');
    expect(
      api.llamadas.filter((l) => l.ruta === `/usuarios/${VISOR.id}/password`).map((l) => l.cuerpo),
    ).toEqual([{ password: PASSWORD }, { password: PASSWORD }]);
  });

  it('un email duplicado (409) se muestra en el formulario de alta', async () => {
    apiAdmin('admin_empresa', {
      'POST /usuarios': () => json(409, { statusCode: 409, message: 'Ese email ya está en uso' }),
    });
    montar(`/admin?empresa=${A}&tab=usuarios`);

    const alta = await screen.findByRole('form', { name: 'Nuevo usuario' });
    await userEvent.type(within(alta).getByLabelText('Email'), VISOR.email);
    await userEvent.type(within(alta).getByLabelText('Nombre'), 'Repetido');
    await userEvent.type(within(alta).getByLabelText(/Contraseña inicial/), PASSWORD);
    await userEvent.click(within(alta).getByRole('button', { name: 'Agregar usuario' }));
    expect(await within(alta).findByRole('alert')).toHaveTextContent('Ese email ya está en uso');
  });
});

describe('Mi cuenta (cualquier rol)', () => {
  it('el visor llega desde el Topbar; confirmación distinta no llama a la API', async () => {
    const api = apiAdmin('visor');
    montar(`/?empresa=${A}`);

    await userEvent.click(await screen.findByRole('link', { name: 'Mi cuenta' }));
    const form = await screen.findByRole('form', { name: 'Cambiar contraseña' });
    await userEvent.type(within(form).getByLabelText('Contraseña actual'), 'actual-sintetica');
    await userEvent.type(within(form).getByLabelText(/^Contraseña nueva/), PASSWORD);
    await userEvent.type(within(form).getByLabelText(/Confirma/), `${PASSWORD}-otra`);
    await userEvent.click(within(form).getByRole('button', { name: 'Cambiar contraseña' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent('no coinciden');
    expect(api.contar('POST', '/cuenta/password')).toBe(0);
  });

  it('actual incorrecta (400): muestra el mensaje; correcta: usa la sesión nueva', async () => {
    let respuesta: Response = json(400, {
      statusCode: 400,
      message: 'La contraseña actual no es correcta',
    });
    const nueva = sesion(usuario('visor'), 'token-tras-el-cambio');
    const api = apiAdmin('visor', {
      'POST /cuenta/password': () => respuesta,
      'GET /ventas/resumen': () => json(500, {}),
    });
    montar(`/cuenta?empresa=${A}`);

    const form = await screen.findByRole('form', { name: 'Cambiar contraseña' });
    const llenar = async () => {
      await userEvent.type(within(form).getByLabelText('Contraseña actual'), 'actual-sintetica');
      await userEvent.type(within(form).getByLabelText(/^Contraseña nueva/), PASSWORD);
      await userEvent.type(within(form).getByLabelText(/Confirma/), PASSWORD);
      await userEvent.click(within(form).getByRole('button', { name: 'Cambiar contraseña' }));
    };

    await llenar();
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'La contraseña actual no es correcta',
    );
    for (const campo of within(form).getAllByLabelText(/Contraseña|Confirma/)) {
      expect(campo).toHaveValue('');
    }

    respuesta = json(200, nueva);
    await llenar();
    expect(await within(form).findByRole('status')).toHaveTextContent('Contraseña cambiada');
    expect(api.llamadas.filter((l) => l.ruta === '/cuenta/password').map((l) => l.cuerpo)).toEqual([
      { actual: 'actual-sintetica', nueva: PASSWORD },
      { actual: 'actual-sintetica', nueva: PASSWORD },
    ]);

    // El siguiente request ya sale con el token de la sesión nueva.
    await userEvent.click(screen.getByRole('link', { name: 'Inicio' }));
    await waitFor(() => expect(api.contar('GET', '/ventas/resumen')).toBeGreaterThan(0));
    expect(api.llamadas.find((l) => l.ruta === '/ventas/resumen')?.autorizacion).toBe(
      'Bearer token-tras-el-cambio',
    );
  });
});
