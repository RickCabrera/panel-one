import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';

import type { AgenteAutenticado } from '../auth/request-autenticado';
import { Reloj } from '../comun/reloj';
import { esFacturable, GeneradorCodigo } from '../facturacion/codigo';
import type {
  DatosCheque,
  DatosEstado,
  DatosPago,
  DatosPartida,
  DatosTurno,
  EscrituraSucursal,
} from '../scope/escritura-sucursal';
import { ScopedPrismaService } from '../scope/scoped-prisma.service';
import { AvisosTiempoReal, type CambiosIngesta } from '../tiempo-real/avisos';
import { chequeCanonico } from './canonico';
import {
  CabeceraEventoDto,
  DatosChequeDto,
  DatosHeartbeatDto,
  DatosSnapshotDto,
  DatosTurnoDto,
  type RechazoDto,
  type ResultadoIngestaDto,
} from './dto/ingesta.dto';
import { cantidad, derivarFormaPago, dinero, fechaUtc } from './normalizar';

type EventoNormalizado =
  | {
      tipo: 'cheque';
      folioSr: string;
      datos: DatosCheque;
      partidas: DatosPartida[];
      pagos: DatosPago[];
    }
  | { tipo: 'snapshot'; capturadoAt: Date; payload: Prisma.InputJsonValue }
  | { tipo: 'heartbeat'; estado: DatosEstado }
  | { tipo: 'turno'; turnoSr: string; datos: DatosTurno };

type Resultado<T> = { ok: true; valor: T } | { ok: false; motivo: string };

/** Un importe que al redondear ya no cabe en NUMERIC(12,2): el evento no se puede guardar nunca. */
class FueraDeRango extends Error {}

/**
 * Códigos de Prisma que son fallas TRANSITORIAS: reenviar más tarde puede
 * funcionar. Todo lo demás (desbordamiento, CHECK, FK, un bug nuestro) es
 * determinista y se rechaza con `reintentable: false`, para que el agente no
 * lo reenvíe en bucle.
 * - P1001/P1002/P1008/P1017: base inalcanzable, timeout, conexión cerrada.
 * - P2024: sin conexiones libres en el pool.
 * - P2028: la transacción interactiva expiró o se cerró.
 * - P2034: conflicto de escritura / deadlock.
 * - P2002: choque de unique. Pasa con dos lotes en vuelo creando el mismo
 *   cheque o snapshot: al reenviarlo, el upsert encuentra la fila y actualiza.
 */
const CODIGOS_TRANSITORIOS: ReadonlySet<string> = new Set([
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'P2002',
  'P2024',
  'P2028',
  'P2034',
]);

export function esTransitorio(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return CODIGOS_TRANSITORIOS.has(err.code);
  }
  return (
    err instanceof Prisma.PrismaClientInitializationError ||
    err instanceof Prisma.PrismaClientRustPanicError
  );
}

/**
 * La ingesta del agente (F1-031). Un lote se procesa en orden, UNA transacción
 * por evento: el que es inválido o falla se rechaza solo y los demás se
 * guardan. Todo va por `ScopedPrismaService.deSucursal(agente)`: la sucursal y
 * la empresa salen de la API key, nunca del payload.
 *
 * Idempotencia: reenviar un evento ya guardado deja la base EXACTAMENTE igual
 * (ni ids de partidas, ni `updated_at`): si lo que llega es idéntico a lo que
 * hay, no se escribe. Si cambió, el cheque se reemplaza por completo.
 *
 * Contacto (F1-061): todo lote cuyo sobre pasó la validación registra "el
 * agente nos habló ahora" (reloj del servidor) en `agente_contacto`, aunque
 * todos sus eventos salgan rechazados: el agente está vivo. Ese registro NO es
 * dato de la ingesta y queda fuera de la idempotencia A PROPÓSITO: un reenvío
 * lo mueve, porque el agente sí nos volvió a hablar. Los datos (cheques,
 * partidas, pagos, snapshots, `agente_estado`) siguen idénticos.
 *
 * Tiempo real (F2-142): si el lote guardó algún snapshot o cheque, al FINAL (con todas sus
 * transacciones ya confirmadas) se avisa por el socket. El aviso no escribe nada, así que no
 * toca la idempotencia (un reenvío avisa otra vez y el panel relee lo mismo), y si falla se
 * loguea sin cambiar la respuesta.
 */
@Injectable()
export class IngestaService {
  private readonly log = new Logger(IngestaService.name);

  constructor(
    private readonly datos: ScopedPrismaService,
    private readonly reloj: Reloj,
    private readonly generador: GeneradorCodigo,
    private readonly avisos: AvisosTiempoReal,
  ) {}

  async procesarLote(
    agente: AgenteAutenticado,
    eventos: readonly unknown[],
  ): Promise<ResultadoIngestaDto> {
    const escritura = this.datos.deSucursal(agente);
    const procesados: string[] = [];
    const rechazados: RechazoDto[] = [];
    const cambios: CambiosIngesta = { mesas: false, cheques: false };

    await this.registrarContacto(escritura, agente);
    for (const [indice, evento] of eventos.entries()) {
      const id = idDe(evento);
      const normalizado = await validarYNormalizar(evento);
      if (!normalizado.ok) {
        rechazados.push({ id, indice, motivo: normalizado.motivo, reintentable: false });
        continue;
      }
      try {
        await this.aplicar(escritura, agente, normalizado.valor);
        // La cabecera validada ya exigió un id de 1..64 caracteres.
        procesados.push(id as string);
        if (normalizado.valor.tipo === 'snapshot') cambios.mesas = true;
        if (normalizado.valor.tipo === 'cheque') cambios.cheques = true;
      } catch (err) {
        const reintentable = esTransitorio(err);
        this.log.error(
          `Evento ${indice} (${normalizado.valor.tipo}) de la sucursal ${agente.sucursalId} ` +
            `no se guardó (reintentable=${reintentable}): ${describir(err)}`,
        );
        rechazados.push({
          id,
          indice,
          reintentable,
          motivo: reintentable
            ? 'Falla transitoria al guardar el evento; reenviarlo más tarde.'
            : 'El evento no se pudo guardar y reenviarlo va a fallar igual.',
        });
      }
    }
    this.avisar(agente, cambios);
    return { procesados, rechazados };
  }

  private avisar(agente: AgenteAutenticado, cambios: CambiosIngesta): void {
    if (!cambios.mesas && !cambios.cheques) return;
    try {
      this.avisos.avisarIngesta(agente.empresaId, agente.sucursalId, cambios);
    } catch (err) {
      this.log.error(
        `No se avisó en tiempo real la ingesta de la sucursal ${agente.sucursalId}: ${describir(err)}`,
      );
    }
  }

  /**
   * Si falla, se loguea y el lote sigue: los datos importan más que la marca de
   * conexión, y el siguiente lote la vuelve a intentar.
   */
  private async registrarContacto(
    escritura: EscrituraSucursal,
    agente: AgenteAutenticado,
  ): Promise<void> {
    try {
      const ahora = new Date(this.reloj.ahora());
      await escritura.enTransaccion((ops) => ops.registrarContacto(ahora));
    } catch (err) {
      this.log.error(
        `No se registró el contacto del agente de la sucursal ${agente.sucursalId}: ${describir(err)}`,
      );
    }
  }

  private aplicar(
    escritura: EscrituraSucursal,
    agente: AgenteAutenticado,
    evento: EventoNormalizado,
  ): Promise<void> {
    switch (evento.tipo) {
      case 'cheque':
        return escritura.enTransaccion(async (ops) => {
          const guardado = await ops.leerCheque(evento.folioSr);
          const entrante = { ...evento.datos, partidas: evento.partidas, pagos: evento.pagos };
          // Reenvío idéntico: el cheque no se toca.
          const chequeId =
            guardado && chequeCanonico(guardado) === chequeCanonico(entrante)
              ? guardado.id
              : await ops.guardarCheque(
                  evento.folioSr,
                  evento.datos,
                  evento.partidas,
                  evento.pagos,
                );
          // F2-101: el código corto de facturación, en la MISMA transacción pero aislado en un
          // savepoint (una falla suya no tumba la venta). También en el reenvío idéntico: si el
          // cheque ya tiene código no escribe nada, y si no lo tiene (falló antes, o es anterior
          // a la migración) lo crea.
          if (evento.datos.cerradoAt !== null && esFacturable(evento.datos)) {
            const r = await ops.intentarCodigoFacturacion(chequeId, evento.datos.cerradoAt, () =>
              this.generador.generar(),
            );
            if (!r.ok) {
              this.log.error(
                `Cheque ${evento.folioSr} de la sucursal ${agente.sucursalId} guardado SIN código ` +
                  `de facturación (se reintenta en su siguiente reenvío): ${motivoSinDatos(r.error)}`,
              );
            }
          }
        });
      case 'snapshot':
        return escritura.enTransaccion(async (ops) => {
          await ops.guardarSnapshot(evento.capturadoAt, evento.payload);
          await ops.purgarSnapshots(new Date());
        });
      case 'turno':
        return escritura.enTransaccion(async (ops) => {
          // Reenvío idéntico: el turno no se toca (ni `updated_at`).
          const guardado = await ops.leerTurno(evento.turnoSr);
          if (guardado && mismoTurno(guardado, evento.datos)) {
            return;
          }
          await ops.guardarTurno(evento.turnoSr, evento.datos);
        });
      case 'heartbeat':
        return escritura.enTransaccion(async (ops) => {
          const actual = await ops.leerEstado();
          const nuevo: DatosEstado = {
            ...evento.estado,
            // Un heartbeat sin lectura no borra la última lectura conocida.
            ultimaLecturaAt: evento.estado.ultimaLecturaAt ?? actual?.ultimaLecturaAt ?? null,
          };
          if (actual) {
            const llegoTarde =
              actual.ultimaLecturaAt !== null &&
              nuevo.ultimaLecturaAt !== null &&
              nuevo.ultimaLecturaAt < actual.ultimaLecturaAt;
            if (llegoTarde || mismoEstado(actual, nuevo)) {
              return;
            }
          }
          await ops.guardarEstado(nuevo);
        });
    }
  }
}

function idDe(evento: unknown): string | null {
  if (evento !== null && typeof evento === 'object') {
    const id = (evento as { id?: unknown }).id;
    if (typeof id === 'string' && id.length > 0 && id.length <= 64) {
      return id;
    }
  }
  return null;
}

/** El turno guardado contra el que llega, ya normalizados (fechas al ms, importes a 2 decimales). */
function mismoTurno(a: DatosTurno, b: DatosTurno): boolean {
  return (
    a.aperturaAt.getTime() === b.aperturaAt.getTime() &&
    (a.cierreAt?.getTime() ?? null) === (b.cierreAt?.getTime() ?? null) &&
    a.estacion === b.estacion &&
    a.fondo.equals(b.fondo) &&
    a.declaradoEfectivo.equals(b.declaradoEfectivo) &&
    a.declaradoTarjeta.equals(b.declaradoTarjeta) &&
    a.declaradoVales.equals(b.declaradoVales) &&
    a.declaradoCredito.equals(b.declaradoCredito) &&
    a.declaradoTransferencia.equals(b.declaradoTransferencia)
  );
}

/** `a` es lo guardado: en la tabla `version_agente` admite nulo. */
function mismoEstado(
  a: { [K in keyof DatosEstado]: DatosEstado[K] | null },
  b: DatosEstado,
): boolean {
  return (
    a.versionAgente === b.versionAgente &&
    a.versionSr === b.versionSr &&
    a.ultimoError === b.ultimoError &&
    a.tamanoCola === b.tamanoCola &&
    a.latenciaQueryMs === b.latenciaQueryMs &&
    (a.ultimaLecturaAt?.getTime() ?? null) === (b.ultimaLecturaAt?.getTime() ?? null)
  );
}

/**
 * El motivo de una falla del código de facturación SIN datos del ticket ni el código: un error
 * de Postgres por CHECK trae la fila completa en su detalle, así que de Prisma sólo va el código
 * de error.
 */
function motivoSinDatos(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const pg = (err.meta as { code?: unknown } | undefined)?.code;
    return `Prisma ${err.code}${typeof pg === 'string' ? ` (Postgres ${pg})` : ''}`;
  }
  // El resto de los errores de Prisma (validación, desconocido, pánico) pueden repetir los
  // argumentos de la consulta en su mensaje: sólo el nombre de la clase.
  if (
    err instanceof Prisma.PrismaClientUnknownRequestError ||
    err instanceof Prisma.PrismaClientValidationError ||
    err instanceof Prisma.PrismaClientRustPanicError ||
    err instanceof Prisma.PrismaClientInitializationError
  ) {
    return `Prisma (${err.name})`;
  }
  return err instanceof Error ? `${err.name}: ${err.message}` : 'error sin detalle';
}

function describir(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    return `${err.code} ${err.message}`;
  }
  return err instanceof Error ? err.message : String(err);
}

// ---------------------------------------------------------------------------
// validación y normalización de un evento
// ---------------------------------------------------------------------------

async function validarComo<T extends object>(
  clase: ClassConstructor<T>,
  plano: unknown,
  prefijo: string,
): Promise<Resultado<T>> {
  const instancia = plainToInstance(clase, plano);
  const errores = await validate(instancia, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });
  if (errores.length > 0) {
    return { ok: false, motivo: aplanar(errores, prefijo).join('; ') };
  }
  return { ok: true, valor: instancia };
}

/** `datos.partidas.0.total: total debe ser...`: la ruta completa de cada error. */
function aplanar(errores: ValidationError[], prefijo: string): string[] {
  return errores.flatMap((e) => {
    const ruta = prefijo ? `${prefijo}.${e.property}` : e.property;
    const propios = Object.values(e.constraints ?? {}).map((m) => `${ruta}: ${m}`);
    return [...propios, ...aplanar(e.children ?? [], ruta)];
  });
}

async function validarYNormalizar(evento: unknown): Promise<Resultado<EventoNormalizado>> {
  const cabecera = await validarComo(CabeceraEventoDto, evento, '');
  if (!cabecera.ok) {
    return cabecera;
  }
  const { tipo, datos } = cabecera.valor;
  try {
    switch (tipo) {
      case 'cheque': {
        const r = await validarComo(DatosChequeDto, datos, 'datos');
        return r.ok ? { ok: true, valor: normalizarCheque(r.valor) } : r;
      }
      case 'snapshot': {
        const r = await validarComo(DatosSnapshotDto, datos, 'datos');
        return r.ok ? { ok: true, valor: normalizarSnapshot(r.valor) } : r;
      }
      case 'heartbeat': {
        const r = await validarComo(DatosHeartbeatDto, datos, 'datos');
        return r.ok ? { ok: true, valor: normalizarHeartbeat(r.valor) } : r;
      }
      case 'turno': {
        const r = await validarComo(DatosTurnoDto, datos, 'datos');
        return r.ok ? { ok: true, valor: normalizarTurno(r.valor) } : r;
      }
    }
  } catch (err) {
    if (err instanceof FueraDeRango) {
      return { ok: false, motivo: err.message };
    }
    throw err;
  }
}

function importe(ruta: string, texto: string): Prisma.Decimal {
  const valor = dinero(texto);
  if (valor === null) {
    throw new FueraDeRango(`${ruta}: el importe ${texto} no cabe en NUMERIC(12,2) al redondear`);
  }
  return valor;
}

function normalizarCheque(d: DatosChequeDto): EventoNormalizado {
  return {
    tipo: 'cheque',
    folioSr: d.folioSr,
    datos: {
      folio: d.folio,
      abiertoAt: fechaUtc(d.abiertoAt),
      cerradoAt: d.cerradoAt ? fechaUtc(d.cerradoAt) : null,
      mesa: d.mesa ?? null,
      mesero: d.mesero ?? null,
      comensales: d.comensales ?? null,
      // Tal cual (el catálogo tampoco recorta `origenSrId`, y el cruce es exacto); sólo espacios
      // = sin cliente.
      clienteOrigenSrId: d.clienteOrigenSrId?.trim() ? d.clienteOrigenSrId : null,
      // F2-233: misma regla que el cliente (tal cual; sólo espacios = sin área).
      areaOrigenSrId: d.areaOrigenSrId?.trim() ? d.areaOrigenSrId : null,
      // MVP de cortes: misma regla (tal cual; sólo espacios = sin turno).
      turnoSr: d.turnoSr?.trim() ? d.turnoSr : null,
      subtotal: importe('datos.subtotal', d.subtotal),
      impuestos: importe('datos.impuestos', d.impuestos),
      descuentos: importe('datos.descuentos', d.descuentos),
      propina: importe('datos.propina', d.propina),
      total: importe('datos.total', d.total),
      cancelado: d.cancelado,
    },
    partidas: d.partidas.map((p, i) => ({
      producto: p.producto,
      categoria: p.categoria ?? null,
      cantidad: cantidad(p.cantidad),
      precioUnit: importe(`datos.partidas.${i}.precioUnit`, p.precioUnit),
      total: importe(`datos.partidas.${i}.total`, p.total),
      modificadores: (p.modificadores ?? []).map((m, j) => ({
        nombre: m.nombre,
        precio: importe(`datos.partidas.${i}.modificadores.${j}.precio`, m.precio).toFixed(2),
      })),
    })),
    pagos: d.pagos.map((p, i) => ({
      forma: derivarFormaPago(p.formaRaw),
      formaRaw: p.formaRaw,
      monto: importe(`datos.pagos.${i}.monto`, p.monto),
    })),
  };
}

function normalizarSnapshot(d: DatosSnapshotDto): EventoNormalizado {
  return {
    tipo: 'snapshot',
    capturadoAt: fechaUtc(d.capturadoAt),
    payload: { mesas: d.mesas } as Prisma.InputJsonValue,
  };
}

function normalizarHeartbeat(d: DatosHeartbeatDto): EventoNormalizado {
  return {
    tipo: 'heartbeat',
    estado: {
      versionAgente: d.versionAgente,
      versionSr: d.versionSr ?? null,
      ultimaLecturaAt: d.ultimaLecturaAt ? fechaUtc(d.ultimaLecturaAt) : null,
      ultimoError: d.ultimoError ?? null,
      tamanoCola: d.tamanoCola ?? null,
      latenciaQueryMs: d.latenciaQueryMs ?? null,
    },
  };
}

function normalizarTurno(d: DatosTurnoDto): EventoNormalizado {
  return {
    tipo: 'turno',
    turnoSr: d.turnoSr,
    datos: {
      aperturaAt: fechaUtc(d.aperturaAt),
      cierreAt: d.cierreAt ? fechaUtc(d.cierreAt) : null,
      estacion: d.estacion?.trim() ? d.estacion : null,
      fondo: importe('datos.fondo', d.fondo),
      declaradoEfectivo: importe('datos.declaradoEfectivo', d.declaradoEfectivo),
      declaradoTarjeta: importe('datos.declaradoTarjeta', d.declaradoTarjeta),
      declaradoVales: importe('datos.declaradoVales', d.declaradoVales),
      declaradoCredito: importe('datos.declaradoCredito', d.declaradoCredito),
      // Ausente (el agente de SR nunca lo manda) = 0.00: así un reenvío idéntico sigue sin escribir.
      declaradoTransferencia: importe(
        'datos.declaradoTransferencia',
        d.declaradoTransferencia ?? '0',
      ),
    },
  };
}
