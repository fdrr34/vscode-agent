import type { ILlmProvider, ISecretStore } from '../../domain/interfaces';
import type { ProviderProfile } from '../../shared/protocol';
import { OllamaProvider } from './ollamaProvider';
import { OpenAiCompatibleProvider } from './openaiCompatibleProvider';

export class ProviderFactory {
  public readonly ollamaDiscovery = new OllamaProvider();
  public constructor(private readonly secretStore: ISecretStore) {}
  public async createProvider(profile: ProviderProfile): Promise<ILlmProvider> {
    if (profile.kind === 'ollama') return new OllamaProvider();
    return new OpenAiCompatibleProvider(await this.secretStore.getApiKey(profile.id));
  }
}
