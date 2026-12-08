import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Comparação em tempo constante para strings de tamanhos arbitrários. */
export function safeEqual(a: string, b: string): boolean {
  const digestA = createHash("sha256").update(a).digest();
  const digestB = createHash("sha256").update(b).digest();
  return timingSafeEqual(digestA, digestB);
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Token aleatório de 256 bits, seguro para URL. */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}
