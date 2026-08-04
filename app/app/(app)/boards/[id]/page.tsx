import { redirect } from "next/navigation";

/** /boards/[id] virou /entregas/[id] na reformulação v2 (2026-07-08). Redirect permanente preservando o deep link ?task=. */
export default async function BoardRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ task?: string }>;
}) {
  const { id } = await params;
  const { task } = await searchParams;
  redirect(task ? `/entregas/${id}?task=${task}` : `/entregas/${id}`);
}
