import { ExtensionStorage } from "@/shared/storage";
import { RuntimeLogEntrySchema, type RuntimeLogEntry, type RuntimeLogLevel } from "@/shared/schemas";
import { uid } from "@/shared/utils";

type RuntimeLoggerOptions = {
  persist?: boolean;
};

const MAX_DEPTH = 4;
const MAX_ARRAY_ITEMS = 12;
const MAX_STRING_LENGTH = 500;
const SUPPRESSED_RUNTIME_LOG_WARNINGS = new Set<string>();

export class RuntimeLogger {
  constructor(
    private readonly scope: string,
    private readonly storage?: ExtensionStorage,
    private readonly options: RuntimeLoggerOptions = {}
  ) {}

  child(suffix: string): RuntimeLogger {
    return new RuntimeLogger(`${this.scope}/${suffix}`, this.storage, this.options);
  }

  debug(event: string, context?: Record<string, unknown>): void {
    this.write("debug", event, context);
  }

  info(event: string, context?: Record<string, unknown>): void {
    this.write("info", event, context);
  }

  warn(event: string, context?: Record<string, unknown>): void {
    this.write("warn", event, context);
  }

  error(event: string, context?: Record<string, unknown>): void {
    this.write("error", event, context);
  }

  private write(level: RuntimeLogLevel, event: string, context: Record<string, unknown> = {}): void {
    const entry = RuntimeLogEntrySchema.parse({
      id: uid("log"),
      timestamp: Date.now(),
      level,
      scope: this.scope,
      event,
      context: sanitizeValue(context, 0) as Record<string, unknown>
    });

    const consoleMethod = level === "error" ? console.error : level === "warn" ? console.warn : level === "info" ? console.info : console.debug;
    consoleMethod(`[A11yPilot][${entry.scope}] ${entry.event}`, entry.context);

    if (!this.options.persist || !this.storage || !isRuntimeAvailable()) {
      return;
    }

    void this.storage.appendRuntimeLog(entry).catch((error) => {
      if (isExtensionContextInvalidatedError(error) || isAmbiguousContextObject(error)) {
        return;
      }
      const key = `${this.scope}:${event}`;
      if (SUPPRESSED_RUNTIME_LOG_WARNINGS.has(key)) {
        return;
      }
      SUPPRESSED_RUNTIME_LOG_WARNINGS.add(key);
      console.warn("[A11yPilot][runtime-logger] Failed to persist runtime log.", {
        scope: this.scope,
        event,
        error: extractErrorMessage(error)
      });
    });
  }
}

const sanitizeValue = (value: unknown, depth: number): unknown => {
  if (value === null || value === undefined) {
    return value;
  }

  if (depth >= MAX_DEPTH) {
    return "[max-depth]";
  }

  if (typeof value === "string") {
    return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}...` : value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack?.slice(0, MAX_STRING_LENGTH)
    };
  }

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeValue(item, depth + 1));
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(record)
        .slice(0, 20)
        .map(([key, entryValue]) => [key, sanitizeValue(entryValue, depth + 1)])
    );
  }

  return String(value);
};

const extractErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    const maybeMessage = (error as { message?: unknown }).message;
    if (typeof maybeMessage === "string") return maybeMessage;
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
  return String(error);
};

const isExtensionContextInvalidatedError = (error: unknown): boolean => {
  const message = extractErrorMessage(error).toLowerCase();
  return (
    message.includes("extension context invalidated") ||
    message.includes("context invalidated") ||
    message.includes("receiving end does not exist")
  );
};

const isAmbiguousContextObject = (error: unknown): boolean => {
  const message = extractErrorMessage(error).trim().toLowerCase();
  return message === "[object object]" || message === "{}";
};

const isRuntimeAvailable = (): boolean => {
  try {
    return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
};
