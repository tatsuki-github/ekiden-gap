/** Display name of the race administrator. */
export const ADMIN_DISPLAY_NAME = "土山竜輝";

export function isAdminName(name: string | null | undefined): boolean {
  return (name?.trim() ?? "") === ADMIN_DISPLAY_NAME;
}
