import Link from "next/link";
import { buttonClasses } from "@repo/ui/button";
import { getT } from "@/lib/i18n/server";

export default async function MessagesPage() {
  const t = await getT();
  return (
    <>
      <h1 className="page-title">{t("account.messagesTitle")}</h1>
      <p className="mt-2 max-w-[52ch] text-graphite-700">{t("account.messagesIntro")}</p>
      <Link href="/support" className={`${buttonClasses()} mt-5`}>{t("account.writeToUs")}</Link>
    </>
  );
}
