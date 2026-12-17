"use client";

import React from "react";
import { SimpleModal } from "@/components/ui/simple-modal";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { LocationMasterView, type LocationMasterStart } from "./location-master-view";

/** The Loading & Receiving management of Settings, opened over a booking form. What is added there is chosen in the form at once. */
export default function RouteMasterWindow({ lang, start, onClose }: { lang?: string; start: LocationMasterStart; onClose: () => void }) {
  const s = useErpScreen("locmaster", lang);
  return (
    <SimpleModal title={s.t("window_title", "Loading and receiving: countries, ports and borders")} onClose={onClose} className="max-w-6xl">
      {/* React events pass through the portal: a form saved here must never submit the booking behind it */}
      <div data-testid="route-master-window" onSubmit={(e) => e.stopPropagation()}><LocationMasterView lang={lang} start={start} /></div>
    </SimpleModal>
  );
}
