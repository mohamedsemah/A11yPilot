import { ExtensionStorage } from "@/shared/storage";
import { type InstrumentationEvent, InstrumentationEventSchema } from "@/shared/schemas";
import { InstrumentationExportSchema } from "./schemas";
import { uid } from "@/shared/utils";

export class InstrumentationLogger {
  constructor(private readonly storage: ExtensionStorage) {}

  async log(type: InstrumentationEvent["type"], payload: Record<string, unknown> = {}, context?: { tabId?: number; domain?: string }): Promise<void> {
    const event = InstrumentationEventSchema.parse({
      id: uid("evt"),
      type,
      timestamp: Date.now(),
      tabId: context?.tabId,
      domain: context?.domain,
      payload
    });
    await this.storage.appendInstrumentationEvent(event);
  }

  async export(): Promise<string> {
    const events = await this.storage.listInstrumentationEvents();
    const runtimeLogs = await this.storage.listRuntimeLogs();
    return JSON.stringify(
      InstrumentationExportSchema.parse({
        exportedAt: Date.now(),
        schemaVersion: 2,
        events,
        runtimeLogs
      }),
      null,
      2
    );
  }
}
