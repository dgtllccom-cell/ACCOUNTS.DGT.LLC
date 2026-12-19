/**
 * The ERP customer who owns a WhatsApp number. Saved numbers may carry spaces or a local leading zero, so the
 * last nine digits are compared. A company-wide number (no country) searches every country. Two customers with
 * the same number link to nobody: a wrong name is worse than none.
 */
export async function matchCustomerByPhone(
  supabase: any,
  phoneNumber: string,
  countryId: string | null
): Promise<{ id: string; customer_name: string } | null> {
  const tail = phoneNumber.replace(/\D/g, "").slice(-9);
  if (tail.length < 9) return null;

  const pattern = `%${tail.split("").join("%")}%`;
  let query = supabase
    .from("customers")
    .select("id, customer_name, mobile, whatsapp")
    .or(`mobile.ilike.${pattern},whatsapp.ilike.${pattern}`)
    .is("deleted_at", null);
  if (countryId) query = query.eq("country_id", countryId);
  const { data } = await query.limit(50);

  const owns = (value: string | null) => !!value && value.replace(/\D/g, "").endsWith(tail);
  const matches = (data ?? []).filter((c: any) => owns(c.mobile) || owns(c.whatsapp));
  return matches.length === 1 ? { id: matches[0].id, customer_name: matches[0].customer_name } : null;
}
