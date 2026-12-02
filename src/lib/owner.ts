/** The one account allowed to use the for-fun card editor. */
export const OWNER_EMAIL = "itssayem2023@gmail.com";

export function isOwnerEmail(email: string | null | undefined): boolean {
  return Boolean(email) && email!.trim().toLowerCase() === OWNER_EMAIL;
}
