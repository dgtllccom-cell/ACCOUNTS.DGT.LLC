"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { ArrowLeft, Loader2, PencilLine, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoTopBar, demoGhostBtn, demoWhiteBtn } from "@/components/design/demo-kit";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiGet } from "@/lib/api/client";
import { useActiveLanguage } from "@/lib/i18n/use-active-language";
import { translateHeader } from "@/lib/i18n/table-headers";
import { cn } from "@/lib/utils";

export default function ViewLocationPage() {
  const router = useRouter();
  const _lang = useActiveLanguage();
  const th = (x: string) => translateHeader(_lang, x);
  const params = useParams();
  const id = params.id as string;

  const [loading, setLoading] = useState(true);
  const [location, setLocation] = useState<any>(null);

  useEffect(() => {
    async function loadLocation() {
      try {
        const res = await apiGet<{ location: any }>(`/api/erp/locations/${id}`);
        setLocation(res.location);
      } catch (err) {
        alert("Failed to load location");
        router.push("/dashboard/settings/location");
      } finally {
        setLoading(false);
      }
    }
    loadLocation();
  }, [id, router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  if (!location) {
    return <div className="p-4 text-red-600">{th("Location not found")}</div>;
  }

  return (
    <div className="space-y-4">
      <DemoTopBar icon={<MapPin />} title={th("Location Details")}>
          <button type="button" onClick={() => router.push("/dashboard/settings/location")} className={demoGhostBtn}>
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          </button>
          <button type="button" onClick={() => router.push(`/dashboard/settings/location/${id}/edit`)} className={demoWhiteBtn}>
            <PencilLine className="h-3.5 w-3.5" />
            {th("Edit")}
          </button>
      </DemoTopBar>

      <Card>
        <CardHeader>
          <CardTitle>{location.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">{th("Location Name")}</label>
              <p className="text-lg font-semibold text-slate-900 mt-1">{location.name}</p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">{th("Code")}</label>
              <p className="text-lg font-mono text-slate-900 mt-1">{location.code || "-"}</p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">{th("Country")}</label>
              <p className="text-lg font-semibold text-slate-900 mt-1">
                {location.country?.name || "-"}
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">State/Province</label>
              <p className="text-lg font-semibold text-slate-900 mt-1">
                {location.state?.name || "-"}
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">{th("District")}</label>
              <p className="text-lg font-semibold text-slate-900 mt-1">
                {location.district?.name || "-"}
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">{th("Postal Code")}</label>
              <p className="text-lg font-semibold text-slate-900 mt-1">
                {location.postal_code || "-"}
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">{th("Status")}</label>
              <p className="mt-1">
                <span
                  className={cn(
                    "px-3 py-1 rounded-full text-sm font-semibold",
                    location.is_active
                      ? "bg-green-100 text-green-800"
                      : "bg-red-100 text-red-800"
                  )}
                >
                  {location.is_active ? "Active" : "Inactive"}
                </span>
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase">{th("Created Date")}</label>
              <p className="text-lg font-semibold text-slate-900 mt-1">
                {new Date(location.created_at).toLocaleString()}
              </p>
            </div>
          </div>

          <div className="mt-6 pt-6 border-t">
            <Button
              onClick={() => router.push("/dashboard/settings/location")}
              variant="outline"
            >
              {th("Back to Locations")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
