/**
 * ISO 3166 country reference: iso2 -> [iso3, currency, dial code].
 * Used when a new country is added so ISO3 / currency / phone code are correct instead of guessed.
 */
const RAW = `AF AFG AFN 93|AL ALB ALL 355|DZ DZA DZD 213|AD AND EUR 376|AO AGO AOA 244|AG ATG XCD 1268|AR ARG ARS 54|AM ARM AMD 374|AU AUS AUD 61|AT AUT EUR 43|AZ AZE AZN 994|BS BHS BSD 1242|BH BHR BHD 973|BD BGD BDT 880|BB BRB BBD 1246|BY BLR BYN 375|BE BEL EUR 32|BZ BLZ BZD 501|BJ BEN XOF 229|BT BTN BTN 975|BO BOL BOB 591|BA BIH BAM 387|BW BWA BWP 267|BR BRA BRL 55|BN BRN BND 673|BG BGR BGN 359|BF BFA XOF 226|BI BDI BIF 257|KH KHM KHR 855|CM CMR XAF 237|CA CAN CAD 1|CV CPV CVE 238|CF CAF XAF 236|TD TCD XAF 235|CL CHL CLP 56|CN CHN CNY 86|CO COL COP 57|KM COM KMF 269|CG COG XAF 242|CD COD CDF 243|CR CRI CRC 506|CI CIV XOF 225|HR HRV EUR 385|CU CUB CUP 53|CY CYP EUR 357|CZ CZE CZK 420|DK DNK DKK 45|DJ DJI DJF 253|DM DMA XCD 1767|DO DOM DOP 1809|EC ECU USD 593|EG EGY EGP 20|SV SLV USD 503|GQ GNQ XAF 240|ER ERI ERN 291|EE EST EUR 372|SZ SWZ SZL 268|ET ETH ETB 251|FJ FJI FJD 679|FI FIN EUR 358|FR FRA EUR 33|GA GAB XAF 241|GM GMB GMD 220|GE GEO GEL 995|DE DEU EUR 49|GH GHA GHS 233|GR GRC EUR 30|GD GRD XCD 1473|GT GTM GTQ 502|GN GIN GNF 224|GW GNB XOF 245|GY GUY GYD 592|HT HTI HTG 509|HN HND HNL 504|HK HKG HKD 852|HU HUN HUF 36|IS ISL ISK 354|IN IND INR 91|ID IDN IDR 62|IR IRN IRR 98|IQ IRQ IQD 964|IE IRL EUR 353|IL ISR ILS 972|IT ITA EUR 39|JM JAM JMD 1876|JP JPN JPY 81|JO JOR JOD 962|KZ KAZ KZT 7|KE KEN KES 254|KI KIR AUD 686|KP PRK KPW 850|KR KOR KRW 82|XK XKX EUR 383|KW KWT KWD 965|KG KGZ KGS 996|LA LAO LAK 856|LV LVA EUR 371|LB LBN LBP 961|LS LSO LSL 266|LR LBR LRD 231|LY LBY LYD 218|LI LIE CHF 423|LT LTU EUR 370|LU LUX EUR 352|MO MAC MOP 853|MG MDG MGA 261|MW MWI MWK 265|MY MYS MYR 60|MV MDV MVR 960|ML MLI XOF 223|MT MLT EUR 356|MH MHL USD 692|MR MRT MRU 222|MU MUS MUR 230|MX MEX MXN 52|FM FSM USD 691|MD MDA MDL 373|MC MCO EUR 377|MN MNG MNT 976|ME MNE EUR 382|MA MAR MAD 212|MZ MOZ MZN 258|MM MMR MMK 95|NA NAM NAD 264|NR NRU AUD 674|NP NPL NPR 977|NL NLD EUR 31|NZ NZL NZD 64|NI NIC NIO 505|NE NER XOF 227|NG NGA NGN 234|MK MKD MKD 389|NO NOR NOK 47|OM OMN OMR 968|PK PAK PKR 92|PW PLW USD 680|PS PSE ILS 970|PA PAN PAB 507|PG PNG PGK 675|PY PRY PYG 595|PE PER PEN 51|PH PHL PHP 63|PL POL PLN 48|PT PRT EUR 351|QA QAT QAR 974|RO ROU RON 40|RU RUS RUB 7|RW RWA RWF 250|KN KNA XCD 1869|LC LCA XCD 1758|VC VCT XCD 1784|WS WSM WST 685|SM SMR EUR 378|ST STP STN 239|SA SAU SAR 966|SN SEN XOF 221|RS SRB RSD 381|SC SYC SCR 248|SL SLE SLE 232|SG SGP SGD 65|SK SVK EUR 421|SI SVN EUR 386|SB SLB SBD 677|SO SOM SOS 252|ZA ZAF ZAR 27|SS SSD SSP 211|ES ESP EUR 34|LK LKA LKR 94|SD SDN SDG 249|SR SUR SRD 597|SE SWE SEK 46|CH CHE CHF 41|SY SYR SYP 963|TW TWN TWD 886|TJ TJK TJS 992|TZ TZA TZS 255|TH THA THB 66|TL TLS USD 670|TG TGO XOF 228|TO TON TOP 676|TT TTO TTD 1868|TN TUN TND 216|TR TUR TRY 90|TM TKM TMT 993|TV TUV AUD 688|UG UGA UGX 256|UA UKR UAH 380|AE ARE AED 971|GB GBR GBP 44|US USA USD 1|UY URY UYU 598|UZ UZB UZS 998|VU VUT VUV 678|VA VAT EUR 379|VE VEN VES 58|VN VNM VND 84|YE YEM YER 967|ZM ZMB ZMW 260|ZW ZWE USD 263`;

export type CountryIsoInfo = { iso2: string; iso3: string; currency: string; phoneCode: string };

const BY_ISO2 = new Map<string, CountryIsoInfo>();
const BY_ISO3 = new Map<string, CountryIsoInfo>();
for (const row of RAW.split("|")) {
  const [iso2, iso3, currency, dial] = row.trim().split(" ");
  const info = { iso2, iso3, currency, phoneCode: `+${dial}` };
  BY_ISO2.set(iso2, info);
  BY_ISO3.set(iso3, info);
}

export function lookupCountryIso(code: string): CountryIsoInfo | null {
  const c = code.trim().toUpperCase();
  if (c === "UAE") return BY_ISO2.get("AE") ?? null;
  return BY_ISO2.get(c) ?? BY_ISO3.get(c) ?? null;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const NAME_ALIASES: Record<string, string> = {
  turkey: "TR", turkiye: "TR", russia: "RU", "south korea": "KR", "north korea": "KP", vietnam: "VN", laos: "LA", "ivory coast": "CI",
  "czech republic": "CZ", burma: "MM", iran: "IR", syria: "SY", bolivia: "BO", venezuela: "VE", tanzania: "TZ", moldova: "MD",
  brunei: "BN", "cape verde": "CV", swaziland: "SZ", macedonia: "MK", "east timor": "TL", "united states of america": "US", usa: "US", uk: "GB",
  "great britain": "GB", england: "GB", kyrgyz: "KG", "kyrgyz republic": "KG", palestine: "PS",
};
let NAME_INDEX: Map<string, CountryIsoInfo> | null = null;

/** Look a country up by its English name (accepts common aliases); null when the name is not an ISO country. */
export function lookupCountryIsoByName(name: string): CountryIsoInfo | null {
  if (!NAME_INDEX) {
    NAME_INDEX = new Map();
    let dn: Intl.DisplayNames | null = null;
    try { dn = new Intl.DisplayNames(["en"], { type: "region" }); } catch { dn = null; }
    if (dn) {
      for (const [iso2, info] of BY_ISO2) {
        const n = dn.of(iso2);
        if (n && n !== iso2) NAME_INDEX.set(norm(n), info);
      }
    }
    for (const [alias, iso2] of Object.entries(NAME_ALIASES)) {
      const info = BY_ISO2.get(iso2);
      if (info) NAME_INDEX.set(alias, info);
    }
  }
  const key = norm(name);
  if (!key) return null;
  return NAME_INDEX.get(key) ?? lookupCountryIso(name);
}
