import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { generarDocumento, RUTA_OPENAPI, serializar } from './documento';

// El contrato versionado (`api/openapi.json`) no puede divergir del código: si
// alguien cambia un endpoint o un DTO y no corre `npm run openapi`, esto falla.
/** Todos los `.ts` de `src/` que no son tests. */
function fuentes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) return fuentes(ruta);
    return e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [ruta] : [];
  });
}

describe('Contrato OpenAPI', () => {
  // Swagger registra cada esquema por el NOMBRE de su clase: dos DTO con el mismo nombre en
  // módulos distintos se pisan y el contrato describe uno con los campos del otro (pasó con
  // `PagoDto`, `ContactoDto` y `GuardarSuscripcionDto`). Ninguna clase de un archivo que usa
  // `@nestjs/swagger` puede repetir nombre.
  it('no hay dos clases de DTO con el mismo nombre (Swagger las pisaría)', () => {
    const porNombre = new Map<string, string[]>();
    for (const archivo of fuentes(join(__dirname, '..'))) {
      const texto = readFileSync(archivo, 'utf8');
      if (!texto.includes('@nestjs/swagger')) continue;
      for (const m of texto.matchAll(/^(?:export\s+)?(?:abstract\s+)?class\s+(\w+)/gm)) {
        porNombre.set(m[1], [...(porNombre.get(m[1]) ?? []), archivo]);
      }
    }
    const repetidas = [...porNombre].filter(([, archivos]) => archivos.length > 1);
    expect(repetidas).toEqual([]);
  });

  it('api/openapi.json es exactamente el documento que genera el código', async () => {
    const generado = await generarDocumento();
    // Se compara el JSON parseado (no depende de CRLF/LF del checkout) y además
    // el texto con finales normalizados (atrapa un archivo editado a mano).
    const versionado = readFileSync(RUTA_OPENAPI, 'utf8');
    expect(JSON.parse(versionado)).toEqual(JSON.parse(serializar(generado)));
    expect(versionado.replace(/\r\n/g, '\n')).toBe(serializar(generado));
  });

  it('centro de alertas (F2-224): códigos, roles y dinero como texto en el detalle', async () => {
    const { paths } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/alertas/abiertas']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/alertas/historial']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/alertas/reglas']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/alertas/reglas/{tipo}']?.put)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '503',
    ]);
    expect(paths['/alertas/reglas/{tipo}']?.put?.description).toContain('misma transacción');
    expect(JSON.stringify(paths['/alertas/abiertas'])).toContain('AlertaDto');
  });

  it('reportes por correo (F2-141): baja pública con límite, el resto con token y 404', async () => {
    const { paths } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/cuenta/reportes']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/cuenta/reportes']?.put)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/cuenta/reportes/vista-previa']?.get)).toEqual([
      '200',
      '400',
      '401',
      '404',
    ]);
    expect(codigos(paths['/reportes/baja']?.post)).toEqual(['200', '400', '404', '429']);
    expect(paths['/reportes/baja']?.post?.security).toBeUndefined();
    expect(paths['/cuenta/reportes']?.get?.security).toEqual([{ bearer: [] }]);
  });

  it('notificaciones push (F2-146): todo con token; prueba con límite; baja ajena = 404', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    const base = '/cuenta/notificaciones';
    expect(codigos(paths[base]?.get)).toEqual(['200', '400', '401']);
    expect(codigos(paths[`${base}/preferencias`]?.put)).toEqual(['200', '400', '401']);
    expect(codigos(paths[`${base}/dispositivos`]?.post)).toEqual(['200', '400', '401']);
    expect(codigos(paths[`${base}/dispositivos`]?.delete)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths[`${base}/prueba`]?.post)).toEqual(['200', '400', '401', '429']);
    for (const op of [
      paths[base]?.get,
      paths[`${base}/preferencias`]?.put,
      paths[`${base}/dispositivos`]?.post,
      paths[`${base}/dispositivos`]?.delete,
      paths[`${base}/prueba`]?.post,
    ]) {
      expect(op?.security).toEqual([{ bearer: [] }]);
    }
    const esquemas = JSON.stringify(components?.schemas ?? {});
    expect(esquemas).toContain('"TipoNotificacion"');
    expect(JSON.stringify(components?.schemas?.NotificacionesDto)).toContain('clavePublica');
  });

  it('F2-101: consulta pública del código con 400/404/429 y sin token; vigencia con roles y 404', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    const publica = paths['/facturacion/codigo/{codigo}']?.get;
    expect(codigos(publica)).toEqual(['200', '400', '404', '429']);
    expect(publica?.security).toBeUndefined();
    expect(codigos(paths['/facturacion/vigencia-codigos']?.get)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
    ]);
    expect(codigos(paths['/facturacion/vigencia-codigos']?.put)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '409',
    ]);
    const esquemas = components?.schemas as Record<
      string,
      { properties?: Record<string, { enum?: string[]; nullable?: boolean; description?: string }> }
    >;
    const consulta = esquemas.ConsultaCodigoDto.properties!;
    expect(consulta.estado.enum).toEqual([
      'pendiente',
      // F2-104: la emisión en curso (o que el PAC no confirmó).
      'en_proceso',
      'facturado',
      'en_global',
      'expirado',
      'cancelado',
    ]);
    expect(consulta.ticket.nullable).toBe(true);
    expect(consulta.ticket.description).toContain('SÓLO con `estado = pendiente`');
    // Lo que la consulta pública NUNCA expone: ni folio, ni mesa, ni partidas.
    const texto = JSON.stringify([esquemas.ConsultaCodigoDto, esquemas.TicketCodigoDto]);
    for (const prohibido of ['folio', 'mesa', 'partidas', 'pagos', 'mesero']) {
      expect(texto).not.toContain(`"${prohibido}"`);
    }
  });

  it('F2-108: la factura global es de administradores, con 404 y sus 409/422/502/503', async () => {
    const { paths } = await generarDocumento();
    const codigos = (op?: { responses?: object; security?: unknown }) =>
      Object.keys(op?.responses ?? {}).sort();
    const emitir = paths['/facturacion/global']?.post;
    expect(emitir?.security).toEqual([{ bearer: [] }]);
    expect(codigos(emitir)).toEqual([
      '201',
      '400',
      '401',
      '403',
      '404',
      '409',
      '422',
      '502',
      '503',
    ]);
    for (const ruta of ['/facturacion/global/periodos', '/facturacion/global/periodos/{clave}']) {
      expect(codigos(paths[ruta]?.get)).toEqual(['200', '400', '401', '403', '404']);
    }
    expect(codigos(paths['/facturacion/global/configuracion']?.get)).toEqual([
      '200',
      '401',
      '403',
      '404',
    ]);
    expect(codigos(paths['/facturacion/global/configuracion']?.put)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
    ]);
    // Los tres lectores públicos del código dicen el periodo de la global.
    const esquemas = JSON.stringify((await generarDocumento()).components?.schemas ?? {});
    for (const dto of [
      'ConsultaCodigoDto',
      'ConsultaCodigoPortalDto',
      'CodigoFacturacionTicketDto',
    ]) {
      expect(esquemas).toContain(`"${dto}"`);
    }
    expect(esquemas.match(/"periodoGlobal"/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it('F2-105: la descarga firmada es pública con 404 único y 429; lo demás, con bearer, roles y 404', async () => {
    const { paths } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    const publica = paths['/archivos/{clave}']?.get;
    expect(publica?.security).toBeUndefined();
    expect(codigos(publica)).toEqual(['200', '404', '429']);
    for (const ext of ['xml', 'pdf']) {
      const op = paths[`/facturacion/cfdis/{id}/${ext}`]?.get;
      expect(op?.security).toEqual([{ bearer: [] }]);
      expect(codigos(op)).toEqual(['200', '400', '401', '404']);
    }
    expect(codigos(paths['/facturacion/envios']?.get)).toEqual(['200', '400', '401', '403', '404']);
    const reintento = paths['/facturacion/cfdis/{id}/envios/reintento']?.post;
    expect(codigos(reintento)).toEqual(['200', '400', '401', '403', '404', '409']);
    expect(JSON.stringify(reintento?.responses?.['409'])).toContain('archivos guardados');
    // El 201 del portal ya no dice que las descargas vienen en nulos "hasta F2-105".
    const post = paths['/facturacion/portal/{slug}/facturas']?.post;
    expect(JSON.stringify(post?.responses?.['201'])).not.toContain('hasta F2-105');
    expect(JSON.stringify(post?.responses?.['201'])).toContain('enlaces firmados');
  });

  it('F2-106: el tablero es de cualquier rol (sin 403); la tabla y por-facturar, de admins (403); 404 nunca 403 por alcance', async () => {
    const { paths } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    const tablero = paths['/facturacion/tablero']?.get;
    expect(tablero?.security).toEqual([{ bearer: [] }]);
    expect(codigos(tablero)).toEqual(['200', '400', '401', '404']);
    for (const ruta of ['/facturacion/cfdis', '/facturacion/por-facturar']) {
      const op = paths[ruta]?.get;
      expect(op?.security).toEqual([{ bearer: [] }]);
      expect(codigos(op)).toEqual(['200', '400', '401', '403', '404']);
    }
    // La búsqueda dice que es literal y SÓLO dentro del rango.
    const q = paths['/facturacion/cfdis']?.get?.parameters?.find(
      (x) => 'name' in x && x.name === 'q',
    );
    expect(JSON.stringify(q)).toContain('SÓLO en los CFDI emitidos en el rango');
    expect(JSON.stringify(q)).toContain('sin comodines');
  });

  it('F2-110b: conciliación con el PAC, de admins, con el resumen por tipo', async () => {
    const { paths, components } = await generarDocumento();
    const op = paths['/facturacion/conciliacion']?.post;
    expect(op?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(op?.responses ?? {}).sort()).toEqual(['200', '401', '403']);
    expect(JSON.stringify(op?.responses?.['200'])).toContain('ResumenConciliacionDto');
    expect(JSON.stringify(op?.responses?.['403'])).toContain('visor');
    const esquemas = components?.schemas as Record<
      string,
      { properties?: Record<string, unknown>; required?: string[] }
    >;
    expect(Object.keys(esquemas.ResumenConciliacionDto.properties ?? {})).toEqual([
      'reservas',
      'cancelaciones',
      'sustituciones',
      'archivos',
      'fallidas',
      'requierenRevision',
    ]);
    expect(JSON.stringify(esquemas.ResumenConciliacionDto)).not.toContain('monto');
  });

  it('F2-110: control de folios, sólo admin_global (403 por la ruta), con reporte mensual', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    const estado = paths['/facturacion/folios']?.get;
    const alta = paths['/facturacion/folios/paquetes']?.post;
    const baja = paths['/facturacion/folios/paquetes/{id}']?.delete;
    const configurar = paths['/facturacion/folios/configuracion']?.put;
    const reporte = paths['/facturacion/folios/reporte']?.get;
    for (const op of [estado, alta, baja, configurar, reporte]) {
      expect(op?.security).toEqual([{ bearer: [] }]);
      expect(JSON.stringify(op?.responses?.['403'])).toContain('admin_global');
    }
    expect(codigos(estado)).toEqual(['200', '401', '403']);
    expect(codigos(alta)).toEqual(['201', '400', '401', '403']);
    expect(codigos(baja)).toEqual(['204', '401', '403', '404', '409']);
    expect(codigos(configurar)).toEqual(['200', '400', '401', '403']);
    expect(codigos(reporte)).toEqual(['200', '400', '401', '403']);
    const esquemas = components?.schemas as Record<
      string,
      { properties?: Record<string, { enum?: string[] }>; required?: string[] }
    >;
    expect(esquemas.FoliosDto.properties?.estado?.enum).toEqual([
      'sin_control',
      'ok',
      'bajo',
      'agotado',
    ]);
    expect(esquemas.AltaPaqueteFoliosDto.required).toEqual(['cantidad', 'fechaCompra']);
    expect(Object.keys(esquemas.ConteoMensualDto.properties ?? {})).toEqual([
      'empresaId',
      'empresa',
      'mes',
      'vigentes',
      'cancelados',
      'total',
      'ticket',
      'manual',
      'global',
      'sustitutos',
    ]);
  });

  it('F2-109: cancelar y consultar la cancelación, de admins, con 404 por alcance y sus fallas del PAC', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    const cancelar = paths['/facturacion/cfdis/{id}/cancelar']?.post;
    const consultar = paths['/facturacion/cfdis/{id}/cancelacion/consultar']?.post;
    for (const op of [cancelar, consultar]) expect(op?.security).toEqual([{ bearer: [] }]);
    expect(codigos(cancelar)).toEqual([
      '201',
      '400',
      '401',
      '403',
      '404',
      '409',
      '422',
      '502',
      '503',
    ]);
    expect(codigos(consultar)).toEqual(['200', '400', '401', '403', '404', '409', '502', '503']);
    expect(JSON.stringify(cancelar?.responses?.['201'])).toContain('ResultadoCancelacionDto');
    expect(JSON.stringify(consultar?.responses?.['200'])).toContain('ConsultaCancelacionDto');
    expect(JSON.stringify(cancelar?.responses?.['502'])).toContain('solicitando');
    const esquemas = components?.schemas as Record<
      string,
      { properties?: Record<string, { enum?: string[] }>; required?: string[] }
    >;
    expect(esquemas.CancelarCfdiDto.properties?.motivo?.enum).toEqual(['01', '02', '03', '04']);
    expect(esquemas.CancelarCfdiDto.required).toEqual(['motivo']);
    expect(esquemas.ResultadoCancelacionDto.properties?.estado?.enum).toEqual([
      'cancelado',
      'en_proceso',
    ]);
    expect(Object.keys(esquemas.CfdiFilaDto.properties ?? {})).toContain('cancelacion');
    expect(esquemas.CancelacionFilaDto.properties?.estado?.enum).toEqual([
      'solicitando',
      'en_proceso',
      'rechazada',
      // F2-110b: la que el PAC no registró a tiempo; la conciliación la sigue revisando.
      'sin_confirmar',
    ]);
    expect(Object.keys(esquemas.ResumenPeriodoGlobalDto.properties ?? {})).toContain(
      'globalesCanceladas',
    );
  });

  it('F2-107: factura sin ticket y refacturación, de admins, con 404 por alcance y sus fallas del PAC', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    const manual = paths['/facturacion/cfdis/manual']?.post;
    const refacturar = paths['/facturacion/cfdis/{id}/refacturar']?.post;
    for (const op of [manual, refacturar]) {
      expect(op?.security).toEqual([{ bearer: [] }]);
      expect(codigos(op)).toEqual(['201', '400', '401', '403', '404', '409', '422', '502', '503']);
    }
    expect(JSON.stringify(manual?.responses?.['409'])).toContain('solicitudId');
    expect(JSON.stringify(refacturar?.responses?.['201'])).toContain('ResultadoRefacturacionDto');
    const esquemas = components?.schemas as Record<string, { properties?: object }>;
    // La fila de la tabla distingue el origen y la sustitución.
    expect(Object.keys(esquemas.CfdiFilaDto.properties ?? {})).toEqual(
      expect.arrayContaining([
        'origen',
        'receptor',
        'sustituyeA',
        'sustituidoPor',
        'sustitucionPendiente',
        'motivoCancelacion',
      ]),
    );
    // El total viaja como texto, nunca número.
    expect(JSON.stringify(esquemas.FacturaManualDto.properties)).toContain(
      '"total":{"type":"string"',
    );
    const origen = paths['/facturacion/cfdis']?.get?.parameters?.find(
      (x) => 'name' in x && x.name === 'origen',
    );
    expect(JSON.stringify(origen)).toContain('manual');
  });

  it('F2-103/F2-104: el portal es público y con 429; el POST emite (201) y documenta sus fallas; admin con roles y 404', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    for (const ruta of [
      '/facturacion/catalogos-sat',
      '/facturacion/portal/{slug}',
      '/facturacion/portal/{slug}/logo',
      '/facturacion/portal/{slug}/codigo/{codigo}',
    ]) {
      expect(paths[ruta]?.get?.security).toBeUndefined();
      expect(codigos(paths[ruta]?.get)).toContain('429');
    }
    const post = paths['/facturacion/portal/{slug}/facturas']?.post;
    expect(post?.security).toBeUndefined();
    // F2-104: 422 (no se factura en línea), 502 (el PAC no confirmó: en proceso) y 503.
    expect(codigos(post)).toEqual(['201', '400', '404', '409', '422', '429', '502', '503']);
    // Ya no dice que hoy responde 503: el 201 lo produce la emisión.
    expect(post?.description).not.toContain('HOY RESPONDE 503');
    expect(JSON.stringify(post?.responses?.['201'])).not.toContain('Hoy ningún camino lo produce');
    expect(post?.description).toContain('candado por código');
    expect(JSON.stringify(post?.responses?.['502'])).toContain('no se debe volver a pedir');
    expect(codigos(paths['/facturacion/portales']?.get)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
    ]);
    expect(codigos(paths['/facturacion/portales/{sucursalId}']?.put)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '409',
    ]);
    expect(paths['/facturacion/portales']?.get?.security).toEqual([{ bearer: [] }]);
    // Lo público del portal NUNCA expone folio, mesa, mesero, partidas, pagos ni ids.
    const esquemas = components?.schemas as Record<string, object>;
    const texto = JSON.stringify([
      esquemas.PortalPublicoDto,
      esquemas.ConsultaCodigoPortalDto,
      esquemas.TicketPortalDto,
      esquemas.DesgloseTicketDto,
    ]);
    for (const prohibido of [
      'folio',
      'mesa',
      'partidas',
      'pagos',
      'mesero',
      'empresaId',
      'sucursalId',
      'chequeId',
    ]) {
      expect(texto).not.toContain(`"${prohibido}"`);
    }
  });

  it('catálogos espejo (F2-230): agente con API key y reintentos claros; panel con 404 y roles', async () => {
    const { paths } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/ingesta/catalogos']?.post)).toEqual([
      '200',
      '400',
      '401',
      '429',
      '500',
      '503',
    ]);
    expect(codigos(paths['/ingesta/catalogos/cierre']?.post)).toEqual([
      '200',
      '400',
      '401',
      '409',
      '429',
      '500',
      '503',
    ]);
    expect(codigos(paths['/ingesta/catalogos/solicitud']?.get)).toEqual(['200', '401', '429']);
    expect(paths['/ingesta/catalogos']?.post?.security).toEqual([{ agente: [] }]);
    expect(paths['/ingesta/catalogos']?.post?.description).toContain('no intercala');
    for (const c of ['grupos', 'productos', 'meseros', 'clientes', 'areas', 'canales']) {
      expect(codigos(paths[`/catalogos/${c}`]?.get)).toEqual(['200', '400', '401', '404']);
    }
    expect(codigos(paths['/catalogos/productos/{id}/metadata']?.put)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
    ]);
    expect(codigos(paths['/catalogos/sincronizacion/forzar']?.post)).toEqual([
      '202',
      '400',
      '401',
      '403',
      '404',
    ]);
    expect(JSON.stringify(paths['/catalogos/productos'])).toContain('PaginaProductosDto');
  });

  it('documenta el orquestador de menú y el precio del contrato de catálogos (F2-145)', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    for (const r of ['/catalogos/menu', '/catalogos/sin-catalogo']) {
      expect(codigos(paths[r]?.get)).toEqual(['200', '400', '401', '404']);
    }
    const parametros = (paths['/catalogos/sin-catalogo']?.get?.parameters ?? []).map(
      (p) => (p as { name: string }).name,
    );
    expect(parametros.sort()).toEqual(['desde', 'empresaId', 'hasta', 'sucursalId']);
    const esquemas = doc.components?.schemas as Record<string, { properties?: object }>;
    expect(Object.keys(esquemas.RegistroProductoDto.properties ?? {})).toContain('precio');
    expect(Object.keys(esquemas.FilaProductoDto.properties ?? {})).toContain('precio');
    expect(Object.keys(esquemas.ProductoMenuDto.properties ?? {})).toContain('discrepancia');
  });

  it('documenta el rendimiento por mesero y el tiempo de mesa de Análisis (F2-231)', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const op = paths['/catalogos/meseros/rendimiento']?.get;
    expect(Object.keys(op?.responses ?? {}).sort()).toEqual(['200', '400', '401', '404']);
    const parametros = (op?.parameters ?? []).map((p) => (p as { name: string }).name);
    expect(parametros.sort()).toEqual(['desde', 'empresaId', 'hasta', 'sucursalId']);
    expect(JSON.stringify(op?.responses?.['200'])).toContain('RendimientoMeserosDto');
    const esquemas = doc.components?.schemas as Record<string, { properties?: object }>;
    expect(Object.keys(esquemas.FilaRendimientoMeseroDto.properties ?? {})).toEqual(
      expect.arrayContaining(['cruce', 'catalogo', 'descuentos', 'cancelados', 'posicion']),
    );
    const mesero = Object.keys(esquemas.VentaMeseroDto.properties ?? {});
    expect(mesero).toEqual(expect.arrayContaining(['minutosPromedio', 'cuentasConDuracion']));
    // Los segundos exactos son internos: no son parte del contrato.
    expect(mesero).not.toContain('segundos');
  });

  it('documenta Clientes, el filtro de Tickets por cliente y el cliente de la cuenta (F2-232)', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const nombres = (op?: { parameters?: unknown[] }) =>
      (op?.parameters ?? []).map((p) => (p as { name: string }).name).sort();
    const resumen = paths['/catalogos/clientes/resumen']?.get;
    expect(Object.keys(resumen?.responses ?? {}).sort()).toEqual(['200', '400', '401', '404']);
    expect(nombres(resumen)).toEqual(
      ['contacto', 'desde', 'empresaId', 'hasta', 'pagina', 'porPagina', 'q', 'sucursalId'].sort(),
    );
    const ficha = paths['/catalogos/clientes/{id}/ficha']?.get;
    expect(Object.keys(ficha?.responses ?? {}).sort()).toEqual(['200', '400', '401', '404']);
    expect(nombres(ficha)).toEqual(['desde', 'empresaId', 'hasta', 'id']);
    expect(nombres(paths['/ventas/tickets']?.get)).toContain('clienteId');
    const esquemas = doc.components?.schemas as Record<string, { properties?: object }>;
    expect(Object.keys(esquemas.DatosChequeDto.properties ?? {})).toContain('clienteOrigenSrId');
    expect(Object.keys(esquemas.FilaResumenClienteDto.properties ?? {})).toEqual(
      expect.arrayContaining(['cruce', 'visitas', 'ticketPromedio', 'canceladas', 'telefono']),
    );
    expect(Object.keys(esquemas.FichaClienteDto.properties ?? {})).toEqual([
      'cliente',
      // F2-100: el receptor frecuente de la misma empresa con el mismo RFC.
      'receptor',
      'periodo',
      'productos',
    ]);
  });

  it('documenta Áreas y canales: venta por área, el mapeo y el área de la cuenta (F2-233)', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const nombres = (op?: { parameters?: unknown[] }) =>
      (op?.parameters ?? []).map((p) => (p as { name: string }).name).sort();
    const porArea = paths['/ventas/por-area']?.get;
    expect(Object.keys(porArea?.responses ?? {}).sort()).toEqual(['200', '400', '401', '404']);
    const mapeo = paths['/catalogos/areas/mapeo']?.get;
    expect(nombres(mapeo)).toEqual(['empresaId', 'sucursalId']);
    const asignar = paths['/catalogos/areas/{id}/canal']?.put;
    expect(Object.keys(asignar?.responses ?? {}).sort()).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
    ]);
    const esquemas = doc.components?.schemas as Record<
      string,
      {
        properties?: Record<string, { $ref?: string; allOf?: unknown[]; enum?: string[] }>;
        enum?: string[];
      }
    >;
    expect(Object.keys(esquemas.DatosChequeDto.properties ?? {})).toContain('areaOrigenSrId');
    expect(Object.keys(esquemas.VentaPorAreaDto.properties ?? {})).toEqual([
      'venta',
      'cuentas',
      'areas',
      'sinArea',
      'canales',
      'sinCanal',
      'catalogo',
    ]);
    expect(esquemas.CanalNegocio.enum).toEqual([
      'comedor',
      'mostrador',
      'domicilio',
      'plataformas',
    ]);
    expect(Object.keys(esquemas.AsignarCanalAreaDto.properties ?? {})).toEqual([
      'empresaId',
      'canal',
    ]);
  });

  it('F2-120: el contrato de catálogos incluye los cinco de inventario y el registro del insumo', async () => {
    const doc = await generarDocumento();
    const esquemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, unknown>; enum?: string[] }
    >;
    expect(esquemas.CatalogoSr.enum).toEqual([
      'grupos',
      'productos',
      'meseros',
      'clientes',
      'areas',
      'canales',
      'unidades',
      'grupos_insumo',
      'insumos',
      'almacenes',
      'proveedores',
    ]);
    expect(Object.keys(esquemas.RegistroInsumoDto.properties ?? {})).toEqual([
      'origenSrId',
      'clave',
      'nombre',
      'activoPos',
      'grupoOrigenSrId',
      'unidadOrigenSrId',
    ]);
    expect(Object.keys(esquemas.FilaInsumoDto.properties ?? {})).toEqual(
      expect.arrayContaining(['grupoOrigenSrId', 'grupo', 'unidadOrigenSrId', 'unidad']),
    );
  });

  it('F2-121: contrato de existencias (foto por almacén), vista y límites; bajo_minimo', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const codigos = (op: { responses?: object } | undefined) =>
      Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/ingesta/existencias']?.post)).toEqual([
      '200',
      '400',
      '401',
      '429',
      '500',
      '503',
    ]);
    expect(codigos(paths['/inventario/existencias']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/inventario/existencias/limites']?.put)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
    ]);
    const esquemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, unknown>; enum?: string[] }
    >;
    expect(Object.keys(esquemas.FotoExistenciasDto.properties ?? {})).toEqual([
      'almacenOrigenSrId',
      'capturadoAt',
      'registros',
    ]);
    expect(Object.keys(esquemas.RegistroExistenciaDto.properties ?? {})).toEqual([
      'insumoOrigenSrId',
      'cantidad',
      'costoPromedio',
    ]);
    expect(Object.keys(esquemas.ResultadoExistenciasDto.properties ?? {})).toEqual(
      expect.arrayContaining([
        'aplicado',
        'borrados',
        'conservados',
        'ausentesConservados',
        'rechazados',
      ]),
    );
    expect(esquemas.EstadoExistencia.enum).toEqual([
      'sin_existencia',
      'bajo_minimo',
      'sobre_maximo',
      'ok',
      'sin_limites',
      'sin_lectura',
    ]);
    expect(esquemas.TipoAlerta?.enum ?? []).toContain('bajo_minimo');
  });

  it('F2-122: contrato de movimientos (lote de pólizas), línea de tiempo, detalle y kardex', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const codigos = (op: { responses?: object } | undefined) =>
      Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/ingesta/movimientos']?.post)).toEqual([
      '200',
      '400',
      '401',
      '429',
      '500',
      '503',
    ]);
    for (const ruta of [
      '/inventario/movimientos',
      '/inventario/polizas/{id}',
      '/inventario/kardex',
    ]) {
      expect([ruta, codigos(paths[ruta]?.get)]).toEqual([ruta, ['200', '400', '401', '404']]);
    }
    const esquemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, unknown>; enum?: string[] }
    >;
    expect(Object.keys(esquemas.LoteMovimientosDto.properties ?? {})).toEqual([
      'leidoAt',
      'polizas',
    ]);
    expect(Object.keys(esquemas.PolizaMovimientosDto.properties ?? {})).toEqual([
      'origenSrId',
      'folio',
      'tipo',
      'tipoSr',
      'almacenOrigenSrId',
      'fecha',
      'referencia',
      'cancelada',
      'partidas',
    ]);
    expect(Object.keys(esquemas.PartidaMovimientoDto.properties ?? {})).toEqual([
      'insumoOrigenSrId',
      'cantidad',
      'costoUnitario',
    ]);
    expect(Object.keys(esquemas.ResultadoMovimientosDto.properties ?? {})).toEqual([
      'recibidas',
      'creadas',
      'actualizadas',
      'sinCambios',
      'obsoletas',
      'rechazadas',
    ]);
    expect(esquemas.TipoPolizaInventario.enum).toEqual([
      'inicial',
      'compra',
      'consumo',
      'merma',
      'traspaso_salida',
      'traspaso_entrada',
      'ajuste',
      'otro',
    ]);
    expect(Object.keys(esquemas.KardexDto.properties ?? {})).toEqual(
      expect.arrayContaining([
        'saldoInicial',
        'saldoFinal',
        'corteExistencia',
        'saldoAlCorte',
        'cuadra',
      ]),
    );
  });

  it('F2-123: contrato de conteos físicos, y el agente no alcanza ninguna de sus rutas', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const codigos = (op: { responses?: object } | undefined) =>
      Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/inventario/conteos']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/inventario/conteos']?.post)).toEqual([
      '201',
      '400',
      '401',
      '403',
      '404',
      '409',
      '503',
    ]);
    expect(codigos(paths['/inventario/conteos/{id}']?.get)).toEqual(['200', '400', '401', '404']);
    for (const op of [
      paths['/inventario/conteos/{id}/partidas']?.put,
      paths['/inventario/conteos/{id}/cerrar']?.post,
      paths['/inventario/conteos/{id}/cancelar']?.post,
    ]) {
      expect(codigos(op)).toEqual(['200', '400', '401', '403', '404', '409', '503']);
    }
    // El agente (API key `agente`) sólo tiene `/agente/yo`, las `/ingesta/*` y las dos del
    // auto-update (F2-143: el canal y el reporte): ninguna ruta de conteos, así que nada de un
    // conteo le puede llegar como orden de escribir en SR.
    const conKeyDeAgente = Object.entries(paths).flatMap(([ruta, ops]) =>
      Object.values(ops as Record<string, { security?: Array<Record<string, unknown>> }>).some(
        (op) => (op.security ?? []).some((s) => 'agente' in s),
      )
        ? [ruta]
        : [],
    );
    expect(conKeyDeAgente.length).toBeGreaterThan(0);
    for (const ruta of conKeyDeAgente) {
      const permitida =
        ['/agente/yo', '/agente/version', '/agente/actualizacion'].includes(ruta) ||
        ruta.startsWith('/ingesta/');
      expect([ruta, permitida]).toEqual([ruta, true]);
    }
    expect(conKeyDeAgente.some((r) => r.includes('conteo'))).toBe(false);
    const esquemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, unknown>; enum?: string[] }
    >;
    expect(esquemas.EstadoConteo.enum).toEqual(['en_captura', 'cerrado', 'cancelado']);
    expect(esquemas.EstadoRenglonConteo.enum).toEqual([
      'con_diferencia',
      'cuadra',
      'sin_contar',
      'sin_teorico',
    ]);
    expect(Object.keys(esquemas.CapturaConteoDto.properties ?? {})).toEqual([
      'insumoOrigenSrId',
      'contado',
    ]);
    expect(Object.keys(esquemas.TotalesConteoDto.properties ?? {})).toEqual([
      'articulos',
      'contados',
      'sinContar',
      'sinTeorico',
      'conDiferencia',
      'sinValuar',
      'faltante',
      'sobrante',
      'neto',
    ]);
  });

  it('F2-125: contrato de recetas (lote), lista de recetas y consumo teórico', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const codigos = (op: { responses?: object } | undefined) =>
      Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/ingesta/recetas']?.post)).toEqual([
      '200',
      '400',
      '401',
      '429',
      '500',
      '503',
    ]);
    for (const ruta of ['/inventario/recetas', '/inventario/consumo-teorico']) {
      expect([ruta, codigos(paths[ruta]?.get)]).toEqual([ruta, ['200', '400', '401', '404']]);
    }
    const esquemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, { enum?: string[]; pattern?: string }>; required?: string[] }
    >;
    // El lote no lleva tenant: sale de la API key.
    expect(Object.keys(esquemas.LoteRecetasDto.properties ?? {}).sort()).toEqual([
      'leidoAt',
      'recetas',
    ]);
    expect(Object.keys(esquemas.RecetaDto.properties ?? {}).sort()).toEqual([
      'productoOrigenSrId',
      'renglones',
    ]);
    expect(esquemas.RenglonRecetaDto.properties?.cantidad?.pattern).toBe(
      String.raw`^\d{1,8}(\.\d{1,4})?$`,
    );
    expect(esquemas.VendidoAparteDto.properties?.motivo?.enum).toEqual([
      'sin_receta',
      'sin_catalogo',
      'ambiguo',
    ]);
    for (const campo of ['real', 'consumo', 'merma', 'ajuste', 'variacion', 'porcentaje']) {
      expect(esquemas.FilaConsumoDto.required).toContain(campo);
    }
  });

  it('F2-127: proyecciones con horizonte acotado, estados y avisos como enum', async () => {
    const doc = await generarDocumento();
    const op = doc.paths['/inventario/proyecciones']?.get;
    expect(Object.keys(op?.responses ?? {}).sort()).toEqual(['200', '400', '401', '404']);
    const horizonte = (op?.parameters as Array<{ name: string; schema?: object }>).find(
      (p) => p.name === 'horizonte',
    );
    expect(horizonte?.schema).toMatchObject({ minimum: 1, maximum: 28, default: 7 });
    const esquemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, { enum?: string[]; items?: { enum?: string[] } }> }
    >;
    const fila = esquemas.FilaProyeccionDto.properties ?? {};
    expect(fila.estado.enum).toEqual(['calculada', 'sin_historial']);
    expect(fila.avisos.items?.enum).toEqual([
      'sin_foto',
      'fuera_de_foto',
      'foto_atrasada',
      'sin_minimo',
    ]);
    expect(Object.keys(esquemas.ProyeccionesDto.properties ?? {}).sort()).toEqual([
      'filas',
      'horizonte',
      'kpis',
      'pesos',
      'sucursales',
    ]);
  });

  it('F2-100: datos fiscales con 403 sólo por rol, 404 fuera de alcance, y ninguna respuesta con el CSD', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/facturacion/perfil-fiscal']?.get)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
    ]);
    expect(codigos(paths['/facturacion/perfil-fiscal']?.put)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '409',
    ]);
    expect(codigos(paths['/facturacion/perfil-fiscal/csd']?.post)).toEqual([
      '200',
      '400',
      '401',
      '403',
      '404',
      '409',
      '503',
    ]);
    const esquemas = components?.schemas as Record<
      string,
      { properties?: Record<string, { format?: string }> }
    >;
    expect(esquemas.CargarCsdDto.properties?.llavePrivada?.format).toBe('byte');
    expect(esquemas.CargarCsdDto.properties?.contrasena?.format).toBe('password');
    // Ninguna RESPUESTA lleva archivos ni contraseña: sólo metadata.
    for (const dto of [
      'RespuestaPerfilFiscalDto',
      'PerfilFiscalDto',
      'CsdDto',
      'GuardarPerfilRespuestaDto',
    ]) {
      const texto = JSON.stringify(esquemas[dto]);
      for (const prohibido of ['llavePrivada', 'contrasena', 'certificado"']) {
        expect(texto).not.toContain(prohibido);
      }
    }
  });

  it('F2-126: compras (lote del agente), gastos con 403 sólo por rol, estado de resultados', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const codigos = (op: { responses?: object } | undefined) =>
      Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/ingesta/compras']?.post)).toEqual([
      '200',
      '400',
      '401',
      '429',
      '500',
      '503',
    ]);
    for (const ruta of [
      '/finanzas/compras',
      '/finanzas/compras/{id}',
      '/finanzas/categorias-gasto',
      '/finanzas/gastos',
      '/finanzas/estado-resultados',
    ]) {
      expect([ruta, codigos(paths[ruta]?.get)]).toEqual([ruta, ['200', '400', '401', '404']]);
    }
    // Escribir gastos: 403 SÓLO por rol (visor); lo ajeno es 404.
    expect(codigos(paths['/finanzas/gastos']?.post)).toEqual(['201', '400', '401', '403', '404']);
    expect(codigos(paths['/finanzas/gastos/{id}']?.patch)).toEqual([
      '204',
      '400',
      '401',
      '403',
      '404',
      '409',
    ]);
    expect(codigos(paths['/finanzas/gastos/{id}/anular']?.post)).toEqual([
      '204',
      '400',
      '401',
      '403',
      '404',
      '409',
    ]);
    const esquemas = doc.components?.schemas as Record<
      string,
      {
        properties?: Record<string, { enum?: string[]; pattern?: string; nullable?: boolean }>;
        required?: string[];
      }
    >;
    // El lote no lleva tenant: sale de la API key.
    expect(Object.keys(esquemas.LoteComprasDto.properties ?? {}).sort()).toEqual([
      'compras',
      'leidoAt',
    ]);
    expect(Object.keys(esquemas.CompraDto.properties ?? {}).sort()).toEqual([
      'almacenOrigenSrId',
      'cancelada',
      'fecha',
      'folio',
      'origenSrId',
      'partidas',
      'proveedorOrigenSrId',
    ]);
    expect(esquemas.CrearGastoDto.properties?.monto?.pattern).toBe(
      String.raw`^\d{1,10}(\.\d{1,2})?$`,
    );
    // Lo que no se puede afirmar viaja nulo, nunca 0.
    for (const campo of ['utilidadBruta', 'utilidadOperacion', 'margenBruto', 'margenOperacion']) {
      expect(esquemas.EstadoResultadosTotalDto.properties?.[campo]?.nullable).toBe(true);
    }
    expect(esquemas.CostoVendidoDto.properties?.importe?.nullable).toBe(true);
    expect(esquemas.EstadoResultadosSucursalDto.properties?.motivo?.enum).toEqual([
      'sin_catalogo_productos',
      'sin_recetas',
    ]);
  });

  it('F2-124: contrato de traspasos; el agente no alcanza ninguna de sus rutas; alerta en horas', async () => {
    const doc = await generarDocumento();
    const { paths } = doc;
    const codigos = (op: { responses?: object } | undefined) =>
      Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/inventario/traspasos']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/inventario/traspasos/sr']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/inventario/traspasos/{id}']?.get)).toEqual(['200', '400', '401', '404']);
    expect(codigos(paths['/inventario/traspasos']?.post)).toEqual([
      '201',
      '400',
      '401',
      '403',
      '404',
      '503',
    ]);
    for (const op of [
      paths['/inventario/traspasos/{id}/recibir']?.post,
      paths['/inventario/traspasos/{id}/cancelar']?.post,
    ]) {
      expect(codigos(op)).toEqual(['200', '400', '401', '403', '404', '409', '503']);
    }
    const conKeyDeAgente = Object.entries(paths).flatMap(([ruta, ops]) =>
      Object.values(ops as Record<string, { security?: Array<Record<string, unknown>> }>).some(
        (op) => (op.security ?? []).some((s) => 'agente' in s),
      )
        ? [ruta]
        : [],
    );
    expect(conKeyDeAgente.some((r) => r.includes('traspaso'))).toBe(false);
    const esquemas = doc.components?.schemas as Record<
      string,
      { properties?: Record<string, { enum?: string[] }>; enum?: string[] }
    >;
    expect(esquemas.EstadoTraspaso.enum).toEqual(['enviado', 'recibido', 'cancelado']);
    expect(esquemas.EstadoConciliacionTraspaso.enum).toEqual([
      'conciliado',
      'pendiente_sr',
      'en_alerta',
      'cancelado',
    ]);
    expect(Object.keys(esquemas.EnviarTraspasoDto.properties ?? {})).toEqual([
      'empresaId',
      'sucursalOrigenId',
      'almacenOrigenSrId',
      'sucursalDestinoId',
      'almacenDestinoSrId',
      'nota',
      'partidas',
    ]);
    expect(Object.keys(esquemas.RenglonNuevoDto.properties ?? {})).toEqual([
      'insumoOrigenSrId',
      'cantidad',
    ]);
    expect(Object.keys(esquemas.PartidaTraspasoDto.properties ?? {})).toEqual(
      expect.arrayContaining(['cantidad', 'costoUnitario', 'importe', 'salida', 'entrada']),
    );
    expect(esquemas.TipoAlerta?.enum ?? []).toContain('traspaso_sin_conciliar');
    expect(esquemas.ReglaAlertaDto?.properties?.unidad?.enum).toEqual([
      'minutos',
      'porcentaje',
      'horas',
    ]);
  });

  it('documenta todos los endpoints (auth, agentes, ingesta, lectura y administración)', async () => {
    const { paths } = await generarDocumento();
    expect(Object.keys(paths).sort()).toEqual(
      [
        '/agente/actualizacion',
        '/agente/binario/{version}',
        // Instalador de un clic: el canje público del código de enlace.
        '/agente/enlace',
        '/agente/version',
        '/agente/versiones',
        '/agente/versiones/{version}/retirar',
        '/agente/yo',
        '/agentes/estado',
        // F2-105: descarga pública de XML/PDF por enlace firmado.
        '/archivos/{clave}',
        // F2-120: catálogos de inventario.
        '/catalogos/almacenes',
        '/catalogos/grupos-insumo',
        '/catalogos/insumos',
        '/catalogos/proveedores',
        '/catalogos/unidades',
        '/catalogos/areas',
        '/catalogos/areas/mapeo',
        '/catalogos/areas/{id}/canal',
        '/catalogos/canales',
        '/catalogos/clientes',
        '/catalogos/clientes/resumen',
        '/catalogos/clientes/{id}/ficha',
        '/catalogos/grupos',
        '/catalogos/menu',
        '/catalogos/meseros',
        '/catalogos/meseros/rendimiento',
        '/catalogos/productos',
        '/catalogos/productos/{id}',
        '/catalogos/productos/{id}/metadata',
        '/catalogos/sincronizacion',
        '/catalogos/sincronizacion/forzar',
        '/catalogos/sin-catalogo',
        '/alertas/abiertas',
        '/alertas/historial',
        '/alertas/reglas',
        '/alertas/reglas/{tipo}',
        '/auth/login',
        '/auth/logout',
        '/auth/me',
        '/auth/refresh',
        '/cuenta/notificaciones',
        '/cuenta/notificaciones/dispositivos',
        '/cuenta/notificaciones/preferencias',
        '/cuenta/notificaciones/prueba',
        // Membresías: el estado de la membresía propia (aviso de pago pendiente).
        '/cuenta/membresia',
        '/cuenta/password',
        '/cuenta/reportes',
        '/cuenta/reportes/vista-previa',
        '/reportes/baja',
        '/empresas',
        '/empresas/{id}',
        // F2-147: alta guiada, lista de arranque y el contacto público de la landing.
        '/empresas/alta-guiada',
        '/empresas/{id}/arranque',
        '/publico/contacto',
        // F2-100: datos fiscales, carga del CSD y catálogo de regímenes.
        '/facturacion/perfil-fiscal',
        '/facturacion/perfil-fiscal/csd',
        '/facturacion/regimenes-fiscales',
        // F2-101: consulta pública del código de facturación y vigencia por empresa.
        '/facturacion/codigo/{codigo}',
        '/facturacion/vigencia-codigos',
        // F2-103: portal público de autofactura y su configuración por sucursal.
        '/facturacion/catalogos-sat',
        '/facturacion/portal/{slug}',
        '/facturacion/portal/{slug}/logo',
        '/facturacion/portal/{slug}/codigo/{codigo}',
        '/facturacion/portal/{slug}/facturas',
        '/facturacion/portales',
        '/facturacion/portales/{sucursalId}',
        '/facturacion/portales/{sucursalId}/logo',
        // F2-105: entrega de facturas (descargas autenticadas, envíos y su reintento).
        '/facturacion/cfdis/{id}/envios/reintento',
        '/facturacion/cfdis/{id}/pdf',
        '/facturacion/cfdis/{id}/xml',
        '/facturacion/envios',
        '/facturacion/global',
        '/facturacion/global/configuracion',
        '/facturacion/global/periodos',
        '/facturacion/global/periodos/{clave}',
        // F2-106: tablero de facturación (resumen, tabla de CFDI y cuentas por facturar).
        '/facturacion/cfdis',
        '/facturacion/por-facturar',
        '/facturacion/tablero',
        // F2-107: factura sin ticket y refacturación.
        '/facturacion/cfdis/manual',
        '/facturacion/cfdis/{id}/refacturar',
        // F2-109: cancelación de CFDI y la consulta de su solicitud.
        '/facturacion/cfdis/{id}/cancelar',
        '/facturacion/cfdis/{id}/cancelacion/consultar',
        // F2-110: control de folios del PAC (sólo admin_global).
        '/facturacion/folios',
        '/facturacion/folios/configuracion',
        '/facturacion/folios/paquetes',
        '/facturacion/folios/paquetes/{id}',
        '/facturacion/folios/reporte',
        // F2-110b: conciliación con el PAC a pedido.
        '/facturacion/conciliacion',
        // F1-002: la señal de vida (API + base) del healthcheck y de UptimeRobot.
        '/health',
        '/ingesta/catalogos',
        '/ingesta/catalogos/cierre',
        '/ingesta/catalogos/solicitud',
        '/ingesta/eventos',
        // F2-121: existencias (ingesta del agente y vista del panel).
        '/ingesta/existencias',
        '/inventario/existencias',
        '/inventario/existencias/limites',
        // F2-122: movimientos, pólizas y kardex.
        '/ingesta/movimientos',
        '/inventario/movimientos',
        '/inventario/polizas/{id}',
        '/inventario/kardex',
        // F2-123: conteos físicos (dato propio del panel).
        '/inventario/conteos',
        '/inventario/conteos/{id}',
        '/inventario/conteos/{id}/partidas',
        '/inventario/conteos/{id}/cerrar',
        '/inventario/conteos/{id}/cancelar',
        // F2-124: traspasos del panel y los leídos de SR.
        '/inventario/traspasos',
        '/inventario/traspasos/sr',
        '/inventario/traspasos/{id}',
        '/inventario/traspasos/{id}/recibir',
        '/inventario/traspasos/{id}/cancelar',
        // F2-125: recetas (ingesta del agente) y consumo teórico.
        '/ingesta/recetas',
        '/integraciones/cuentanos/cuentas',
        '/inventario/recetas',
        '/inventario/consumo-teorico',
        // F2-126: compras (ingesta del agente y lectura), gastos (dato propio) y utilidad.
        '/ingesta/compras',
        '/finanzas/compras',
        '/finanzas/compras/{id}',
        '/finanzas/categorias-gasto',
        '/finanzas/categorias-gasto/{id}',
        '/finanzas/gastos',
        '/finanzas/gastos/{id}',
        '/finanzas/gastos/{id}/anular',
        '/finanzas/estado-resultados',
        // F2-127: proyección de demanda y sugerido de compra.
        '/inventario/proyecciones',
        '/mesas/abiertas',
        // MVP de cortes: turnos de SR y lo cobrado en cada uno.
        '/cortes',
        '/cortes/en-curso',
        '/cortes/{id}',
        // Membresías: el panel de plataforma (sólo admin_global; otro rol = 404).
        '/plataforma/administradores',
        '/plataforma/administradores/buscar-cuenta',
        '/plataforma/administradores/convertir',
        '/plataforma/administradores/{id}',
        '/plataforma/ajustes',
        '/plataforma/bitacora',
        '/plataforma/clientes',
        '/plataforma/clientes/{id}',
        '/plataforma/clientes/{id}/estado',
        '/plataforma/clientes/{id}/pagos',
        '/plataforma/clientes/{id}/suscripcion',
        '/plataforma/metricas',
        '/plataforma/pagos',
        '/plataforma/pagos/{id}/anular',
        '/plataforma/planes',
        '/plataforma/planes/{id}',
        '/sucursales',
        '/sucursales/{id}',
        '/sucursales/{id}/actualizacion-automatica',
        '/sucursales/{id}/api-key',
        '/sucursales/{id}/codigo-enlace',
        '/sucursales/{id}/cuentanos',
        '/sucursales/{id}/cuentanos/llave',
        '/sistema',
        '/ventas/comparativo-sucursales',
        '/ventas/formas-pago',
        '/ventas/formas-pago/textos',
        '/ventas/hora-dia',
        // MVP: meseros en tiempo real.
        '/ventas/meseros-en-vivo',
        '/ventas/por-area',
        '/ventas/por-dia',
        '/ventas/por-hora',
        '/ventas/por-mesa',
        '/ventas/por-mesero',
        '/ventas/por-producto',
        '/ventas/resumen',
        '/ventas/tickets',
        '/ventas/top-productos',
        '/usuarios',
        '/usuarios/{id}',
        '/usuarios/{id}/password',
      ].sort(),
    );
    expect(paths['/auth/login']?.post?.responses).toHaveProperty('429');
    expect(paths['/auth/me']?.get?.security).toEqual([{ bearer: [] }]);
    // F1-093: público (lo identifica la cookie), 204 idempotente y con rate limit.
    expect(Object.keys(paths['/auth/logout']?.post?.responses ?? {}).sort()).toEqual([
      '204',
      '429',
    ]);
    expect(paths['/auth/logout']?.post?.security).toEqual([{ monitor_refresh: [] }]);
  });

  it('cortes y meseros en vivo (MVP): Bearer, 400/401/404 y el evento turno sin tenant', async () => {
    const { paths, components } = await generarDocumento();
    const codigos = (op?: { responses?: object }) => Object.keys(op?.responses ?? {}).sort();
    for (const ruta of ['/cortes', '/cortes/en-curso', '/cortes/{id}', '/ventas/meseros-en-vivo']) {
      expect(paths[ruta]?.get?.security).toEqual([{ bearer: [] }]);
      expect(codigos(paths[ruta]?.get)).toEqual(['200', '400', '401', '404']);
    }
    const nombres = (ruta: string) =>
      (paths[ruta]?.get?.parameters ?? []).map((p) => ('name' in p ? p.name : '')).sort();
    expect(nombres('/cortes')).toEqual(['desde', 'empresaId', 'hasta', 'sucursalId']);
    expect(nombres('/cortes/en-curso')).toEqual(['empresaId', 'sucursalId']);
    expect(nombres('/ventas/meseros-en-vivo')).toEqual(['dia', 'empresaId', 'sucursalId']);
    const esquemas = components?.schemas ?? {};
    expect(esquemas).toHaveProperty('EventoTurnoDto');
    const turno = JSON.stringify(esquemas.DatosTurnoDto);
    expect(turno).not.toContain('sucursalId');
    expect(turno).not.toContain('empresaId');
    expect(JSON.stringify(esquemas.DatosChequeDto)).toContain('turnoSr');
    expect(JSON.stringify(esquemas.DetalleCorteDto)).toContain('cuadre');
  });

  it('documenta la administración (F1-060): 404 por alcance, 403 sólo por rol, y el cambio propio', async () => {
    const { paths } = await generarDocumento();
    const codigos = (op: { responses?: object } | undefined) =>
      Object.keys(op?.responses ?? {}).sort();
    expect(codigos(paths['/empresas']?.post)).toEqual(['201', '400', '401', '403']);
    expect(codigos(paths['/empresas/{id}']?.patch)).toEqual(['200', '400', '401', '403', '404']);
    // Membresías: 409 por el límite de sucursales del plan (alta y reactivación).
    expect(codigos(paths['/sucursales']?.post)).toEqual(['201', '400', '401', '403', '404', '409']);
    expect(codigos(paths['/sucursales/{id}']?.patch)).toEqual(['200', '400', '401', '403', '404', '409']);
    expect(codigos(paths['/usuarios']?.get)).toEqual(['200', '400', '401', '403', '404']);
    expect(codigos(paths['/usuarios']?.post)).toEqual(['201', '400', '401', '403', '404', '409']);
    expect(codigos(paths['/usuarios/{id}']?.patch)).toEqual(['200', '400', '401', '403', '404']);
    expect(codigos(paths['/usuarios/{id}/password']?.post)).toEqual([
      '204',
      '400',
      '401',
      '403',
      '404',
      '429', // F2-203: throttle `reset`, 10/min por IP.
    ]);
    expect(codigos(paths['/cuenta/password']?.post)).toEqual(['200', '400', '401', '429']);
    for (const op of [paths['/usuarios']?.post, paths['/cuenta/password']?.post]) {
      expect(op?.security).toEqual([{ bearer: [] }]);
    }
  });

  it('documenta la auth de agentes (F1-012): la rotación con bearer y /agente/yo con X-Api-Key', async () => {
    const { paths, components } = await generarDocumento();
    expect(Object.keys(paths)).toEqual(
      expect.arrayContaining(['/sucursales/{id}/api-key', '/agente/yo']),
    );
    const rotar = paths['/sucursales/{id}/api-key']?.post;
    expect(rotar?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(rotar?.responses ?? {}).sort()).toEqual(['201', '400', '401', '403', '404']);
    const yo = paths['/agente/yo']?.get;
    expect(yo?.security).toEqual([{ agente: [] }]);
    expect(Object.keys(yo?.responses ?? {}).sort()).toEqual(['200', '401', '429']);
    expect(components?.securitySchemes?.agente).toEqual({
      type: 'apiKey',
      in: 'header',
      name: 'X-Api-Key',
    });
  });

  it('documenta el instalador de un clic: emitir con bearer y el canje público sin seguridad', async () => {
    const { paths, components } = await generarDocumento();
    const emitir = paths['/sucursales/{id}/codigo-enlace']?.post;
    expect(emitir?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(emitir?.responses ?? {}).sort()).toEqual([
      '201',
      '400',
      '401',
      '403',
      '404',
      '409',
    ]);
    const canje = paths['/agente/enlace']?.post;
    expect(canje?.security ?? []).toEqual([]);
    expect(Object.keys(canje?.responses ?? {}).sort()).toEqual(['200', '400', '404', '429']);
    const esquemas = components?.schemas ?? {};
    expect(Object.keys(esquemas)).toEqual(
      expect.arrayContaining(['CodigoEnlaceEmitidoDto', 'CanjeEnlaceDto', 'EnlaceCanjeadoDto']),
    );
    expect(JSON.stringify(esquemas.EnlaceCanjeadoDto)).toContain('API_URL_PUBLICA');
  });

  it('documenta el estado de agentes (F1-061): bearer, 403 del visor, 404 y el reloj de cada edad', async () => {
    const { paths, components } = await generarDocumento();
    const op = paths['/agentes/estado']?.get;
    expect(op?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(op?.responses ?? {}).sort()).toEqual(['200', '400', '401', '403', '404']);
    const esquema = JSON.stringify(components?.schemas?.EstadoAgenteSucursalDto);
    expect(esquema).toContain('reloj del SERVIDOR');
    expect(esquema).toContain('reloj de la PC del POS');
    const heartbeat = JSON.stringify(components?.schemas?.DatosHeartbeatDto);
    expect(heartbeat).toContain('tamanoCola');
    expect(heartbeat).toContain('latenciaQueryMs');
    expect(esquema).toContain('latenciaQueryMs');
    expect(paths['/ingesta/eventos']?.post?.description).toContain('CONTACTO');
  });

  it('documenta la ingesta (F1-031): X-Api-Key, 200 con procesados/rechazados, 400, 413 y los tres tipos de evento', async () => {
    const { paths, components } = await generarDocumento();
    const ingesta = paths['/ingesta/eventos']?.post;
    expect(ingesta?.security).toEqual([{ agente: [] }]);
    expect(Object.keys(ingesta?.responses ?? {}).sort()).toEqual([
      '200',
      '400',
      '401',
      '413',
      '429',
    ]);
    const esquemas = components?.schemas ?? {};
    expect(esquemas).toHaveProperty('EventoChequeDto');
    expect(esquemas).toHaveProperty('EventoSnapshotDto');
    expect(esquemas).toHaveProperty('EventoHeartbeatDto');
    expect(JSON.stringify(esquemas.RechazoDto)).toContain('reintentable');
    // El agente nunca manda tenant: ningún esquema de la ingesta lo acepta.
    const deIngesta = ['DatosChequeDto', 'DatosSnapshotDto', 'DatosHeartbeatDto', 'LoteIngestaDto'];
    for (const nombre of deIngesta) {
      const texto = JSON.stringify(esquemas[nombre]);
      expect(texto).not.toContain('sucursalId');
      expect(texto).not.toContain('empresaId');
    }
  });

  it('documenta la lectura (F1-033): Bearer en todo, 400/401/404 con filtro, y los esquemas', async () => {
    const { paths, components } = await generarDocumento();
    const conFiltro = [
      '/ventas/resumen',
      '/ventas/por-hora',
      '/ventas/por-dia',
      '/ventas/comparativo-sucursales',
      '/ventas/formas-pago',
      // UI-01: las opciones del filtro de forma de pago de Tickets.
      '/ventas/formas-pago/textos',
      '/ventas/top-productos',
      '/ventas/tickets',
      '/ventas/por-mesero',
      '/ventas/por-producto',
      '/ventas/hora-dia',
      '/ventas/por-mesa',
      '/mesas/abiertas',
      '/sucursales',
    ];
    for (const ruta of conFiltro) {
      const op = paths[ruta]?.get;
      expect(op?.security).toEqual([{ bearer: [] }]);
      expect(Object.keys(op?.responses ?? {}).sort()).toEqual(['200', '400', '401', '404']);
    }
    const empresas = paths['/empresas']?.get;
    expect(empresas?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(empresas?.responses ?? {}).sort()).toEqual(['200', '401']);

    const nombres = (ruta: string) =>
      (paths[ruta]?.get?.parameters ?? []).map((p) => ('name' in p ? p.name : '')).sort();
    // `alturaAl` (F2-220): el corte "a la misma altura" va en el filtro común de /ventas/*.
    const FILTRO = ['alturaAl', 'desde', 'empresaId', 'hasta', 'sucursalId'];
    expect(nombres('/ventas/resumen')).toEqual(FILTRO);
    expect(nombres('/ventas/por-dia')).toEqual(FILTRO);
    expect(nombres('/ventas/por-hora')).toEqual(FILTRO);
    expect(nombres('/ventas/formas-pago')).toEqual(FILTRO);
    expect(nombres('/ventas/formas-pago/textos')).toEqual(FILTRO);
    expect(nombres('/ventas/comparativo-sucursales')).toEqual(FILTRO);
    // Análisis (F2-221): el mismo filtro común, sin parámetros propios.
    for (const ruta of [
      '/ventas/por-mesero',
      '/ventas/por-producto',
      '/ventas/hora-dia',
      '/ventas/por-mesa',
      // Áreas y canales (F2-233).
      '/ventas/por-area',
    ]) {
      expect(nombres(ruta)).toEqual(FILTRO);
    }
    expect(nombres('/ventas/top-productos')).toEqual([...FILTRO, 'limite', 'por'].sort());
    expect(nombres('/ventas/tickets')).toEqual(
      // `corte`: corte por recepción del export (F2-203).
      // Filtros y orden de F2-222.
      [
        ...FILTRO,
        'corte',
        'folio',
        'pagina',
        'porPagina',
        'mesero',
        'mesa',
        'forma',
        // UI-01: el texto de SR, sin catálogo.
        'formaRaw',
        'importeMin',
        'importeMax',
        'canceladas',
        'producto',
        // Filtro por cliente de F2-232.
        'clienteId',
        'orden',
        'dir',
      ].sort(),
    );
    // Los enums y el aviso de acentos quedan en el contrato (el front construye contra él).
    const param = (n: string) =>
      paths['/ventas/tickets']?.get?.parameters?.find((p) => 'name' in p && p.name === n) as
        { description?: string; schema?: { enum?: string[]; pattern?: string } } | undefined;
    expect(param('canceladas')?.schema?.enum).toEqual(['incluir', 'excluir', 'solo']);
    expect(param('dir')?.schema?.enum).toEqual(['asc', 'desc']);
    expect(param('orden')?.schema?.enum).toEqual(
      expect.arrayContaining(['momento', 'folio', 'total', 'duracion']),
    );
    expect(param('importeMin')?.schema?.pattern).toBe('^-?\\d{1,10}(\\.\\d{1,2})?$');
    expect(param('producto')?.description).toMatch(/NO ignora acentos/);
    // Y su contrato dice lo que hace: instante con zona, exclusivo, sólo el último día, la
    // hora local de cada sucursal y cómo se resuelve un cambio de horario.
    const altura = paths['/ventas/resumen']?.get?.parameters?.find(
      (p) => 'name' in p && p.name === 'alturaAl',
    ) as { required?: boolean; description?: string; schema?: { format?: string } } | undefined;
    expect(altura?.required).toBe(false);
    expect(altura?.schema?.format).toBe('date-time');
    for (const frase of [
      'zona obligatoria',
      'ÚLTIMO día',
      'exclusivo',
      'CADA sucursal',
      'horario',
    ]) {
      expect(altura?.description).toContain(frase);
    }

    const esquemas = components?.schemas ?? {};
    // Un promedio sin divisor es null: el contrato lo dice.
    expect(JSON.stringify(esquemas.ResumenDto)).toMatch(/"ticketPromedio":\{[^}]*"nullable":true/);
    // La sucursal nunca expone su API key ni el hash.
    expect(Object.keys((esquemas.SucursalDto as { properties: object }).properties).sort()).toEqual(
      ['activo', 'empresaId', 'id', 'nombre', 'zonaHoraria'],
    );
    expect(JSON.stringify(esquemas)).not.toMatch(/apiKeyHash/);
    expect(esquemas).toHaveProperty('PaginaTicketsDto');
    expect(esquemas).toHaveProperty('MesasSucursalDto');
    expect(esquemas).toHaveProperty('VentaDiaDto');
    expect(JSON.stringify(esquemas.VentaSucursalDto)).toMatch(
      /"ticketPromedio":\{[^}]*"nullable":true/,
    );
  });

  it('salud (F1-002): pública, 200 y 503 con el mismo cuerpo de dos campos', async () => {
    const { paths, components } = await generarDocumento();
    const salud = paths['/health']?.get;
    expect(Object.keys(salud?.responses ?? {}).sort()).toEqual(['200', '503']);
    expect(salud?.security).toBeUndefined();
    expect(
      Object.keys((components?.schemas?.SaludDto as { properties: object }).properties).sort(),
    ).toEqual(['db', 'status']);
  });

  it('MVP (9-nov-2026): las rutas cerradas a los clientes van marcadas, y sólo ésas', async () => {
    const { paths } = await generarDocumento();
    const marcadas = Object.entries(paths).flatMap(([ruta, ops]) =>
      Object.entries(ops as Record<string, Record<string, unknown>>)
        .filter(([, op]) => op?.['x-solo-interno-mvp'] === true)
        .map(([metodo]) => `${metodo.toUpperCase()} ${ruta}`),
    );
    // Toda Inventario, compras y gastos, y de catálogos lo de Comensales, Áreas, el menú y los
    // catálogos de insumos (41). Cada marcada responde 404 a los clientes (mvp.e2e.spec.ts).
    expect(marcadas.sort()).toEqual(
      [
        'GET /catalogos/almacenes',
        'GET /catalogos/areas/mapeo',
        'GET /catalogos/clientes',
        'GET /catalogos/clientes/resumen',
        'GET /catalogos/clientes/{id}/ficha',
        'GET /catalogos/grupos-insumo',
        'GET /catalogos/insumos',
        'GET /catalogos/menu',
        'GET /catalogos/proveedores',
        'GET /catalogos/sin-catalogo',
        'GET /catalogos/unidades',
        'PUT /catalogos/areas/{id}/canal',
        'GET /finanzas/categorias-gasto',
        'GET /finanzas/compras',
        'GET /finanzas/compras/{id}',
        'GET /finanzas/gastos',
        'PATCH /finanzas/categorias-gasto/{id}',
        'PATCH /finanzas/gastos/{id}',
        'POST /finanzas/categorias-gasto',
        'POST /finanzas/gastos',
        'POST /finanzas/gastos/{id}/anular',
        'GET /inventario/conteos',
        'GET /inventario/conteos/{id}',
        'GET /inventario/consumo-teorico',
        'GET /inventario/existencias',
        'GET /inventario/kardex',
        'GET /inventario/movimientos',
        'GET /inventario/polizas/{id}',
        'GET /inventario/proyecciones',
        'GET /inventario/recetas',
        'GET /inventario/traspasos',
        'GET /inventario/traspasos/sr',
        'GET /inventario/traspasos/{id}',
        'POST /inventario/conteos',
        'POST /inventario/conteos/{id}/cancelar',
        'POST /inventario/conteos/{id}/cerrar',
        'POST /inventario/traspasos',
        'POST /inventario/traspasos/{id}/cancelar',
        'POST /inventario/traspasos/{id}/recibir',
        'PUT /inventario/conteos/{id}/partidas',
        'PUT /inventario/existencias/limites',
      ].sort(),
    );
    // Lo que los clientes siguen viendo no se marca.
    for (const abierta of [
      'GET /finanzas/estado-resultados',
      'GET /catalogos/productos',
      'GET /catalogos/meseros',
      'GET /catalogos/meseros/rendimiento',
      'GET /catalogos/productos/{id}',
      'GET /ventas/por-area',
    ]) {
      expect(marcadas).not.toContain(abierta);
    }
  });
});
