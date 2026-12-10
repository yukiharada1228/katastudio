import { createAccountCredentialService } from '../features/account/service';
import { encryptUserSecret } from '../lib/user-secret-crypto';
import { createD1UserSecretsRepository } from '../persistence/d1/user-secrets';
import type { Bindings } from '../types/bindings';

export function accountCredentials(env: Bindings, actorId: () => string) {
  return createAccountCredentialService({
    actorId, encrypt: plaintext => encryptUserSecret(env, plaintext),
    repository: createD1UserSecretsRepository(env.DB),
  });
}
