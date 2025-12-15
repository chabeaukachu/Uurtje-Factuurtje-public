export interface LLMClient {
  /**
   * Generic call to an LLM that returns a string (expected to be JSON here).
   * modelHint can be used to select a model name, but is optional.
   */
  call(prompt: { system: string; user: string; modelHint?: string }): Promise<string>;
}
