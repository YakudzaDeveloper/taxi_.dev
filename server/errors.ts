import type { Key } from '../shared/i18n/index.js';

/** Foydalanuvchiga tarjima qilib ko'rsatiladigan xato. */
export class AppError extends Error {
  constructor(
    public key: Key,
    public status = 400,
  ) {
    super(key);
  }
}

export function fail(key: Key, status = 400): never {
  throw new AppError(key, status);
}
