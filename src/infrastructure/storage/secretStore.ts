import type * as vscode from 'vscode';
import type { ISecretStore } from '../../domain/interfaces';
const KEY_PREFIX = 'forgeAgent.apiKey.';
export class VsCodeSecretStore implements ISecretStore {
  public constructor(private readonly secrets: vscode.SecretStorage) {}
  public async getApiKey(profileId: string): Promise<string | undefined> { return this.secrets.get(`${KEY_PREFIX}${profileId}`); }
  public async setApiKey(profileId: string, value: string): Promise<void> {
    if (!value.trim()) { await this.deleteApiKey(profileId); return; }
    await this.secrets.store(`${KEY_PREFIX}${profileId}`, value.trim());
  }
  public async deleteApiKey(profileId: string): Promise<void> { await this.secrets.delete(`${KEY_PREFIX}${profileId}`); }
  public async hasApiKey(profileId: string): Promise<boolean> { const v = await this.getApiKey(profileId); return Boolean(v && v.trim()); }
}
