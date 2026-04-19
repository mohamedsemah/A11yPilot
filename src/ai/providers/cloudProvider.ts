import type { ModelProvider, ModelRequest, ModelResponse } from "./types";

export type CloudProviderOptions = {
  endpoint: string;
  apiKey: string;
  model: string;
};

export class CloudProvider implements ModelProvider {
  readonly name = "cloud";
  readonly model: string;

  constructor(private readonly options: CloudProviderOptions) {
    this.model = options.model;
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const response = await fetch(this.options.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.options.apiKey}`
      },
      body: JSON.stringify({
        model: this.options.model,
        input: [
          { role: "system", content: request.systemPrompt },
          { role: "user", content: request.userInput }
        ],
        response_format: { type: "json_object" }
      })
    });
    if (!response.ok) {
      throw new Error(`Cloud provider error ${response.status}`);
    }
    const payload = (await response.json()) as unknown;
    const text = extractJsonText(payload);
    if (!text) {
      throw new Error("Cloud provider returned an unsupported response shape.");
    }
    return { text, provider: this.name, model: this.options.model };
  }
}

const extractJsonText = (payload: unknown): string | null => {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as Record<string, unknown>;
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text;

  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = choices[0] as Record<string, unknown> | undefined;
  if (!first) return null;
  const message = first.message as Record<string, unknown> | undefined;
  if (!message) return null;
  const content = message.content;

  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const joined = content
      .map((part) => (typeof part === "string" ? part : (part as Record<string, unknown>)?.text))
      .filter((part): part is string => typeof part === "string")
      .join("\n")
      .trim();
    return joined || null;
  }
  return null;
};
