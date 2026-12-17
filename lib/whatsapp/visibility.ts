/**
 * Which WhatsApp rows a signed-in user may see or use.
 *
 * ERP sessions are not database sessions, so the row-level policies cannot recognise the viewer and return nothing.
 * The routes therefore read with the admin client and apply these rules themselves. They fail closed: a row that
 * matches none of them is hidden, and a company-wide row (no country) is for the Super Admin only.
 */
export type WhatsAppViewer = {
  isSuperAdmin: boolean;
  roles: readonly string[];
  countryIds: readonly string[];
  countryBranchIds: readonly string[];
  cityBranchIds: readonly string[];
};

export type WhatsAppRowScope = {
  country_id?: string | null;
  country_branch_id?: string | null;
  city_branch_id?: string | null;
};

/** The id columns this viewer may match on, with the ids for each. */
function grants(viewer: WhatsAppViewer): Array<[keyof WhatsAppRowScope, readonly string[]]> {
  const list: Array<[keyof WhatsAppRowScope, readonly string[]]> = [];
  if (viewer.roles.includes("country_admin")) list.push(["country_id", viewer.countryIds]);
  if (viewer.roles.includes("main_branch_admin")) list.push(["country_branch_id", viewer.countryBranchIds]);
  list.push(["city_branch_id", viewer.cityBranchIds]);
  return list.filter(([, ids]) => ids.length > 0);
}

export function canSeeWhatsAppRow(viewer: WhatsAppViewer, row: WhatsAppRowScope): boolean {
  if (viewer.isSuperAdmin) return true;
  return grants(viewer).some(([column, ids]) => {
    const value = row[column];
    return !!value && ids.includes(value);
  });
}

/** Narrows a database query to the rows the viewer may see. */
export function limitToViewer<Q>(query: Q, viewer: WhatsAppViewer): Q {
  if (viewer.isSuperAdmin) return query;
  const filter = grants(viewer).map(([column, ids]) => `${column}.in.(${ids.join(",")})`).join(",");
  // No grant at all: match nothing rather than everything.
  return (query as any).or(filter || "id.is.null");
}
