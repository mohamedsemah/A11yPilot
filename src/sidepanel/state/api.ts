import { RuntimeLogger } from "@/instrumentation/runtimeLogger";
import { ResponseMessageSchema, type RequestMessage, type ResponseMessage } from "@/shared/messages";
import { ExtensionStorage } from "@/shared/storage";

const runtimeLogger = new RuntimeLogger("sidepanel/api", new ExtensionStorage(), { persist: true });

export const sendBackgroundMessage = async (message: RequestMessage): Promise<ResponseMessage> => {
  runtimeLogger.debug("background-message-send", { kind: message.kind });
  const raw = await chrome.runtime.sendMessage(message);
  const parsed = ResponseMessageSchema.safeParse(raw);
  if (!parsed.success) {
    runtimeLogger.error("background-message-invalid-response", { kind: message.kind });
    return {
      kind: "aw:error",
      code: "INVALID_BACKGROUND_RESPONSE",
      message: "Background response failed schema validation."
    };
  }
  runtimeLogger.debug("background-message-response", { requestKind: message.kind, responseKind: parsed.data.kind });
  return parsed.data;
};

export const getActiveTabId = async (): Promise<number | null> => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  runtimeLogger.debug("active-tab-requested", { tabId: tab?.id ?? null });
  return tab?.id ?? null;
};
