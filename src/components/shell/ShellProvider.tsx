"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { schoolFromPath, type ShellSchool } from "./nav";

type ShellState = {
  /// The signed-in person: whose the payments kept in this browser are (lib/offline). Display only, like everything here.
  userId: string;
  schools: readonly ShellSchool[];
  /// The school the path names (and the person belongs to), if any.
  school: ShellSchool | null;
  /// The school the navigation is drawn for: the one in the path, or — on a page outside any school, like the account
  /// page — the person's ONLY school, so the sidebar still leads somewhere. With several, they choose first.
  home: ShellSchool | null;
  /// A platform administrator: the navigation gets a "Platform" link. Display only.
  platform: boolean;
};

const Context = createContext<ShellState | null>(null);

/// The shell's one piece of client state: which school this page is in. Derived from the path and the person's own
/// memberships (passed down from the server layout); never from anything the page was asked for. Display only.
export function ShellProvider({
  userId,
  schools,
  platform = false,
  children,
}: {
  userId: string;
  schools: readonly ShellSchool[];
  platform?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const value = useMemo<ShellState>(() => {
    const school = schoolFromPath(pathname, schools);
    return { userId, schools, school, home: school ?? (schools.length === 1 ? schools[0] : null), platform };
  }, [userId, pathname, schools, platform]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useShell(): ShellState {
  const value = useContext(Context);
  if (!value) throw new Error("useShell must be used inside <ShellProvider>");
  return value;
}
