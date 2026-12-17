/** The address of a person's profile photo, or null when they have none. */
export function profilePhotoUrl(
  employeeId: string,
  photoPath: string | null,
  updatedAt: string | null,
): string | null {
  if (!photoPath) return null;
  const v = updatedAt ? new Date(updatedAt).getTime() : 0;
  return `/api/people/${employeeId}/photo?v=${v}`;
}
