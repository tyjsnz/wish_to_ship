export type LogLevel = "info" | "warn" | "error";

const REDACTED = "[REDACTED]";
const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|email|phone|contact|api[_-]?key/i;

function sanitize(
  value: unknown,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name };
  }
  if (depth > 4) {
    return "[TRUNCATED]";
  }
  if (seen.has(value)) {
    return "[CIRCULAR]";
  }

  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item, depth + 1, seen));
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? REDACTED : sanitize(item, depth + 1, seen),
    ]),
  );
}

export function redactLogFields(
  fields: Record<string, unknown>,
): Record<string, unknown> {
  return sanitize(fields, 0, new WeakSet()) as Record<string, unknown>;
}

function write(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown>,
) {
  const entry = {
    ...redactLogFields(fields),
    timestamp: new Date().toISOString(),
    level,
    event,
  };
  const line = `${JSON.stringify(entry)}\n`;

  if (level === "error") {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

export const logger = {
  info(event: string, fields: Record<string, unknown> = {}) {
    write("info", event, fields);
  },
  warn(event: string, fields: Record<string, unknown> = {}) {
    write("warn", event, fields);
  },
  error(event: string, fields: Record<string, unknown> = {}) {
    write("error", event, fields);
  },
};
