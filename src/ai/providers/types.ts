export type ModelRequest = {
  systemPrompt: string;
  userInput: string;
  responseFormat: "json";
};

export type ModelResponse = {
  text: string;
  provider: string;
  model: string;
};

export interface ModelProvider {
  readonly name: string;
  readonly model: string;
  generate(request: ModelRequest): Promise<ModelResponse>;
}
