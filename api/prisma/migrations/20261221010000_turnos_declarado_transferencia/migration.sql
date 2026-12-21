-- Transferencias declaradas al cerrar el turno. SR no tiene ese concepto: el agente no lo manda y
-- queda en 0; Yo Atiendo lo manda (extensión del contrato, docs/esquema-sr.md §13).
ALTER TABLE "turnos" ADD COLUMN "declarado_transferencia" DECIMAL(12,2) NOT NULL DEFAULT 0;
