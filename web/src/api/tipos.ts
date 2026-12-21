/**
 * Tipos del contrato de la API, escritos a mano campo por campo contra
 * `api/openapi.json` (la fuente única del contrato). Si el OpenAPI cambia, esto
 * cambia en el mismo entregable.
 */

/** `RolUsuario` del OpenAPI. */
export type Rol = 'admin_global' | 'admin_empresa' | 'visor';

/** `UsuarioActualDto`. */
export interface UsuarioActual {
  id: string;
  email: string;
  nombre: string;
  rol: Rol;
  /** Nulo sólo para admin_global. */
  empresaId: string | null;
}

/** `SesionDto`: respuesta de `POST /auth/login` y `POST /auth/refresh`. */
export interface Sesion {
  accessToken: string;
  /** Vida del access token, en segundos. */
  expiresIn: number;
  usuario: UsuarioActual;
}

/** `EmpresaDto`. */
export interface Empresa {
  id: string;
  nombre: string;
  activo: boolean;
}

/** `SucursalDto`. */
export interface Sucursal {
  id: string;
  empresaId: string;
  nombre: string;
  zonaHoraria: string;
  activo: boolean;
}

/** `UsuarioDto` de `GET/POST/PATCH /usuarios` (F1-060). Nunca trae el hash. */
export interface UsuarioAdmin {
  id: string;
  email: string;
  nombre: string;
  rol: Rol;
  /** Nulo sólo para admin_global. */
  empresaId: string | null;
  activo: boolean;
}

/** `CrearUsuarioDto`. `empresaId` va nulo/ausente sólo para admin_global. */
export interface CrearUsuario {
  email: string;
  nombre: string;
  rol: Rol;
  empresaId?: string | null;
  /** 12..128 caracteres. */
  password: string;
}

/** `EditarUsuarioDto`: sólo los campos que cambian. */
export interface EditarUsuario {
  nombre?: string;
  rol?: Rol;
  activo?: boolean;
}

/** `CrearSucursalDto`. `zonaHoraria` es un nombre IANA (`America/Mexico_City`). */
export interface CrearSucursal {
  empresaId: string;
  nombre: string;
  zonaHoraria: string;
}

/** `EditarSucursalDto`. */
export interface EditarSucursal {
  nombre?: string;
  zonaHoraria?: string;
  activo?: boolean;
}

/** `EditarEmpresaDto`. */
export interface EditarEmpresa {
  nombre?: string;
  activo?: boolean;
}

/** `LlaveCuentanosDto` de `POST /sucursales/:id/cuentanos/llave`: la llave en claro, UNA sola vez. */
export interface LlaveCuentanos {
  sucursalId: string;
  llave: string;
}

/** `ApiKeyEmitidaDto` de `POST /sucursales/:id/api-key`: la key en claro, UNA sola vez. */
export interface ApiKeyEmitida {
  sucursalId: string;
  apiKey: string;
}

/**
 * `CodigoEnlaceEmitidoDto` de `POST /sucursales/:id/codigo-enlace` (instalador de un clic): el
 * código en claro, UNA sola vez. Sirve una vez y vence en `expiraAt` (30 min).
 */
export interface CodigoEnlaceEmitido {
  sucursalId: string;
  /** Con guión: `K7P4-42XQ`. */
  codigo: string;
  /** ISO-8601 UTC. */
  expiraAt: string;
  vigenciaSegundos: number;
}

/** `CambiarPasswordDto` de `POST /cuenta/password`; responde un `Sesion`. */
export interface CambiarPassword {
  actual: string;
  nueva: string;
}

/** Largo de toda contraseña nueva (`PASSWORD_MIN`/`PASSWORD_MAX` del API). */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

/** `ErrorDto`: cuerpo de todo error de la API. */
export interface ErrorCuerpo {
  statusCode: number;
  message: string | string[];
  error?: string;
}

/** Importe: pesos con 2 decimales, en texto (`"1234.50"`). Se suma con `dinero.ts`. */
export type Importe = string;

/** `ResumenDto` de `GET /ventas/resumen`. */
export interface Resumen {
  venta: Importe;
  cuentas: number;
  /** Null sin cuentas: un promedio sin divisor es null. */
  ticketPromedio: Importe | null;
  subtotal: Importe;
  impuestos: Importe;
  propina: Importe;
  descuentos: { monto: Importe; cuentas: number };
  /** Siempre null: el modelo aún no distingue una cortesía (esquema-sr.md §2). */
  cortesias: null;
  comensales: {
    total: number;
    cuentasConDato: number;
    promedioPorComensal: Importe | null;
  };
  cancelados: { cuentas: number };
}

/** `VentaHoraDto`: una de las 24 filas de `GET /ventas/por-hora`. */
export interface VentaHora {
  /** Hora local de cierre en la sucursal, 0..23. */
  hora: number;
  venta: Importe;
  cuentas: number;
}

/**
 * `VentaDiaDto`: una fila de `GET /ventas/por-dia` (F1-043). Una por cada día de
 * `desde..hasta`, con cero donde no hubo. Con varias sucursales en zonas distintas,
 * cada cuenta cae en el día de SU zona.
 */
export interface VentaDia {
  /** `YYYY-MM-DD`, día local de cierre. */
  dia: string;
  venta: Importe;
  cuentas: number;
}

/** `VentaSucursalDto`: una fila de `GET /ventas/comparativo-sucursales` (F1-043). */
export interface VentaSucursal {
  sucursalId: string;
  nombre: string;
  venta: Importe;
  /** Cuentas no canceladas cerradas en el rango. */
  cuentas: number;
  /** Null si la sucursal no tuvo cuentas en el rango. */
  ticketPromedio: Importe | null;
  comensales: number;
}

/** `ProductoTopDto`: una fila de `GET /ventas/top-productos`. */
export interface ProductoTop {
  producto: string;
  /** Σ partidas, ANTES del descuento del cheque: no cuadra con la venta. */
  importe: Importe;
  /** 3 decimales, en texto (`"2.000"`). */
  cantidad: string;
}

/** `FormaPago` del OpenAPI. */
export type FormaPago = 'efectivo' | 'tarjeta' | 'transferencia' | 'otro';

/** `FormasPagoDto` de `GET /ventas/formas-pago`. */
export interface FormasPago {
  /** Las cuatro formas, siempre y en este orden. */
  formas: { forma: FormaPago; monto: Importe }[];
  /** Formas de SR sin catálogo (ya sumadas en `otro`). */
  sinCatalogo: { formaRaw: string; monto: Importe }[];
}

/** `TextoFormaPagoDto` de `GET /ventas/formas-pago/textos` (UI-01). */
export interface TextoFormaPago {
  /** Tal como viene de SR; el valor de `formaRaw` en `GET /ventas/tickets`. */
  formaRaw: string;
  /** La del catálogo de la empresa; sin entrada, `otro`. */
  forma: FormaPago;
  monto: Importe;
  cuentas: number;
}

/** `SnapshotMesasDto`. */
export interface SnapshotMesas {
  capturadoAt: string;
  recibidoAt: string;
  edadSegundos: number;
  /** Edad según el reloj del servidor: la confiable. */
  edadRecepcionSegundos: number;
  /** La forma de cada mesa todavía no se fija (esquema-sr.md §5). */
  mesas: Record<string, unknown>[];
}

/** `MesasSucursalDto`: una fila de `GET /mesas/abiertas`. */
export interface MesasSucursal {
  sucursalId: string;
  nombre: string;
  zonaHoraria: string;
  snapshot: SnapshotMesas | null;
}

/**
 * `EstadoAgenteSucursalDto`: una fila de `GET /agentes/estado` (F1-061). Todo null
 * si la sucursal nunca ha reportado.
 */
/** Con qué punto de venta trabaja una sucursal (`SistemaPos` del api). */
export type SistemaPos = 'softrestaurant' | 'yo_atiendo';

export interface EstadoAgenteSucursal {
  sucursalId: string;
  nombre: string;
  zonaHoraria: string;
  /** Último lote aceptado, reloj del servidor. */
  ultimoContactoAt: string | null;
  /** Edad del contacto según el servidor: la confiable para "desconectado". */
  edadContactoSegundos: number | null;
  /** Última lectura de SR, reloj de la PC del POS. */
  ultimaLecturaAt: string | null;
  edadLecturaSegundos: number | null;
  /** Deducido del último heartbeat; null = la sucursal todavía no reporta. */
  sistemaPos: SistemaPos | null;
  versionAgente: string | null;
  versionSr: string | null;
  tamanoCola: number | null;
  /** Latencia de la consulta a SR del último heartbeat, en ms (F1-025). */
  latenciaQueryMs: number | null;
  ultimoError: string | null;
  /** F2-143: la bandera de rollout de la auto-actualización. */
  actualizacionAutomatica: boolean;
  /** F2-143: la versión vigente del canal si la bandera está encendida; si no, null. */
  versionObjetivo: string | null;
  /** F2-143: el último reporte de auto-actualización del agente; null = nunca reportó. */
  actualizacion: ReporteActualizacion | null;
}

/** F2-143: los motivos de falla de una auto-actualización (enum del api). */
export type MotivoFallaActualizacion =
  'hash_invalido' | 'descarga' | 'detener' | 'reemplazo' | 'arranque' | 'version_distinta';

/** `ReporteActualizacionVistoDto`: el último intento de auto-actualización de un agente. */
export interface ReporteActualizacion {
  resultado: 'aplicada' | 'fallida';
  version: string;
  motivo: MotivoFallaActualizacion | null;
  detalle: string | null;
  primeraFallaAt: string | null;
  reportadaAt: string;
}

/** `VersionAgenteDto`: una versión del canal del agente (F2-143, sólo admin_global). */
export interface VersionAgente {
  version: string;
  sha256: string;
  tamanoBytes: number;
  notas: string | null;
  publicadaAt: string;
  retiradaAt: string | null;
  vigente: boolean;
}

/** `ModificadorTicketDto`: como los guardó la ingesta (esquema-sr.md §13). */
export interface Modificador {
  nombre: string;
  precio: Importe;
}

/** `PartidaTicketDto`. */
export interface PartidaTicket {
  producto: string;
  categoria: string | null;
  /** 3 decimales, en texto (`"2.000"`). */
  cantidad: string;
  precioUnit: Importe;
  total: Importe;
  modificadores: Modificador[];
}

/** `PagoTicketDto`. */
export interface PagoTicket {
  /** Texto de SR. */
  formaRaw: string;
  /** Derivada al leer con el catálogo de la empresa; sin entrada = `otro`. */
  forma: FormaPago;
  monto: Importe;
}

/** `TicketDto`: un cheque de `GET /ventas/tickets`, con su detalle inline. */
export interface Ticket {
  id: string;
  sucursalId: string;
  folio: string;
  mesa: string | null;
  mesero: string | null;
  /** Null = SR no lo reportó. */
  comensales: number | null;
  /** UTC. */
  abiertoAt: string;
  /** UTC. Null en un cancelado que nunca se cerró. */
  cerradoAt: string | null;
  /** Se lista pero NO suma: ni en un total ni en un export. */
  cancelado: boolean;
  subtotal: Importe;
  impuestos: Importe;
  descuentos: Importe;
  propina: Importe;
  total: Importe;
  /** En el orden del POS. */
  partidas: PartidaTicket[];
  pagos: PagoTicket[];
  /** F2-103: el código de facturación de la cuenta; null = no tiene (no facturable). */
  codigoFacturacion: CodigoFacturacionTicket | null;
}

/** Estado PÚBLICO de un código de facturación (F2-101/F2-103). */
/** `en_proceso` (F2-104): la factura se está emitiendo (o el PAC no confirmó a tiempo). */
export type EstadoCodigoFacturacion =
  'pendiente' | 'en_proceso' | 'facturado' | 'en_global' | 'expirado' | 'cancelado';

/** `CodigoFacturacionTicketDto` (F2-103). */
export interface CodigoFacturacionTicket {
  codigo: string;
  estado: EstadoCodigoFacturacion;
  mensaje: string;
  /** F2-108: sólo con `en_global`, el periodo de la factura global ("agosto de 2026"). */
  periodoGlobal: string | null;
}

/** `PaginaTicketsDto`. */
export interface PaginaTickets {
  /**
   * En el orden pedido (`orden`/`dir`, F2-222; por default del más reciente al más viejo).
   * Vacío si la página pasa del final.
   */
  items: Ticket[];
  /** Tickets del filtro completo, no de esta página (no es una foto exacta). */
  total: number;
  pagina: number;
  porPagina: number;
  /**
   * Corte por recepción (F2-203): el pedido con `corte`, que filtró la página; sin
   * él, uno SUGERIDO para mandar en todas las páginas de una descarga.
   */
  corte: string;
}

/** `GET /sistema` (F2-202): lo que la SPA necesita saber del servidor antes del login. */
export interface Sistema {
  /** `MODO_DEMO=1` en la API: los datos son de ejemplo. */
  modoDemo: boolean;
  /**
   * Membresías: el color de interfaz GLOBAL que eligió la plataforma (Plataforma › Ajustes).
   * `null` (o ausente, con una API vieja) = el del build (`VITE_COLOR_ACENTO`).
   */
  colorAcento?: ColorAcento | null;
  /**
   * INST-02: de dónde se baja el instalador de un clic del agente (`AGENTE_URL_DESCARGA`).
   * `null` (o ausente, con una API vieja) = el del build o "pídelo a soporte".
   */
  descargaAgente?: string | null;
}

// ---------------------------------------------------------------------------
// Análisis (F2-221)
// ---------------------------------------------------------------------------

/** `VentaMeseroDto`: una fila de `GET /ventas/por-mesero`, por (sucursal, mesero). */
export interface VentaMesero {
  sucursalId: string;
  sucursal: string;
  /** Null = la cuenta no trae mesero. */
  mesero: string | null;
  venta: Importe;
  cuentas: number;
  ticketPromedio: Importe | null;
  comensales: number;
  cuentasConComensales: number;
  propina: Importe;
  descuentos: { monto: Importe; cuentas: number };
  /** No suman a la venta. */
  cancelados: { cuentas: number; monto: Importe };
  /** F2-231: minutos promedio de sus cuentas, 1 decimal; null sin duraciones válidas. */
  minutosPromedio: string | null;
  cuentasConDuracion: number;
}

/** `VentaPorProductoDto` de `GET /ventas/por-producto`. */
export interface VentaPorProducto {
  venta: Importe;
  cuentas: number;
  /** TODOS los productos, por importe desc. */
  productos: ProductoTop[];
  /** venta − Σ importe: lo que no es de ningún producto. */
  diferenciaCuentas: Importe;
}

/** `CeldaHoraDiaDto`. */
export interface CeldaHoraDia {
  /** ISO: 1 = lunes … 7 = domingo. */
  diaSemana: number;
  hora: number;
  venta: Importe;
  cuentas: number;
}

/** `VentaHoraDiaDto` de `GET /ventas/hora-dia`. */
export interface VentaHoraDia {
  /** 168 celdas. */
  celdas: CeldaHoraDia[];
  /** Cuántas veces cae cada día de la semana en el periodo (0 = no está). */
  diasEnRango: { diaSemana: number; dias: number }[];
}

/** `VentaMesaDto`. */
export interface VentaMesa {
  sucursalId: string;
  sucursal: string;
  mesa: string;
  cuentas: number;
  venta: Importe;
  /** 1 decimal, en texto; null sin duraciones válidas. */
  minutosPromedio: string | null;
  cuentasConDuracion: number;
}

/** `VentaPorMesaDto` de `GET /ventas/por-mesa`. */
export interface VentaPorMesa {
  filas: VentaMesa[];
  sinMesa: { cuentas: number; venta: Importe };
  global: {
    venta: Importe;
    cuentas: number;
    minutosPromedio: string | null;
    cuentasConDuracion: number;
    duracionesInvalidas: number;
    mesas: number;
    cuentasConMesa: number;
    rotacion: string | null;
  };
}

/** Centro de alertas (F2-224): `GET /alertas/*` y `PUT /alertas/reglas/:tipo`. */
export type TipoAlerta =
  | 'sucursal_sin_reporte'
  | 'mesa_abierta'
  | 'cuenta_sin_imprimir'
  | 'caida_venta'
  // F2-121: un artículo por debajo de su mínimo en su almacén.
  | 'bajo_minimo'
  // F2-124: un traspaso del panel sin conciliar con SR pasado su umbral (horas).
  | 'traspaso_sin_conciliar'
  // F2-143: la auto-actualización del agente a la versión vigente falla (minutos de racha).
  | 'actualizacion_fallida';
export type SeveridadAlerta = 'critica' | 'advertencia';
export type MotivoCierreAlerta =
  'condicion' | 'regla_apagada' | 'sucursal_inactiva' | 'empresa_inactiva';

export interface Alerta {
  id: string;
  sucursalId: string;
  sucursal: string;
  tipo: TipoAlerta;
  severidad: SeveridadAlerta;
  llave: string;
  /** El umbral de la regla cuando abrió (minutos, % u horas). */
  umbral: number;
  /** Por tipo; importes y % como TEXTO decimal (ver OpenAPI de `AlertaDto`). */
  detalle: Record<string, unknown>;
  abiertaAt: string;
  cerradaAt: string | null;
  motivoCierre: MotivoCierreAlerta | null;
}

export interface HistorialAlertas {
  total: number;
  pagina: number;
  porPagina: number;
  filas: Alerta[];
}

export interface ReglaAlerta {
  tipo: TipoAlerta;
  activa: boolean;
  umbral: number;
  porDefecto: boolean;
  unidad: 'minutos' | 'porcentaje' | 'horas';
  minimo: number;
  maximo: number;
  valorPorDefecto: number;
}

/** Reportes por correo (F2-141): `GET/PUT /cuenta/reportes`, vista previa y baja pública. */
export type TipoReporte = 'diario' | 'semanal';
export type EstadoEnvioReporte = 'enviando' | 'enviado' | 'fallido' | 'descartado';

export interface EnvioReporte {
  tipo: TipoReporte;
  /** Diario: el día reportado. Semanal: el lunes de la semana reportada. */
  periodo: string;
  estado: EstadoEnvioReporte;
  intentos: number;
  creadoAt: string;
  enviadoAt: string | null;
}

export interface SuscripcionReporte {
  empresaId: string;
  diario: boolean;
  semanal: boolean;
  zonaHoraria: string;
  horaEnvio: number;
  ultimosEnvios: EnvioReporte[];
}

// ---- Notificaciones push (F2-146), `/cuenta/notificaciones` ----

export type TipoNotificacion =
  'mesa_abierta' | 'sucursal_sin_reporte' | 'folios_bajo' | 'cierre_dia';

export interface PreferenciasPush {
  mesaAbierta: boolean;
  sucursalSinReporte: boolean;
  foliosBajo: boolean;
  cierreDia: boolean;
}

export interface NotificacionesCuenta {
  /** Llave pública VAPID; null = el servidor no tiene notificaciones configuradas. */
  clavePublica: string | null;
  preferencias: PreferenciasPush;
  /** Lo que el rol del usuario puede prender (`folios_bajo` sólo admin_global). */
  disponibles: TipoNotificacion[];
  dispositivos: number;
}

export interface RegistrarDispositivo {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface ResultadoPruebaPush {
  entregados: number;
  descartados: number;
  fallidos: number;
}

export interface GuardarSuscripcionReporte {
  empresaId: string;
  diario: boolean;
  semanal: boolean;
}

export interface VistaPreviaReporte {
  tipo: TipoReporte;
  periodo: string;
  asunto: string;
  html: string;
  texto: string;
}

export interface BajaReportes {
  diario: boolean;
  semanal: boolean;
}

// --- Catálogos espejo (F2-230) y orquestador de menú (F2-145) ---------------------

/** `FilaProductoDto` de `GET /catalogos/productos`. */
export interface FilaProducto {
  id: string;
  sucursalId: string;
  sucursal: string;
  origenSrId: string;
  clave: string | null;
  nombre: string;
  /** false = desapareció de la última sincronización completa (nunca se borra). */
  activo: boolean;
  /** false = baja en el POS; nulo = el POS no lo reporta. */
  activoPos: boolean | null;
  vistoAt: string;
  updatedAt: string;
  grupoOrigenSrId: string | null;
  grupo: string | null;
  /** Texto a 2 decimales, tal como lo reporta el POS; nulo = no lo reporta. */
  precio: string | null;
  tieneMetadata: boolean;
}

/** `PaginaProductosDto`. */
export interface PaginaProductos {
  filas: FilaProducto[];
  total: number;
  pagina: number;
  porPagina: number;
}

/** `MetadataProductoDto`: nuestra, no del POS. */
export interface MetadataProducto {
  descripcion: string | null;
  fotoUrl: string | null;
  etiquetas: string[];
  minimo: string | null;
  maximo: string | null;
  updatedAt: string;
}

/** `DetalleProductoDto` de `GET /catalogos/productos/{id}`. */
export interface DetalleProducto extends FilaProducto {
  metadata: MetadataProducto | null;
}

/** `GuardarMetadataDto` de `PUT /catalogos/productos/{id}/metadata` (reemplazo completo). */
export interface GuardarMetadata {
  empresaId: string;
  descripcion: string | null;
  fotoUrl: string | null;
  etiquetas: string[];
  minimo: string | null;
  maximo: string | null;
}

/** `CatalogoSr` del API: los seis de F2-230 y los cinco de inventario de F2-120. */
export type CatalogoSr =
  | 'grupos'
  | 'productos'
  | 'meseros'
  | 'clientes'
  | 'areas'
  | 'canales'
  | 'unidades'
  | 'grupos_insumo'
  | 'insumos'
  | 'almacenes'
  | 'proveedores';

/** `EstadoCatalogoDto`. */
export interface EstadoCatalogo {
  catalogo: CatalogoSr;
  ultimaCompletaAt: string | null;
  recibidaAt: string | null;
  total: number | null;
  rechazados: number | null;
  desactivados: number | null;
}

/** `SincronizacionSucursalDto` de `GET /catalogos/sincronizacion`. */
export interface SincronizacionSucursal {
  sucursalId: string;
  sucursal: string;
  catalogos: EstadoCatalogo[];
  solicitud: { solicitadaAt: string | null; pendiente: boolean };
}

/** `SucursalMenuDto`. */
export interface SucursalMenu {
  sucursalId: string;
  sucursal: string;
  /** Nulo = nunca sincronizó completo el catálogo de productos. */
  sincronizadoAt: string | null;
  productos: number;
}

/** `PrecioSucursalDto`. */
export interface PrecioSucursal {
  productoId: string;
  sucursalId: string;
  origenSrId: string;
  nombre: string;
  precio: string | null;
  vigente: boolean;
  tieneMetadata: boolean;
}

/** `ProductoMenuDto`. */
export interface ProductoMenu {
  llave: string;
  criterio: 'clave' | 'nombre';
  clave: string | null;
  nombre: string;
  grupo: string | null;
  gruposDistintos: boolean;
  duplicadoEnSucursal: boolean;
  discrepancia: boolean;
  precioMin: string | null;
  precioMax: string | null;
  precios: PrecioSucursal[];
}

/** `MenuDto` de `GET /catalogos/menu`. */
export interface Menu {
  sucursales: SucursalMenu[];
  categorias: { grupo: string | null; productos: ProductoMenu[] }[];
  productos: number;
  discrepancias: number;
  truncado: boolean;
}

/** `VendidosSinCatalogoDto` de `GET /catalogos/sin-catalogo`. */
export interface VendidosSinCatalogo {
  filas: {
    sucursalId: string;
    sucursal: string;
    producto: string;
    variantes: number;
    partidas: number;
    cantidad: string;
    importe: string;
  }[];
  total: number;
  truncado: boolean;
  sucursalesSinCatalogo: { sucursalId: string; sucursal: string }[];
}

// ---------------------------------------------------------------------------
// Meseros (F2-231): `GET /catalogos/meseros/rendimiento`
// ---------------------------------------------------------------------------

/** Cómo se ligó la fila de venta con el espejo de meseros del POS. */
export type CruceMesero =
  | 'catalogo'
  | 'sin-catalogo'
  | 'ambiguo'
  | 'sin-sincronizar'
  | 'catalogo-incompleto'
  | 'sin-mesero';

export interface MeseroLigado {
  id: string;
  clave: string | null;
  nombre: string;
  /** false = ya no aparece en la última sincronización completa. */
  activo: boolean;
  /** false = dado de baja en el POS; null = el POS no lo reporta. */
  activoPos: boolean | null;
  vistoAt: string;
}

export interface FilaRendimientoMesero {
  sucursalId: string;
  sucursal: string;
  /** Null = "Sin mesero". */
  mesero: string | null;
  textosPos: string[];
  cruce: CruceMesero;
  catalogo: MeseroLigado | null;
  venta: Importe;
  cuentas: number;
  ticketPromedio: Importe | null;
  comensales: number;
  cuentasConComensales: number;
  propina: Importe;
  descuentos: { monto: Importe; cuentas: number };
  cancelados: { cuentas: number; monto: Importe };
  minutosPromedio: string | null;
  cuentasConDuracion: number;
  /** En SU sucursal, por venta; empate = misma posición. Null = fuera del ranking. */
  posicion: number | null;
}

export interface PromedioSucursal {
  ventaPorMesero: Importe | null;
  cuentasPorMesero: string | null;
  propinaPorMesero: Importe | null;
  comensalesPorMesero: string | null;
  /** De TODA la sucursal (también las cuentas sin mesero). */
  ticketPromedio: Importe | null;
  /** De TODA la sucursal. */
  minutosPromedio: string | null;
}

export interface SucursalRendimiento {
  sucursalId: string;
  sucursal: string;
  catalogoSincronizado: boolean;
  meserosEnRanking: number;
  venta: Importe;
  cuentas: number;
  promedio: PromedioSucursal;
}

export interface MeseroSinVentas extends MeseroLigado {
  sucursalId: string;
  sucursal: string;
}

export interface RendimientoMeseros {
  /** Σ venta de `filas` = venta del periodo. */
  venta: Importe;
  cuentas: number;
  descuentos: { monto: Importe; cuentas: number };
  cancelados: { cuentas: number; monto: Importe };
  catalogoTruncado: boolean;
  sucursales: SucursalRendimiento[];
  filas: FilaRendimientoMesero[];
  sinVentas: MeseroSinVentas[];
}

// --- Clientes (F2-232) ------------------------------------------------------------------------

/** `ficha`: en el espejo; `sin-ficha`: las cuentas traen el id y el espejo no; `sin-sincronizar`. */
export type CruceCliente = 'ficha' | 'sin-ficha' | 'sin-sincronizar';
export type EstadoCatalogoClientes = 'sin-sincronizar' | 'vacio' | 'con-clientes';

export interface CifrasCliente {
  /** Cuentas NO canceladas del periodo con este cliente (= Tickets con `canceladas=excluir`). */
  visitas: number;
  venta: Importe;
  ticketPromedio: Importe | null;
  /** Cierre de la última visita del periodo (UTC). */
  ultimaVisita: string | null;
  canceladas: { cuentas: number; monto: Importe };
}

export interface FilaResumenCliente extends CifrasCliente {
  /** Null = no hay ficha que abrir (tampoco filtro de Tickets). */
  id: string | null;
  sucursalId: string;
  sucursal: string;
  cruce: CruceCliente;
  origenSrId: string;
  clave: string | null;
  nombre: string | null;
  activo: boolean | null;
  activoPos: boolean | null;
  /** Sólo con `contacto=true`. */
  telefono?: string | null;
  correo?: string | null;
  rfc?: string | null;
}

export interface SucursalClientes {
  sucursalId: string;
  sucursal: string;
  catalogo: EstadoCatalogoClientes;
  clientesActivos: number;
  cuentas: number;
  cuentasConCliente: number;
}

export interface ResumenClientes {
  usaClientes: boolean;
  catalogoTruncado: boolean;
  cuentas: number;
  cuentasConCliente: number;
  ventaConCliente: Importe;
  sucursales: SucursalClientes[];
  filas: FilaResumenCliente[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface FichaCliente {
  cliente: {
    id: string;
    sucursalId: string;
    sucursal: string;
    origenSrId: string;
    clave: string | null;
    nombre: string;
    telefono: string | null;
    correo: string | null;
    rfc: string | null;
    activo: boolean;
    activoPos: boolean | null;
    vistoAt: string;
  };
  /** F2-100: `ReceptorClienteDto`, el receptor frecuente de la misma empresa con ese RFC. */
  receptor: ReceptorCliente | null;
  periodo: CifrasCliente;
  productos: Array<{ producto: string; cantidad: string; importe: Importe; cuentas: number }>;
}

/** Áreas y canales (F2-233): `GET /ventas/por-area` y el mapeo área → canal de negocio. */
export type CanalNegocio = 'comedor' | 'mostrador' | 'domicilio' | 'plataformas';
export type CruceArea = 'catalogo' | 'sin-catalogo' | 'sin-sincronizar';

export interface MontoArea {
  venta: Importe;
  cuentas: number;
}

export interface FilaVentaArea extends MontoArea {
  sucursalId: string;
  sucursal: string;
  areaOrigenSrId: string;
  areaId: string | null;
  clave: string | null;
  nombre: string | null;
  cruce: CruceArea;
  activo: boolean | null;
  canal: CanalNegocio | null;
}

export interface VentaPorArea extends MontoArea {
  areas: FilaVentaArea[];
  /** "Sin clasificar": la cuenta no trae área. */
  sinArea: MontoArea;
  canales: Array<MontoArea & { canal: CanalNegocio }>;
  /** Área sin canal asignado, o que no está en el catálogo. */
  sinCanal: MontoArea;
  catalogo: Array<{ sucursalId: string; sucursal: string; sincronizado: boolean }>;
}

export interface FilaMapeoArea {
  id: string;
  sucursalId: string;
  sucursal: string;
  origenSrId: string;
  clave: string | null;
  nombre: string;
  activo: boolean;
  activoPos: boolean | null;
  canal: CanalNegocio | null;
  canalActualizadoAt: string | null;
}

export interface MapeoAreas {
  sucursales: Array<{ sucursalId: string; sucursal: string; ultimaCompletaAt: string | null }>;
  areas: FilaMapeoArea[];
  truncado: boolean;
}

// ---------------------------------------------------------------------------
// Existencias (F2-121): `GET /inventario/existencias` y `PUT /inventario/existencias/limites`
// ---------------------------------------------------------------------------

/** `EstadoExistencia` del API: el semáforo de cada artículo. */
export type EstadoExistencia =
  'sin_existencia' | 'bajo_minimo' | 'sobre_maximo' | 'ok' | 'sin_limites' | 'sin_lectura';

/** Cantidades (NUMERIC(12,3)) y dinero como TEXTO decimal. Nulo = sin lectura. */
export interface FilaExistencia {
  sucursalId: string;
  sucursal: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  insumoOrigenSrId: string;
  insumo: string | null;
  clave: string | null;
  unidad: string | null;
  cantidad: string | null;
  costoPromedio: string | null;
  valor: string | null;
  minimo: string | null;
  maximo: string | null;
  estado: EstadoExistencia;
}

export interface KpisExistencias {
  articulos: number;
  valor: string;
  atencion: number;
  sinExistencia: number;
  sobreMaximo: number;
  sinLectura: number;
}

export interface AlmacenExistencias {
  sucursalId: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  /** Reloj del agente, ISO UTC. Nulo = nunca se ha leído. */
  capturadoAt: string | null;
  recibidaAt: string | null;
  atrasada: boolean;
}

export interface SucursalExistencias {
  sucursalId: string;
  sucursal: string;
  zonaHoraria: string;
  almacenesLeidos: number;
}

export interface Existencias {
  kpis: KpisExistencias;
  filas: FilaExistencia[];
  almacenes: AlmacenExistencias[];
  sucursales: SucursalExistencias[];
}

// ---------------------------------------------------------------------------
// Movimientos, pólizas y kardex (F2-122): `GET /inventario/movimientos`,
// `GET /inventario/polizas/{id}` y `GET /inventario/kardex`
// ---------------------------------------------------------------------------

/** `TipoPolizaInventario` del API. `otro` = el lector no supo traducir el tipo de SR. */
export type TipoPolizaInventario =
  | 'inicial'
  | 'compra'
  | 'consumo'
  | 'merma'
  | 'traspaso_salida'
  | 'traspaso_entrada'
  | 'ajuste'
  | 'otro';

export interface PolizaResumen {
  id: string;
  folio: string;
  tipo: TipoPolizaInventario;
  /** Cancelada en SR: se muestra, pero no suma al kardex. */
  cancelada: boolean;
  referencia: string | null;
}

/** Cantidades (con signo, 3 decimales) y dinero como TEXTO decimal. */
export interface FilaMovimiento {
  id: string;
  poliza: PolizaResumen;
  renglon: number;
  /** ISO UTC; se presenta en la zona de la sucursal. */
  fecha: string;
  sucursalId: string;
  sucursal: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  insumoOrigenSrId: string;
  insumo: string | null;
  clave: string | null;
  unidad: string | null;
  cantidad: string;
  costoUnitario: string;
  importe: string;
}

export interface SucursalMovimientos {
  sucursalId: string;
  sucursal: string;
  zonaHoraria: string;
  /** 0 = esa sucursal nunca mandó movimientos. */
  polizasRecibidas: number;
}

export interface AlmacenMovimientos {
  sucursalId: string;
  almacenOrigenSrId: string;
  almacen: string | null;
}

export interface Movimientos {
  movimientos: FilaMovimiento[];
  total: number;
  pagina: number;
  porPagina: number;
  sucursales: SucursalMovimientos[];
  almacenes: AlmacenMovimientos[];
}

export interface PartidaPoliza {
  renglon: number;
  insumoOrigenSrId: string;
  insumo: string | null;
  clave: string | null;
  unidad: string | null;
  cantidad: string;
  costoUnitario: string;
  importe: string;
}

export interface PolizaDetalle {
  id: string;
  origenSrId: string;
  folio: string;
  tipo: TipoPolizaInventario;
  tipoSr: string | null;
  fecha: string;
  referencia: string | null;
  cancelada: boolean;
  sucursalId: string;
  sucursal: string;
  zonaHoraria: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  recibidaAt: string;
  partidas: PartidaPoliza[];
  importeTotal: string;
}

export interface FilaKardex extends FilaMovimiento {
  /** Saldo después de este movimiento (una fila cancelada repite el anterior). */
  saldo: string;
}

export interface Kardex {
  sucursalId: string;
  sucursal: string;
  zonaHoraria: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  insumoOrigenSrId: string;
  insumo: string | null;
  clave: string | null;
  unidad: string | null;
  polizasRecibidas: number;
  saldoInicial: string;
  movimientos: FilaKardex[];
  saldoFinal: string;
  entradas: string;
  salidas: string;
  /** Cuándo se leyó la última foto de existencias de ese almacén. Nulo = nunca. */
  corteExistencia: string | null;
  existencia: string | null;
  saldoAlCorte: string | null;
  diferencia: string | null;
  /** Nulo = sin movimientos recibidos o sin existencia leída: no hay con qué comparar. */
  cuadra: boolean | null;
}

// --- Conteos físicos (F2-123) ----------------------------------------------------

/** `EstadoConteo`. */
export type EstadoConteo = 'en_captura' | 'cerrado' | 'cancelado';

/** `EstadoRenglonConteo`. */
export type EstadoRenglonConteo = 'con_diferencia' | 'cuadra' | 'sin_contar' | 'sin_teorico';

/** `ConteoResumenDto`. */
export interface ConteoResumen {
  id: string;
  folio: number;
  sucursalId: string;
  sucursal: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  /** Nulo = todos los artículos. */
  grupoOrigenSrId: string | null;
  grupo: string | null;
  nota: string | null;
  estado: EstadoConteo;
  /** Corte de la foto de existencias congelada como teórico. */
  teoricoCapturadoAt: string;
  teoricoAtrasado: boolean;
  creadoAt: string;
  cerradoAt: string | null;
  canceladoAt: string | null;
  articulos: number;
  contados: number;
}

/** `AlmacenConteoDto`. */
export interface AlmacenConteo {
  sucursalId: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  /** Nulo = sin lectura: no se puede contar. */
  capturadoAt: string | null;
  atrasada: boolean;
}

/** `GrupoConteoDto`. */
export interface GrupoConteo {
  sucursalId: string;
  grupoOrigenSrId: string;
  grupo: string;
}

/** `ConteosDto`: respuesta de `GET /inventario/conteos`. */
export interface Conteos {
  conteos: ConteoResumen[];
  total: number;
  almacenes: AlmacenConteo[];
  grupos: GrupoConteo[];
  sucursales: Array<{ sucursalId: string; sucursal: string; zonaHoraria: string }>;
}

/** `PartidaConteoDto`. */
export interface PartidaConteo {
  insumoOrigenSrId: string;
  insumo: string | null;
  clave: string | null;
  unidad: string | null;
  grupo: string | null;
  /** Nulo = no venía en la foto (sin teórico, no 0). */
  teorico: string | null;
  costoPromedio: Importe | null;
  /** Nulo = sin contar (no 0). */
  contado: string | null;
  estado: EstadoRenglonConteo;
  diferencia: string | null;
  importe: Importe | null;
  capturadoAt: string | null;
}

/** `TotalesConteoDto`. */
export interface TotalesConteo {
  articulos: number;
  contados: number;
  sinContar: number;
  sinTeorico: number;
  conDiferencia: number;
  sinValuar: number;
  faltante: Importe;
  sobrante: Importe;
  neto: Importe;
}

/** `ConteoDetalleDto`: `GET /inventario/conteos/{id}`, `POST …/cerrar` y `…/cancelar`. */
export interface ConteoDetalle {
  conteo: ConteoResumen;
  zonaHoraria: string;
  partidas: PartidaConteo[];
  totales: TotalesConteo;
}

/** `CapturaRespuestaDto`: `PUT /inventario/conteos/{id}/partidas`. */
export interface CapturaRespuesta {
  guardadas: Array<{ insumoOrigenSrId: string; contado: string | null }>;
}

// --- Traspasos (F2-124) --------------------------------------------------------------

/** `EstadoTraspaso`: el flujo del panel (enviado → recibido; cancelado sólo desde enviado). */
export type EstadoTraspaso = 'enviado' | 'recibido' | 'cancelado';

/** `EstadoConciliacionTraspaso`: contra SoftRestaurant. */
export type EstadoConciliacionTraspaso = 'conciliado' | 'pendiente_sr' | 'en_alerta' | 'cancelado';

/** `TraspasoResumenDto`. */
export interface TraspasoResumen {
  id: string;
  folio: number;
  sucursalId: string;
  sucursal: string;
  almacenOrigenSrId: string;
  almacenOrigen: string | null;
  sucursalDestinoId: string;
  sucursalDestino: string;
  almacenDestinoSrId: string;
  almacenDestino: string | null;
  nota: string | null;
  estado: EstadoTraspaso;
  conciliacion: EstadoConciliacionTraspaso;
  enviadoAt: string;
  recibidoAt: string | null;
  canceladoAt: string | null;
  conciliadoAt: string | null;
  articulos: number;
  conciliados: number;
}

export interface SucursalTraspaso {
  sucursalId: string;
  sucursal: string;
  zonaHoraria: string;
}

export interface AlmacenTraspaso {
  sucursalId: string;
  almacenOrigenSrId: string;
  almacen: string | null;
}

/** `TraspasosDto`: `GET /inventario/traspasos`. */
export interface Traspasos {
  traspasos: TraspasoResumen[];
  total: number;
  umbralAlertaHoras: number;
  sucursales: SucursalTraspaso[];
  almacenes: AlmacenTraspaso[];
}

/** `EspejoDto`: el renglón de una póliza de SR que concilia un renglón del traspaso. */
export interface EspejoTraspaso {
  polizaId: string;
  folio: string;
  referencia: string | null;
  renglon: number;
  fecha: string;
}

/** `PartidaTraspasoDto`. */
export interface PartidaTraspaso {
  insumoOrigenSrId: string;
  insumo: string | null;
  clave: string | null;
  unidad: string | null;
  cantidad: string;
  costoUnitario: Importe | null;
  importe: Importe | null;
  salida: EspejoTraspaso | null;
  entrada: EspejoTraspaso | null;
}

/** `TraspasoDetalleDto`: `GET /inventario/traspasos/{id}`, `POST` y sus acciones. */
export interface TraspasoDetalle {
  traspaso: TraspasoResumen;
  zonaHoraria: string;
  partidas: PartidaTraspaso[];
  totales: { importe: Importe; sinCosto: number };
}

/** `PolizaTraspasoSrDto`. */
export interface PolizaTraspasoSr {
  polizaId: string;
  folio: string;
  tipo: 'traspaso_salida' | 'traspaso_entrada';
  sucursalId: string;
  sucursal: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  fecha: string;
  cancelada: boolean;
  partidas: number;
}

/** `TraspasoSrDto`: un documento de traspaso de SR (sus pólizas de salida y entrada). */
export interface TraspasoSr {
  referencia: string | null;
  polizas: PolizaTraspasoSr[];
  traspasosPanel: Array<{ id: string; folio: number }>;
}

/** `TraspasosSrDto`: `GET /inventario/traspasos/sr`. */
export interface TraspasosSr {
  traspasos: TraspasoSr[];
  truncado: boolean;
  hayPolizas: boolean;
  sucursales: SucursalTraspaso[];
}

// ---------------------------------------------------------------------------
// F2-125 · Recetas y consumo teórico
// ---------------------------------------------------------------------------

/** `SucursalRecetasDto`. */
export interface SucursalRecetas {
  sucursalId: string;
  sucursal: string;
  /** 0 = el agente nunca mandó recetas de esta sucursal. */
  recetasRecibidas: number;
  /** false = el catálogo de productos nunca cerró una sincronización completa. */
  catalogoProductos: boolean;
}

/** `RenglonRecetaVistaDto`. */
export interface RenglonRecetaVista {
  insumoOrigenSrId: string;
  insumo: string | null;
  unidad: string | null;
  /** 4 decimales, por UNA unidad vendida. */
  cantidad: string;
  costo: Importe | null;
  importe: Importe | null;
}

/** `ProductoRecetaDto`. */
export interface ProductoReceta {
  sucursalId: string;
  productoOrigenSrId: string;
  clave: string | null;
  /** Nulo = receta de un producto que el espejo no tiene. */
  nombre: string | null;
  vigente: boolean;
  enCatalogo: boolean;
  precio: Importe | null;
  conReceta: boolean;
  renglones: RenglonRecetaVista[];
  costo: Importe | null;
  costoIncompleto: boolean;
  /** 1 decimal. */
  porcentajePrecio: string | null;
}

/** `RecetasDto`: `GET /inventario/recetas`. */
export interface Recetas {
  sucursales: SucursalRecetas[];
  productos: ProductoReceta[];
  total: number;
  truncado: boolean;
}

/** `SucursalConsumoDto`. */
export interface SucursalConsumo extends SucursalRecetas {
  /** 0 = nunca mandó pólizas: el real es nulo. */
  polizasRecibidas: number;
  calculada: boolean;
  productosExplotados: number;
}

/** `FilaConsumoDto`. Cantidades a 3 decimales; `porcentaje` a 1. */
export interface FilaConsumo {
  sucursalId: string;
  insumoOrigenSrId: string;
  insumo: string | null;
  unidad: string | null;
  teorico: string;
  real: string | null;
  consumo: string | null;
  merma: string | null;
  ajuste: string | null;
  variacion: string | null;
  porcentaje: string | null;
  sinTeorico: boolean;
  costo: Importe | null;
  importeTeorico: Importe | null;
  importeVariacion: Importe | null;
}

export type MotivoAparte = 'sin_receta' | 'sin_catalogo' | 'ambiguo';

/** `VendidoAparteDto`. */
export interface VendidoAparte {
  sucursalId: string;
  sucursal: string;
  producto: string;
  motivo: MotivoAparte;
  productoOrigenSrId: string | null;
  partidas: number;
  cantidad: string;
  importe: Importe;
}

/** `ConsumoTeoricoDto`: `GET /inventario/consumo-teorico`. */
export interface ConsumoTeorico {
  sucursales: SucursalConsumo[];
  filas: FilaConsumo[];
  aparte: VendidoAparte[];
}

// ---------------------------------------------------------------------------
// F2-126 · Compras, gastos y utilidad
// ---------------------------------------------------------------------------

/** `SucursalComprasDto`. `comprasRecibidas = 0`: el agente nunca mandó compras. */
export interface SucursalCompras {
  sucursalId: string;
  sucursal: string;
  comprasRecibidas: number;
}

/** `ProveedorComprasDto`. `proveedor` nulo = sin catálogo o sin proveedor. */
export interface ProveedorCompras {
  sucursalId: string;
  proveedorOrigenSrId: string | null;
  proveedor: string | null;
  compras: number;
  total: Importe;
}

/** `CompraResumenDto`. Importes sin IVA; `fecha` es un instante UTC. */
export interface CompraResumen {
  id: string;
  sucursalId: string;
  folio: string;
  fecha: string;
  proveedorOrigenSrId: string | null;
  proveedor: string | null;
  almacenOrigenSrId: string | null;
  almacen: string | null;
  total: Importe;
  partidas: number;
  cancelada: boolean;
}

/** `ComprasDto`: `GET /finanzas/compras`. */
export interface Compras {
  sucursales: SucursalCompras[];
  porProveedor: ProveedorCompras[];
  compras: CompraResumen[];
  totalCompras: number;
  truncado: boolean;
  total: Importe;
}

/** `PartidaCompraVistaDto`. */
export interface PartidaCompraVista {
  renglon: number;
  insumoOrigenSrId: string;
  insumo: string | null;
  unidad: string | null;
  cantidad: string;
  costoUnitario: Importe;
  importe: Importe;
}

/** `CompraDetalleDto`: `GET /finanzas/compras/{id}`. */
export interface CompraDetalle extends CompraResumen {
  sucursal: string;
  detalle: PartidaCompraVista[];
}

/** `CategoriaGastoDto`. */
export interface CategoriaGasto {
  id: string;
  nombre: string;
  activa: boolean;
}

/** `GastoDto`. `dia` es el día contable local de la sucursal; monto sin IVA acreditable. */
export interface Gasto {
  id: string;
  sucursalId: string;
  dia: string;
  categoriaId: string;
  categoria: string;
  concepto: string;
  monto: Importe;
  anulado: boolean;
}

/** `GastoCategoriaTotalDto`. */
export interface GastoCategoriaTotal {
  categoriaId: string;
  categoria: string;
  monto: Importe;
}

/** `GastosDto`: `GET /finanzas/gastos`. */
export interface Gastos {
  gastos: Gasto[];
  truncado: boolean;
  total: Importe;
  porCategoria: GastoCategoriaTotal[];
}

/** `CostoVendidoDto`. `importe` nulo = no se pudo calcular (nunca 0 inventado). */
export interface CostoVendido {
  importe: Importe | null;
  completo: boolean;
  insumosSinCosto: number;
  productosSinCosto: number;
  /** Importe de PARTIDAS: con IVA y antes del descuento. Sólo indica cobertura. */
  ventaSinCosto: Importe;
}

/** `EstadoResultadosBaseDto`. Márgenes a 1 decimal, sin `%`. */
export interface EstadoResultadosBase {
  cuentas: number;
  venta: Importe;
  ventaNeta: Importe;
  costo: CostoVendido;
  gastos: Importe;
  compras: Importe;
  utilidadBruta: Importe | null;
  utilidadOperacion: Importe | null;
  margenBruto: string | null;
  margenOperacion: string | null;
  utilidadSobrestimada: boolean;
  sinVentas: boolean;
}

export type MotivoSinCalculo = 'sin_catalogo_productos' | 'sin_recetas';

export interface EstadoResultadosSucursal extends EstadoResultadosBase {
  sucursalId: string;
  sucursal: string;
  motivo: MotivoSinCalculo | null;
}

export interface EstadoResultadosTotal extends EstadoResultadosBase {
  sucursalesSinCalculo: string[];
}

/** `EstadoResultadosDto`: `GET /finanzas/estado-resultados`. */
export interface EstadoResultados {
  sucursales: EstadoResultadosSucursal[];
  total: EstadoResultadosTotal;
  gastosPorCategoria: GastoCategoriaTotal[];
}

// ---------------------------------------------------------------------------
// Proyecciones y sugerido de compra (F2-127): `GET /inventario/proyecciones`
// ---------------------------------------------------------------------------

/** `sin_historial` = menos de 28 días desde su primer movimiento: no se proyecta (nulos). */
export type EstadoProyeccion = 'calculada' | 'sin_historial';

export type AvisoProyeccion = 'sin_foto' | 'fuera_de_foto' | 'foto_atrasada' | 'sin_minimo';

export interface SucursalProyeccion {
  sucursalId: string;
  sucursal: string;
  zonaHoraria: string;
  calculada: boolean;
  /** `sin_polizas` = el agente nunca ha mandado pólizas de inventario. */
  motivo: 'sin_polizas' | null;
  polizasRecibidas: number;
  almacenesConFoto: number;
  hoy: string;
  ventanaDesde: string;
  ventanaHasta: string;
  horizonteDesde: string;
  horizonteHasta: string;
}

export interface FilaProyeccion {
  sucursalId: string;
  sucursal: string;
  almacenOrigenSrId: string;
  almacen: string | null;
  insumoOrigenSrId: string;
  insumo: string | null;
  clave: string | null;
  unidad: string | null;
  estado: EstadoProyeccion;
  diasHistorial: number;
  /** Demanda de las 4 semanas de la ventana, la MÁS RECIENTE primero. */
  semanas: string[] | null;
  proyeccion: string | null;
  existencia: string | null;
  minimo: string | null;
  sugerido: string | null;
  avisos: AvisoProyeccion[];
}

export interface Proyecciones {
  horizonte: number;
  pesos: number[];
  sucursales: SucursalProyeccion[];
  filas: FilaProyeccion[];
  kpis: { filas: number; conSugerido: number; sinHistorial: number };
}

/** F2-100: `ReceptorClienteDto`. */
export interface ReceptorCliente {
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  cp: string;
  usoCfdi: string;
  email: string | null;
}

/** F2-100: `CsdDto`. Sólo METADATA: el .cer, el .key y la contraseña nunca vuelven. */
export interface Csd {
  noCertificado: string;
  rfc: string;
  vigenteDesde: string;
  vigenteHasta: string;
  cargadoAt: string;
}

/** F2-100: `PerfilFiscalDto`. */
export interface PerfilFiscal {
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  cp: string;
  serie: string;
  folioActual: number;
  activo: boolean;
  emisorRegistrado: boolean;
  csd: Csd | null;
  actualizadoAt: string;
}

/** F2-100: `RespuestaPerfilFiscalDto` (`GET /facturacion/perfil-fiscal` y la carga del CSD). */
export interface RespuestaPerfilFiscal {
  perfil: PerfilFiscal | null;
  pacSimulado: boolean;
}

/** F2-100: `GuardarPerfilRespuestaDto` (`PUT /facturacion/perfil-fiscal`). */
export interface GuardarPerfilRespuesta extends RespuestaPerfilFiscal {
  csdQuitado: boolean;
}

/** F2-100: `RegimenFiscalDto` (`GET /facturacion/regimenes-fiscales`). */
export interface RegimenFiscal {
  clave: string;
  descripcion: string;
  fisica: boolean;
  moral: boolean;
}

// --- F2-103: portal público de autofactura -------------------------------------------

/** `PortalPublicoDto`. */
export interface PortalPublico {
  slug: string;
  sucursal: string;
  color: string;
  /** Ruta del logo en el api (relativa a su base); null = sin logo. */
  logoUrl: string | null;
  /** En F2-103 siempre false: la emisión es F2-104. */
  emisionDisponible: boolean;
}

/** `ConsultaCodigoPortalDto`. `ticket` sólo con `pendiente`. */
export interface ConsultaCodigoPortal {
  codigo: string;
  estado: EstadoCodigoFacturacion;
  /** Del api, tal cual (F2-108: con `en_global` ya dice el periodo de la global). */
  mensaje: string;
  /** F2-108: sólo con `en_global`, el periodo de la factura global. */
  periodoGlobal?: string | null;
  ticket: TicketPortal | null;
}

export interface TicketPortal {
  sucursal: string;
  /** UTC. */
  fecha: string;
  zonaHoraria: string;
  total: Importe;
  /** UTC, exclusivo. */
  expiraAt: string;
  /** Null = subtotal + impuestos no suman el total: se muestra sólo el total. */
  desglose: { subtotal: Importe; impuestos: Importe } | null;
}

/** `UsoCfdiDto`. */
export interface UsoCfdi {
  clave: string;
  descripcion: string;
  fisica: boolean;
  moral: boolean;
  regimenes: string[];
}

/** `CatalogosSatDto`. */
export interface CatalogosSat {
  regimenesFiscales: RegimenFiscal[];
  usosCfdi: UsoCfdi[];
}

/** Lo que se captura del receptor (`ReceptorPortalDto`). */
export interface ReceptorPortal {
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  cp: string;
  usoCfdi: string;
  email: string;
}

/** `FacturaPortalDto`: el CFDI emitido (F2-104). `descargas` en nulos hasta F2-105. */
export interface FacturaPortal {
  uuid: string;
  serieFolio: string;
  total: Importe;
  email: string;
  descargas: { xml: string | null; pdf: string | null };
}

/** `SucursalPortalDto` (administración). */
export interface SucursalPortal {
  sucursalId: string;
  sucursal: string;
  sucursalActiva: boolean;
  portal: {
    slug: string;
    color: string;
    activo: boolean;
    tieneLogo: boolean;
    actualizadoAt: string;
  } | null;
}

// ---------------------------------------------------------------------------
// F2-106 · Tablero de facturación (`/facturacion/tablero`, `/cfdis`, `/por-facturar`)
// ---------------------------------------------------------------------------

export interface CifrasCfdi {
  monto: Importe;
  cfdis: number;
}

/** `SucursalTableroDto`. `tasa` con 4 decimales (`"0.6232"`), null sin venta positiva. */
export interface SucursalTablero {
  sucursalId: string;
  nombre: string;
  venta: Importe;
  cuentas: number;
  facturado: Importe;
  cfdis: number;
  /** F2-108: la factura global de la sucursal (NO suma en `facturado` ni en la tasa). */
  global: CifrasCfdi;
  cancelados: CifrasCfdi;
  tasa: string | null;
}

/** `TableroFacturacionDto`. Lo facturado va por fecha de EMISIÓN; la venta, por cierre. */
export interface TableroFacturacion {
  ventas: { venta: Importe; cuentas: number };
  /** A CLIENTES (F2-108: sin la factura global). */
  facturado: CifrasCfdi;
  /** F2-108: facturas globales vigentes emitidas en el periodo, aparte. */
  global: CifrasCfdi;
  cancelados: CifrasCfdi;
  tasa: string | null;
  porFacturar: { cuentas: number; monto: Importe };
  porSucursal: SucursalTablero[];
  porMes: Array<{ mes: string; facturado: Importe; cfdis: number }>;
  porHora: Array<{ hora: number; facturado: Importe; cfdis: number }>;
}

export type EstadoCfdiEmitido = 'vigente' | 'cancelado';

/** `CfdiFilaDto`. */
export interface CfdiFila {
  id: string;
  uuid: string;
  serieFolio: string;
  sucursalId: string;
  sucursal: string;
  receptorRfc: string;
  receptorNombre: string;
  total: Importe;
  estado: EstadoCfdiEmitido;
  emitidoAt: string;
  folioTicket: string | null;
  xml: boolean;
  pdf: boolean;
  /** F2-107: `manual` = factura sin ticket. */
  origen: OrigenCfdi;
  /** Los datos con que se timbró (precargan la refacturación). */
  receptor: ReceptorCfdi;
  /** UUID del CFDI al que éste sustituye (relación 04). */
  sustituyeA: string | null;
  /** UUID de su sustituto ya timbrado. */
  sustituidoPor: string | null;
  /** Vigente con un sustituto vigente: la cancelación 01 sigue pendiente (no suma a lo facturado). */
  sustitucionPendiente: boolean;
  motivoCancelacion: string | null;
  /**
   * F2-109: la última solicitud de cancelación si NO quedó aceptada, o null. `en_proceso` = el SAT
   * espera al receptor (la factura sigue vigente y cuenta); `rechazada` = el receptor la rechazó;
   * `solicitando` = el PAC no confirmó (hay que consultar); `sin_confirmar` (F2-110b) = el PAC no la
   * registró a tiempo: sigue vigente, se puede volver a pedir, y la conciliación la revisa sola.
   */
  cancelacion: CancelacionFila | null;
}

/** `CancelacionFilaDto` (F2-109; `sin_confirmar`, F2-110b). */
export interface CancelacionFila {
  estado: 'solicitando' | 'en_proceso' | 'rechazada' | 'sin_confirmar';
  motivo: string;
  solicitadaAt: string;
  resueltaAt: string | null;
}

/** `ResumenConciliacionDto` (F2-110b): cómo terminó una vuelta de conciliación con el PAC. */
export interface ResumenConciliacion {
  reservas: { revisadas: number; confirmadas: number; liberadas: number; enEspera: number };
  cancelaciones: { revisadas: number; canceladas: number; descartadas: number };
  sustituciones: { revisadas: number; cerradas: number };
  archivos: { revisados: number; recuperados: number };
  /** El PAC falló o no permitió decidir: se reintentan solos. */
  fallidas: number;
  /** Serie-folio confirmados que el PAC ya reporta cancelados: revisar a mano. */
  requierenRevision: string[];
}

/** c_MotivoCancelacion del SAT (F2-109). */
export type MotivoCancelacion = '01' | '02' | '03' | '04';

/** `CancelarCfdiDto` (F2-109): con motivo 01, el UUID del sustituto. */
export interface SolicitudCancelacion {
  motivo: MotivoCancelacion;
  uuidSustitucion?: string;
}

/** `ResultadoCancelacionDto` (F2-109). */
export interface ResultadoCancelacion {
  cfdiId: string;
  uuid: string;
  motivo: MotivoCancelacion;
  estado: 'cancelado' | 'en_proceso';
  mensaje: string | null;
}

/** `ConsultaCancelacionDto` (F2-109): en qué quedó la solicitud tras consultar al PAC. */
export interface ConsultaCancelacion {
  cfdiId: string;
  estado: 'solicitando' | 'en_proceso' | 'aceptada' | 'rechazada' | 'no_procedio';
  mensaje: string | null;
}

/** F2-107; F2-108 agrega `global` (factura a público en general). */
export type OrigenCfdi = 'ticket' | 'manual' | 'global';

/** `ReceptorFilaDto` (F2-107): el receptor como se timbró; el correo puede faltar. */
export interface ReceptorCfdi {
  rfc: string;
  razonSocial: string;
  regimenFiscal: string;
  cp: string;
  usoCfdi: string;
  email: string | null;
}

/** `FacturaManualDto` (F2-107). El total va como texto, nunca número. */
export interface SolicitudFacturaManual {
  empresaId: string;
  sucursalId: string;
  solicitudId: string;
  total: string;
  formaPago: FormaPagoManual;
  receptor: ReceptorCfdi;
}

export type FormaPagoManual = 'efectivo' | 'tarjeta' | 'transferencia';

/** `FacturaEmitidaAdminDto` (F2-107). */
export interface FacturaEmitidaAdmin {
  id: string;
  uuid: string;
  serieFolio: string;
  total: Importe;
  origen: OrigenCfdi;
  email: string | null;
  descargas: { xml: string | null; pdf: string | null };
}

/** `ResultadoRefacturacionDto` (F2-107). */
export interface ResultadoRefacturacion {
  anterior: { id: string; uuid: string; estado: EstadoCfdiEmitido };
  nuevo: { id: string; uuid: string; serieFolio: string; total: Importe };
  cancelacion: 'cancelado' | 'pendiente';
  mensaje: string | null;
}

export interface PaginaCfdis {
  total: number;
  pagina: number;
  porPagina: number;
  cfdis: CfdiFila[];
}

/** `CuentaPorFacturarDto`. */
export interface CuentaPorFacturar {
  chequeId: string;
  folio: string;
  sucursalId: string;
  sucursal: string;
  cerradoAt: string;
  total: Importe;
  codigo: string;
  expiraAt: string;
}

export interface PaginaPorFacturar {
  total: number;
  monto: Importe;
  pagina: number;
  porPagina: number;
  cuentas: CuentaPorFacturar[];
}

/** `EnvioCfdiDto` (F2-105): la bitácora del correo de un CFDI. */
export interface EnvioCfdi {
  cfdiId: string;
  uuid: string;
  serieFolio: string;
  email: string;
  estado: 'enviando' | 'enviado' | 'fallido';
  requiereReintento: boolean;
  intentos: number;
  error: string | null;
  ultimoIntentoAt: string;
}

// ---------------------------------------------------------------------------
// F2-108 · Factura global a público en general.
// ---------------------------------------------------------------------------

export type PeriodicidadGlobal = 'diaria' | 'semanal' | 'mensual';
export type EstadoPeriodoGlobal = 'lista' | 'esperando' | 'en_curso' | 'fuera_de_plazo';

/** `ConfiguracionGlobalDto`. */
export interface ConfiguracionGlobal {
  periodicidad: PeriodicidadGlobal;
  automatica: boolean;
  automaticaDesde: string | null;
  vigencia: { regla: 'fin_de_mes' | 'dias'; dias: number | null };
  /** Por qué la vigencia de los códigos retrasa la global, o null. */
  aviso: string | null;
}

/** `PeriodoGlobalDto`. `hasta` es exclusivo; los instantes en UTC. */
export interface PeriodoGlobal {
  clave: string;
  ultimoDia: string;
  periodicidad: PeriodicidadGlobal;
  etiqueta: string;
  desde: string;
  hasta: string;
  periodicidadSat: string;
  meses: string;
  anio: number;
}

/** `ResumenPeriodoGlobalDto`. */
export interface ResumenPeriodoGlobal extends PeriodoGlobal {
  estado: EstadoPeriodoGlobal;
  tickets: number;
  total: Importe;
  vigentes: number;
  vigentesHasta: string | null;
  globalesPrevias: number;
  /** F2-109: globales CANCELADAS del periodo; con alguna, la automática ya no lo emite sola. */
  globalesCanceladas: number;
}

/** `GlobalEmitidaDto`. */
export interface GlobalEmitida {
  id: string;
  uuid: string | null;
  serieFolio: string;
  estado: 'timbrando' | 'vigente' | 'cancelado';
  total: Importe;
  emitidoAt: string | null;
  etiqueta: string | null;
  periodicidad: PeriodicidadGlobal | null;
  tickets: number;
  conArchivos: boolean;
}

/** `PeriodosGlobalDto`. */
export interface PeriodosGlobal {
  sucursal: { id: string; nombre: string; zonaHoraria: string };
  periodicidad: PeriodicidadGlobal;
  periodos: ResumenPeriodoGlobal[];
  emitidas: GlobalEmitida[];
}

/** `VistaPreviaGlobalDto`. */
export interface VistaPreviaGlobal {
  sucursal: { id: string; nombre: string; zonaHoraria: string };
  periodo: PeriodoGlobal;
  estado: EstadoPeriodoGlobal;
  tickets: Array<{ folio: string; cerradoAt: string; total: Importe }>;
  vigentes: number;
  vigentesHasta: string | null;
  formaPago: string | null;
  subtotal: Importe | null;
  iva: Importe | null;
  total: Importe | null;
  globalesPrevias: number;
}

/** `FacturaGlobalEmitidaDto`. */
export interface FacturaGlobalEmitida {
  id: string;
  uuid: string;
  serieFolio: string;
  total: Importe;
  tickets: number;
  etiqueta: string;
  descargas: { xml: string | null; pdf: string | null };
}

// ---------------------------------------------------------------------------
// F2-110 · Control de folios del PAC (sólo admin_global). Cantidades de folios: enteros.
// ---------------------------------------------------------------------------

export type EstadoSaldoFolios = 'sin_control' | 'ok' | 'bajo' | 'agotado';
export type EstadoPaqueteFolios = 'vigente' | 'por_vencer' | 'agotado' | 'vencido' | 'futuro';

export interface PaqueteFoliosFila {
  id: string;
  cantidad: number;
  compradoAt: string;
  /** Exclusivo: en ese instante ya no ampara nada. */
  venceAt: string;
  nota: string | null;
  consumidos: number;
  restantes: number;
  estado: EstadoPaqueteFolios;
  diasParaVencer: number | null;
}

export interface ConsumoEmpresaFolios {
  empresaId: string;
  empresa: string;
  mesActual: number;
  ultimos12Meses: number;
}

export interface EstadoFolios {
  control: boolean;
  umbralPct: number;
  estado: EstadoSaldoFolios;
  disponible: number;
  vigenteTotal: number;
  enEmision: number;
  sobregiro: number;
  avisoUmbralAt: string | null;
  paquetes: PaqueteFoliosFila[];
  consumoPorEmpresa: ConsumoEmpresaFolios[];
}

export interface ConteoMensualFolios {
  empresaId: string;
  empresa: string;
  mes: string;
  vigentes: number;
  cancelados: number;
  total: number;
  ticket: number;
  manual: number;
  global: number;
  sustitutos: number;
}

export interface ReporteFolios {
  desde: string;
  hasta: string;
  filas: ConteoMensualFolios[];
  totales: Array<{ mes: string; vigentes: number; cancelados: number; total: number }>;
}

// --- Onboarding (F2-147) --------------------------------------------------------------

export interface AltaGuiada {
  nombre: string;
  sucursales: { nombre: string; zonaHoraria: string }[];
  administrador?: { nombre: string; email: string; password: string };
}

/** La key viene en claro UNA sola vez: vive en el estado del asistente, nunca en una caché. */
export interface SucursalConKey extends Sucursal {
  apiKey: string;
}

export interface AltaGuiadaHecha {
  empresa: Empresa;
  sucursales: SucursalConKey[];
  administrador: UsuarioAdmin | null;
}

export type ClavePasoArranque = 'sucursales' | 'llaves' | 'agente' | 'ventas' | 'usuario';

export interface PasoArranque {
  clave: ClavePasoArranque;
  titulo: string;
  hecho: boolean;
  detalle: string;
  pendientes: { sucursalId: string; nombre: string }[];
}

export interface Arranque {
  empresaId: string;
  completo: boolean;
  pasos: PasoArranque[];
  descargaAgente: string | null;
}

// ---------------------------------------------------------------------------
// Panel de plataforma (membresías). Sólo admin_global; `/cuenta/membresia`, cualquiera.
// ---------------------------------------------------------------------------

/** Las claves de color de interfaz que acepta `PUT /plataforma/ajustes`. */
export type ColorAcento =
  'naranja' | 'morado' | 'azul_electrico' | 'verde_azulado' | 'ambar_dorado' | 'magenta' | 'rojo';

export type PeriodicidadPlan = 'mensual' | 'anual';
/** El estado GUARDADO (`EstadoSuscripcion`). */
export type EstadoSuscripcion = 'prueba' | 'activa' | 'suspendida' | 'cancelada';
/** El estado que cuenta (`EstadoMembresia`): `vencida` se calcula en la API. */
export type EstadoMembresia = EstadoSuscripcion | 'vencida';
export type EstadoPagoMes = 'pagado' | 'pendiente' | 'vencido';
export type MetodoPago = 'transferencia' | 'efectivo' | 'tarjeta' | 'otro';

/** `PlanDto`. Dinero en texto con 2 decimales. */
export interface Plan {
  id: string;
  nombre: string;
  descripcion: string | null;
  precioMensual: string;
  periodicidad: PeriodicidadPlan;
  limiteSucursales: number | null;
  activo: boolean;
  clientes: number;
}

/** `SuscripcionDto`. Fechas `AAAA-MM-DD` (días de calendario). */
export interface Suscripcion {
  id: string;
  plan: Omit<Plan, 'clientes'>;
  estado: EstadoSuscripcion;
  estadoEfectivo: EstadoMembresia;
  inicio: string;
  vencimiento: string;
  fechaLimite: string;
  diasGracia: number;
  diaCorte: number;
  notas: string | null;
}

export interface UltimoPago {
  fechaPago: string;
  monto: string;
  moneda: string;
}

/** `ClienteResumenDto`. */
export interface ClienteResumen {
  id: string;
  nombre: string;
  activo: boolean;
  suscripcion: Suscripcion | null;
  ultimoPago: UltimoPago | null;
  sucursales: number;
  agentesConectados: number;
  usuarios: number;
  /** ISO con zona. */
  ultimaVentaRecibidaAt: string | null;
}

export interface ContactoCliente {
  contactoNombre: string | null;
  contactoTelefono: string | null;
  contactoEmail: string | null;
  rfc: string | null;
  notasPlataforma: string | null;
}

/** `PagoDto`. */
export interface PagoSuscripcion {
  id: string;
  empresaId: string;
  monto: string;
  moneda: string;
  fechaPago: string;
  metodo: MetodoPago;
  referencia: string | null;
  periodoDesde: string;
  periodoHasta: string;
  notas: string | null;
  registradoPor: string;
  registradoAt: string;
  anuladoAt: string | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
}

/** `ClienteDetalleDto`. */
export interface ClienteDetalle extends ClienteResumen {
  contacto: ContactoCliente;
  creadaAt: string;
  listaSucursales: {
    id: string;
    nombre: string;
    activo: boolean;
    tieneApiKey: boolean;
    ultimoContactoAt: string | null;
    versionAgente: string | null;
    sistemaPos: SistemaPos | null;
  }[];
  listaUsuarios: {
    id: string;
    nombre: string;
    email: string;
    rol: Rol;
    activo: boolean;
    ultimoAccesoAt: string | null;
  }[];
  pagos: PagoSuscripcion[];
}

/** `AltaClienteDto`. */
export interface AltaCliente extends Partial<ContactoCliente> {
  nombre: string;
  planId: string;
  estado?: 'prueba' | 'activa';
  diaCorte: number;
  diasGracia?: number;
  vencimiento?: string;
  notasSuscripcion?: string | null;
  administrador: { nombre: string; email: string; password: string };
}

/** `RegistrarPagoDto`. */
export interface RegistrarPago {
  monto: string;
  moneda?: string;
  fechaPago: string;
  metodo: MetodoPago;
  referencia?: string | null;
  notas?: string | null;
  periodos?: number;
}

/** `MensualidadDto`: una fila de la pantalla de Pagos. */
export interface Mensualidad {
  empresaId: string;
  empresa: string;
  empresaActiva: boolean;
  plan: string;
  precioMensual: string;
  periodicidad: PeriodicidadPlan;
  diaCorte: number;
  vencimiento: string;
  estadoEfectivo: EstadoMembresia;
  estadoPago: EstadoPagoMes;
  ultimoPago: UltimoPago | null;
}

/** `PagosMesDto`. */
export interface PagosMes {
  mes: string;
  conteos: { todos: number; pagados: number; pendientes: number; vencidos: number };
  cobradoMes: string;
  mensualidades: Mensualidad[];
}

/** `MetricasDto`. */
export interface MetricasPlataforma {
  mrr: string;
  activos: number;
  prueba: number;
  vencidos: number;
  suspendidos: number;
  cancelados: number;
  sinSuscripcion: number;
  ingresosMes: string;
  vencenProximos7Dias: number;
  hoy: string;
}

/** `AdminDto`. */
export interface AdminInterno {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
  ultimoAccesoAt: string | null;
}

/** `CuentaClienteDto`. */
export interface CuentaCliente {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
  activo: boolean;
  empresaId: string;
  empresa: string;
}

/** `EntradaBitacoraDto`. */
export interface EntradaBitacora {
  id: string;
  createdAt: string;
  actorId: string;
  actorEmail: string;
  accion: string;
  empresaId: string | null;
  empresa: string | null;
  recurso: string | null;
  recursoId: string | null;
  antes: unknown;
  despues: unknown;
}

/** `BitacoraDto`. */
export interface Bitacora {
  total: number;
  pagina: number;
  porPagina: number;
  entradas: EntradaBitacora[];
}

/** `MembresiaPropiaDto` dentro de `RespuestaMembresiaDto`. */
export interface MembresiaPropia {
  estado: EstadoMembresia;
  vencimiento: string;
  fechaLimite: string;
  plan: string;
}

// --- MVP: cortes (turnos de SR) y meseros en vivo --------------------------------------

/** `ResumenCorteDto`: una fila de `GET /cortes` y de `GET /cortes/en-curso`. */
export interface ResumenCorte {
  id: string;
  sucursalId: string;
  sucursal: string;
  zonaHoraria: string;
  /** `turnos.idturno` de SoftRestaurant. */
  turnoSr: string;
  /** UTC. */
  aperturaAt: string;
  /** UTC; null = turno abierto. */
  cierreAt: string | null;
  abierto: boolean;
  estacion: string | null;
  fondo: Importe;
  /** Σ total de las cuentas no canceladas cobradas en el turno. */
  venta: Importe;
  cuentas: number;
  ticketPromedio: Importe | null;
  /** Cerrado antes de que el agente mandara turnos: la venta puede estar incompleta. */
  posiblementeIncompleto: boolean;
}

/** `ListaCortesDto` de `GET /cortes`. */
export interface ListaCortes {
  cortes: ResumenCorte[];
  truncado: boolean;
}

export type ConceptoCuadre = 'efectivo' | 'tarjeta' | 'transferencia' | 'vales' | 'credito' | 'total';

/** `RenglonCuadreDto`: lo declarado por el cajero contra lo cobrado. */
export interface RenglonCuadre {
  concepto: ConceptoCuadre;
  declarado: Importe;
  cobrado: Importe | null;
  diferencia: Importe | null;
}

/** `DetalleCorteDto` de `GET /cortes/{id}`. */
export interface DetalleCorte extends ResumenCorte {
  comensales: { total: number; cuentasConDato: number };
  propina: Importe;
  descuentos: { monto: Importe; cuentas: number };
  cancelados: { cuentas: number; monto: Importe };
  formasPago: FormasPago;
  cobrado: Importe;
  cuadre: RenglonCuadre[];
  topProductos: ProductoTop[];
}

/** `MeseroEnVivoDto`: una fila de `GET /ventas/meseros-en-vivo`. */
export interface MeseroEnVivo {
  /** Lugar dentro de SU sucursal por total; null = sin mesero. */
  posicion: number | null;
  sucursalId: string;
  sucursal: string;
  mesero: string | null;
  cobrado: Importe;
  cuentas: number;
  comensales: number;
  ticketPromedio: Importe | null;
  mesasAbiertas: number;
  enCurso: Importe;
  mesasSinTotal: number;
  comensalesEnMesa: number;
  /** cobrado + enCurso. */
  total: Importe;
}

/** `MeserosEnVivoDto` de `GET /ventas/meseros-en-vivo`. */
export interface MeserosEnVivo {
  dia: string;
  sucursales: {
    sucursalId: string;
    nombre: string;
    zonaHoraria: string;
    snapshot: { capturadoAt: string; recibidoAt: string; edadRecepcionSegundos: number } | null;
  }[];
  meseros: MeseroEnVivo[];
  totales: {
    cobrado: Importe;
    cuentas: number;
    enCurso: Importe;
    mesasAbiertas: number;
    mesasSinTotal: number;
    total: Importe;
  };
}
