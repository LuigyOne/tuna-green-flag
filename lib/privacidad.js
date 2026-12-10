import crypto from "crypto";

export function hashCedula(cedula) {
  const salt = process.env.CEDULA_HASH_SALT || "tuna_default_salt";
  return crypto
    .createHash("sha256")
    .update(`${cedula.trim()}:${salt}`)
    .digest("hex");
}

export function enmascararCedula(cedula) {
  const limpia = cedula.trim();
  if (limpia.length < 6) return "****";
  return `${limpia.slice(0, 4)}****${limpia.slice(-2)}`;
}