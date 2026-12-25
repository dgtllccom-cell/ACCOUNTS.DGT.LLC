import Link from "next/link";
import { LifeBuoy, Mail, PlayCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { DemoServerTopBar } from "@/features/settings/components/demo-list-helpers";
import { getRequestLanguage } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/ui";

export const metadata = { title: "Support" };
export const dynamic = "force-dynamic";

export default async function SupportPage() {
  const lang = await getRequestLanguage();
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-2 sm:p-6">
      <DemoServerTopBar testId="support-top" icon={<LifeBuoy />} title={t(lang, "support.page_title", "Support")} />
      <Card>
        <CardContent className="space-y-4 p-2 sm:p-4 lg:p-6">
          <p className="text-sm text-muted-foreground">
            {t(lang, "support.page_intro", "Need help? Contact the DGT support team or watch the walkthrough video.")}
          </p>
          <div className="flex flex-col gap-2 text-sm font-semibold">
            <a href="mailto:support@dgt.llc?subject=ERP%20Support%20Request" className="inline-flex items-center gap-2 text-blue-700 hover:underline">
              <Mail className="h-4 w-4" />
              {t(lang, "support.page_email", "Email support@dgt.llc")}
            </a>
            <Link href="/dashboard/walkthrough-video" className="inline-flex items-center gap-2 text-blue-700 hover:underline">
              <PlayCircle className="h-4 w-4" />
              {t(lang, "support.page_video", "Watch walkthrough video")}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
