import { redirect } from "next/navigation";

/** /boards virou /entregas na reformulação v2 (2026-07-08). Redirect permanente para não deixar link quebrado. */
export default function BoardsRedirectPage() {
  redirect("/entregas");
}
