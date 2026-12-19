import { WhatsAppDirectory } from "@/features/whatsapp/components/whatsapp-directory";


export const metadata = { title: "Whatsapp — Contacts" };

export const dynamic = "force-dynamic";

export default function WhatsAppContactsPage() {
  return <WhatsAppDirectory />;
}
