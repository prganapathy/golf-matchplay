/** A message that is safe to show to the person using the app. */
export class UserError extends Error {}
export function fail(message: string): never {
  throw new UserError(message);
}
