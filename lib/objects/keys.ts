const CONTROL_CHARACTER = /[\u0000-\u001F\u007F]/;
const MAX_S3_KEY_BYTES = 1024;

export class InvalidRelativeObjectNameError extends Error {
  constructor() {
    super("Object name cannot be empty");
    this.name = "InvalidRelativeObjectNameError";
  }
}

export function assertSafeObjectKey(key: string): string {
  if (key.length === 0) {
    throw new Error("Object key cannot be empty");
  }

  if (CONTROL_CHARACTER.test(key)) {
    throw new Error("Object key cannot contain control characters");
  }

  if (Buffer.byteLength(key, "utf8") > MAX_S3_KEY_BYTES) {
    throw new Error("Object key cannot exceed 1024 UTF-8 bytes");
  }

  return key;
}

function normalizeListingPrefix(prefix: string): string {
  if (!prefix) return "";
  return prefix.endsWith("/") ? prefix : `${prefix}/`;
}

export function relativeObjectBasename(relativeName: string): string {
  const trimmed = relativeName.trim().replace(/^\/+/, "");
  if (!trimmed) throw new InvalidRelativeObjectNameError();

  const base = trimmed.split("/").filter(Boolean).at(-1);
  if (!base) throw new InvalidRelativeObjectNameError();

  return base;
}

export function objectKeyUnderPrefix(prefix: string, relativeName: string): string {
  const basename = relativeObjectBasename(relativeName);
  const normalizedPrefix = normalizeListingPrefix(prefix);
  const key = normalizedPrefix ? `${normalizedPrefix}${basename}` : basename;

  return assertSafeObjectKey(key);
}

export function toPrefixMarkerKey(prefix: string): string {
  const normalized = prefix.endsWith("/") ? prefix : `${prefix}/`;

  return assertSafeObjectKey(normalized);
}