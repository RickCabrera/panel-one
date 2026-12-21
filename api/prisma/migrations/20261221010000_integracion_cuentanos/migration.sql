-- Integración con Cuéntanos: llave de solo lectura por sucursal (en la base sólo su SHA-256).
ALTER TABLE "sucursales" ADD COLUMN "cuentanos_key_hash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "sucursales_cuentanos_key_hash_key" ON "sucursales"("cuentanos_key_hash");

-- CHECK escrito a mano (Prisma no lo modela): sólo un SHA-256 hex, nunca la llave en claro.
ALTER TABLE "sucursales" ADD CONSTRAINT "sucursales_cuentanos_key_hash_check"
    CHECK ("cuentanos_key_hash" IS NULL OR "cuentanos_key_hash" ~ '^[0-9a-f]{64}$');
