import type { Metadata } from "next";
import type { ReactNode } from "react";
import { campusInTitle } from "@/lib/auth/places";
import { brand } from "@/lib/brand";

type Props = { params: Promise<{ code: string }>; children: ReactNode };

/// The pages of a school at one of a person's further campuses say which in the browser's tab: "People · South · Octalve Edu". Everybody else's titles are as each page writes them.
/// (A title template does not reach the page beside it, so the overview names the campus itself.)
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const campus = await campusInTitle((await params).code);
  return campus ? { title: { template: `%s · ${campus} · ${brand.name}`, default: `${campus} · ${brand.name}` } } : {};
}

/// Only the title: like every layout it is not drawn again on a move between its pages, so it decides nothing. Each page is its own guard (`requireTenantPage`).
export default function SchoolLayout({ children }: Props) {
  return children;
}
