import { redirect } from "next/navigation";

export default async function SiteIndex({ params }: { params: Promise<{ site: string }> }) {
  redirect(`/s/${(await params).site}/overview`);
}
