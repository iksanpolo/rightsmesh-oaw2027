import {seal, unseal} from "./personal.mjs";
import {MAX_VAULT_JSON, parseVaultJson} from "./desk-vault.mjs";

const schema = "rightsmesh-encrypted-evidence/v1";
export const MAX_PORTABLE_BYTES = 4_000_000;

export function receiptCounts(entries) {
  return {
    receipts: entries.length,
    withRecord: entries.filter(entry => entry.record).length,
    withStatus: entries.filter(entry => entry.statusSnapshot).length
  };
}

function portablePassword(password) {
  if (typeof password !== "string" || password.trim().length < 12) throw Error("Missing passphrase");
  // Separate file keys from local snapshot keys even if a passphrase is reused.
  return schema + "\u0000" + password;
}

export async function encryptVault(bundle, password) {
  const encrypted = await seal({requests: [], bundle}, portablePassword(password));
  const output = JSON.stringify({schema, encrypted: JSON.parse(encrypted)});
  if (output.length > MAX_PORTABLE_BYTES) throw Error("File too large");
  return output;
}

export async function readVault(text, password, allowPlain = () => false) {
  if (typeof text !== "string" || text.length > MAX_PORTABLE_BYTES) throw Error("File too large");
  const file = JSON.parse(text);
  if (file?.schema !== schema) {
    if (text.length > MAX_VAULT_JSON || !parseVaultJson(text).ok) throw Error("Invalid Vault");
    return allowPlain() ? text : null;
  }
  const parts = file.encrypted;
  if (Object.keys(file).length !== 2 || !Array.isArray(parts) || parts.length !== 4 ||
      parts[0] !== 1 || parts.slice(1).some(part => typeof part !== "string") ||
      parts[1].length !== 24 || parts[2].length !== 16) throw Error("Invalid encrypted file");
  const payload = await unseal(JSON.stringify(parts), portablePassword(password));
  if (payload.requests.length) throw Error("Expected only Vault receipts");
  return JSON.stringify(payload.bundle);
}
