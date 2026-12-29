/** Case-insensitive matching key for a nickname, so "Rajat" and "rajat" collide. */
export function normalizeNicknameKey(nickname: string): string {
  return nickname.trim().toLowerCase();
}
