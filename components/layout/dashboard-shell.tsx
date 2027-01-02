import type { EnterpriseRole } from "@/lib/permissions/enterprise-roles";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { SessionScopeDisplay } from "@/lib/permissions/scope-display";
import { sidebarTree } from "@/lib/navigation/sidebar";
import { DashboardFrame } from "@/components/layout/dashboard-frame";
import { InstallAppBanner } from "@/components/layout/install-app-banner";
import { DgtConnectWidget } from "@/features/dgt-connect/dgt-connect-widget";
import { WhatsAppAlert } from "@/features/whatsapp/components/whatsapp-alert";
import { NativeAppShell } from "@/components/layout/native-app-shell";
import { TableTokenGuard } from "@/components/layout/table-token-guard";
import type { MenuPosition } from "@/lib/ui/menu-layout-model";

export function DashboardShell({
  children,
  userEmail,
  userName,
  currentUserId,
  roles,
  permissions,
  isShippingScoped,
  operationalDomains,
  ledgerVisibility,
  canViewFinancials,
  lang,
  scopeDisplay,
  menuPosition
}: {
  children: React.ReactNode;
  userEmail: string;
  userName?: string | null;
  currentUserId?: string | null;
  roles: EnterpriseRole[] | null;
  permissions?: string[] | null;
  isShippingScoped?: boolean;
  operationalDomains?: ("business" | "shipping" | "both")[];
  ledgerVisibility?: "scoped" | "shipping_only" | "full";
  canViewFinancials?: boolean;
  lang: SupportedLanguage;
  scopeDisplay?: SessionScopeDisplay | null;
  menuPosition?: MenuPosition;
}) {
  const isDemoMode = userEmail === "Demo mode" || userEmail === "Template preview";

  return (
    <div className="flex flex-col min-h-screen">
      <InstallAppBanner />
      <DashboardFrame
        nodes={sidebarTree}
        roles={roles}
        permissions={permissions ?? null}
        isShippingScoped={isShippingScoped}
        operationalDomains={operationalDomains}
        ledgerVisibility={ledgerVisibility}
        canViewFinancials={canViewFinancials}
        lang={lang}
        userEmail={userEmail}
        userName={userName}
        scopeDisplay={scopeDisplay}
        menuPosition={menuPosition}
      >
        {isDemoMode ? (
          <div className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Supabase is not configured (or you are in preview), so this is a local UI preview.
          </div>
        ) : null}
        {children}
      </DashboardFrame>
      {!isDemoMode && currentUserId ? <DgtConnectWidget currentUserId={currentUserId} /> : null}
      {!isDemoMode && currentUserId ? <WhatsAppAlert /> : null}
      <NativeAppShell />
      <TableTokenGuard />
    </div>
  );
}
