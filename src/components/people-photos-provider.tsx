"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Who has a profile photo (employee id → photo address), loaded once by the signed-in
 * layout from the people list it already reads. Any avatar can then show a person's
 * photo from just their id, without its own request.
 */
const PhotosContext = createContext<Record<string, string>>({});

export function PeoplePhotosProvider({
  photos,
  children,
}: {
  photos: Record<string, string>;
  children: ReactNode;
}) {
  return <PhotosContext.Provider value={photos}>{children}</PhotosContext.Provider>;
}

/** A person's photo address, or null. */
export function usePersonPhoto(employeeId: string | null | undefined): string | null {
  const photos = useContext(PhotosContext);
  return employeeId ? (photos[employeeId] ?? null) : null;
}
