import { createContext, useContext } from "react";

export type Role = "admin" | "support";

export const RoleContext = createContext<Role>("support");

/** The signed-in person's role (admin sees Import, exports, AI training and Team). */
export const useRole = () => useContext(RoleContext);
export const useIsAdmin = () => useContext(RoleContext) === "admin";
