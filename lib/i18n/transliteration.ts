import type { SupportedLanguage } from "@/lib/i18n/languages";

/**
 * Rule-based Latin -> Perso-Arabic script transliteration.
 *
 * Purpose: proper nouns (place names, person names) registered with mode "transliterate"
 * in lib/i18n/translatable-fields.ts. These have no fixed "translation" — "Karachi" isn't
 * translated into Urdu, it's rendered phonetically as کراچی. A closed dictionary can only
 * ever cover a curated list; this produces a genuine (not English-copied) script rendering
 * for ANY Latin input, entirely offline — no external API, matching the ERP's existing
 * "local, offline" translation engine design.
 *
 * Approach: romanize the input into a single canonical Arabic-script skeleton (greedy
 * longest-match over digraphs/trigraphs, then single letters, with light vowel handling),
 * then apply small per-language letter substitutions for sounds each script represents
 * differently (Urdu/Pashto retroflex ٹ/ڈ/ڑ, Persian/Urdu/Pashto پ/چ/گ/ژ that Arabic proper
 * lacks, etc). This is a best-effort phonetic approximation, not a linguistic authority —
 * exactly like any transliteration scheme (e.g. ALA-LC, ISO 233); Super Admin can always
 * correct an individual record afterward through the existing manual-correction path.
 *
 * Not used for mode:"translate" fields — those keep using the curated dictionary only,
 * since transliterating a phrase like "Employee Reports" would produce nonsense instead of
 * translating its meaning.
 */

// Multi-character sequences first (longest match wins), then single letters.
// Base mapping targets Arabic script; per-language override table follows.
const DIGRAPHS: Array<[string, string]> = [
  ["kh", "خ"],
  ["gh", "غ"],
  ["sh", "ش"],
  ["ch", "چ"],
  ["th", "ث"],
  ["dh", "ذ"],
  ["ph", "ف"],
  ["zh", "ژ"],
  ["ck", "ک"],
  ["ng", "نگ"],
  ["oo", "و"],
  ["ee", "ی"],
  ["ea", "ی"],
  ["ou", "او"],
  ["ow", "او"],
  ["ai", "ای"],
  ["ay", "ای"],
  ["oy", "وی"],
  ["ie", "ای"],
  ["ur", "ر"],
  ["er", "ر"],
  ["ar", "ر"],
  ["or", "ور"],
  ["qu", "کو"]
];

const SINGLES: Record<string, string> = {
  a: "ا", b: "ب", c: "ک", d: "د", e: "ی", f: "ف", g: "گ", h: "ہ",
  i: "ی", j: "ج", k: "ک", l: "ل", m: "م", n: "ن", o: "و", p: "پ",
  q: "ق", r: "ر", s: "س", t: "ت", u: "و", v: "و", w: "و", x: "کس",
  y: "ی", z: "ز"
};

// Per-language letter substitutions applied to the Arabic-script skeleton above.
// Arabic itself has no پ/چ/گ/ژ — approximate with the nearest native letter.
const LANG_OVERRIDES: Partial<Record<SupportedLanguage, Record<string, string>>> = {
  ar: { پ: "ب", چ: "تش", گ: "ج", ژ: "ز" },
  // Urdu/Persian/Pashto already use پ چ گ ژ natively — no override needed.
  ur: {},
  fa: {},
  ps: {}
};

const AUTHENTIC_NAMES_DICT: Record<string, Record<string, string>> = {
  "kandahar": { en: "Kandahar", ur: "قندھار", ar: "قندهار", fa: "قندهار", ps: "کندهار" },
  "herat": { en: "Herat", ur: "ہرات", ar: "هرات", fa: "هرات", ps: "هرات" },
  "mazar": { en: "Mazar", ur: "مزار", ar: "مزار", fa: "مزار", ps: "مزار" },
  "jalalabad": { en: "Jalalabad", ur: "جلال آباد", ar: "جلال آباد", fa: "جلال‌آباد", ps: "جلال اباد" },
  "peshawar": { en: "Peshawar", ur: "پشاور", ar: "بيشاور", fa: "پیشاور", ps: "پېښور" },
  "islamabad": { en: "Islamabad", ur: "اسلام آباد", ar: "إسلام آباد", fa: "اسلام‌آباد", ps: "اسلام اباد" },
  "sharjah": { en: "Sharjah", ur: "شارجہ", ar: "الشارقة", fa: "شارجه", ps: "شارجه" },
  "mumbai": { en: "Mumbai", ur: "ممبئی", ar: "مومباي", fa: "بمبئی", ps: "ممبۍ" },
  "mundra": { en: "Mundra", ur: "مندرا", ar: "موندرا", fa: "موندرا", ps: "موندرا" },
  "tehran": { en: "Tehran", ur: "تہران", ar: "طهران", fa: "تهران", ps: "تهران" },
  "tashkent": { en: "Tashkent", ur: "تاشقند", ar: "طشقند", fa: "تاشکند", ps: "تاشکند" },
  // Goods (dry fruit and commodities): whole names, so they never fall back to letter-by-letter spelling
  "walnut kernel": { ur: "اخروٹ گری", ar: "لب الجوز", fa: "مغز گردو", ps: "د غوزو مغز" },
  "walnut in shell": { ur: "ثابت اخروٹ", ar: "جوز بقشره", fa: "گردو با پوست", ps: "د پوټکي سره غوز" },
  "walnuts": { ur: "اخروٹ", ar: "جوز", fa: "گردو", ps: "غوز" },
  "cashew": { ur: "کاجو", ar: "كاجو", fa: "بادام هندی", ps: "کاجو" },
  "cashew kernel": { ur: "کاجو گری", ar: "لب الكاجو", fa: "مغز بادام هندی", ps: "د کاجو مغز" },
  "pistachio": { ur: "پستہ", ar: "فستق", fa: "پسته", ps: "پسته" },
  "pistachio kernel": { ur: "پستہ گری", ar: "لب الفستق", fa: "مغز پسته", ps: "د پستې مغز" },
  "pistachio in shell": { ur: "ثابت پستہ", ar: "فستق بقشره", fa: "پسته با پوست", ps: "د پوټکي سره پسته" },
  "almond kernel": { ur: "بادام گری", ar: "لب اللوز", fa: "مغز بادام", ps: "د بادامو مغز" },
  "almond in shell": { ur: "ثابت بادام", ar: "لوز بقشره", fa: "بادام با پوست", ps: "د پوټکي سره بادام" },
  "black matpe": { ur: "ماش (کالی دال)", ar: "ماش أسود", fa: "ماش سیاه", ps: "تور ماش" },
  "raisin": { ur: "کشمش", ar: "زبيب", fa: "کشمش", ps: "ممیز" },
  "raisins": { ur: "کشمش", ar: "زبيب", fa: "کشمش", ps: "ممیز" },
  "dates": { ur: "کھجور", ar: "تمر", fa: "خرما", ps: "خرما" },
  "dried fig": { ur: "خشک انجیر", ar: "تين مجفف", fa: "انجیر خشک", ps: "وچ انځر" },
  "fig": { ur: "انجیر", ar: "تين", fa: "انجیر", ps: "انځر" },
  "apricot": { ur: "خوبانی", ar: "مشمش", fa: "زردآلو", ps: "زردالو" },
  "dried apricot": { ur: "خشک خوبانی", ar: "مشمش مجفف", fa: "برگه زردآلو", ps: "وچ زردالو" },
  "pine nut": { ur: "چلغوزہ", ar: "صنوبر", fa: "چلغوزه", ps: "جلغوزي" },
  "pine nuts": { ur: "چلغوزہ", ar: "صنوبر", fa: "چلغوزه", ps: "جلغوزي" },
  "peanut": { ur: "مونگ پھلی", ar: "فول سوداني", fa: "بادام زمینی", ps: "ممپلي" },
  "peanuts": { ur: "مونگ پھلی", ar: "فول سوداني", fa: "بادام زمینی", ps: "ممپلي" },
  "chickpeas": { ur: "چنا", ar: "حمص", fa: "نخود", ps: "نخود" },
  "lentils": { ur: "دال", ar: "عدس", fa: "عدس", ps: "دال" },
  "rice": { ur: "چاول", ar: "أرز", fa: "برنج", ps: "وریجې" },
  "wheat": { ur: "گندم", ar: "قمح", fa: "گندم", ps: "غنم" },
  "sugar": { ur: "چینی", ar: "سكر", fa: "شکر", ps: "بوره" },
  "cumin": { ur: "زیرہ", ar: "كمون", fa: "زیره", ps: "زیره" },
  "saffron": { ur: "زعفران", ar: "زعفران", fa: "زعفران", ps: "زعفران" },
  // Islamic & Regional Names (Compounds, Singles, and Variants)
  "sun": { ur: "سن", ar: "صن", fa: "سان", ps: "سن" },
  "foods": { ur: "فوڈز", ar: "فودز", fa: "فودز", ps: "فوډز" },
  "food": { ur: "فوڈ", ar: "فود", fa: "فود", ps: "فوډ" },
  "star": { ur: "سٹار", ar: "ستار", fa: "استار", ps: "سټار" },
  "golden": { ur: "گولڈن", ar: "جولدن", fa: "گلدن", ps: "ګولډن" },
  "rise": { ur: "رائز", ar: "رايز", fa: "رایز", ps: "رایز" },
  "shipping": { ur: "شپنگ", ar: "شيبينغ", fa: "شیپینگ", ps: "شیپینګ" },
  "line": { ur: "لائن", ar: "لاين", fa: "لاین", ps: "لاین" },
  "agricultural": { ur: "ایگریکلچرل", ar: "الزراعية", fa: "کشاورزی", ps: "کرنیز" },
  "products": { ur: "پروڈکٹس", ar: "منتجات", fa: "محصولات", ps: "محصولات" },
  "broker": { ur: "بروکر", ar: "وسيط", fa: "دلال", ps: "بروکر" },
  "asmatullah": { ur: "عصمت اللہ", ar: "عصمت الله", fa: "عصمت‌الله", ps: "عصمت الله" },
  "asmatollah": { ur: "عصمت اللہ", ar: "عصمت الله", fa: "عصمت‌الله", ps: "عصمت الله" },
  "asmatolla": { ur: "عصمت اللہ", ar: "عصمت الله", fa: "عصمت‌الله", ps: "عصمت الله" },
  "asmatulla": { ur: "عصمت اللہ", ar: "عصمت الله", fa: "عصمت‌الله", ps: "عصمت الله" },
  "ismatullah": { ur: "عصمت اللہ", ar: "عصمت الله", fa: "عصمت‌الله", ps: "عصمت الله" },
  "ismatollah": { ur: "عصمت اللہ", ar: "عصمت الله", fa: "عصمت‌الله", ps: "عصمت الله" },
  "asmat": { ur: "عصمت", ar: "عصمت", fa: "عصمت", ps: "عصمت" },
  "ismat": { ur: "عصمت", ar: "عصمت", fa: "عصمت", ps: "عصمت" },
  "tajbeefullah": { ur: "تاج حبیب اللہ", ar: "تاج حبيب الله", fa: "تاج حبیب‌الله", ps: "تاج حبیب الله" },
  "tajbeebullah": { ur: "تاج حبیب اللہ", ar: "تاج حبيب الله", fa: "تاج حبیب‌الله", ps: "تاج حبیب الله" },
  "tajhabeebullah": { ur: "تاج حبیب اللہ", ar: "تاج حبيب الله", fa: "تاج حبیب‌الله", ps: "تاج حبیب الله" },
  "tajhabibullah": { ur: "تاج حبیب اللہ", ar: "تاج حبيب الله", fa: "تاج حبیب‌الله", ps: "تاج حبیب الله" },
  "tajbeef": { ur: "تاج حبیب", ar: "تاج حبيب", fa: "تاج حبیب", ps: "تاج حبیب" },
  "tajbeeb": { ur: "تاج حبیب", ar: "تاج حبيب", fa: "تاج حبیب", ps: "تاج حبیب" },
  "taj": { ur: "تاج", ar: "تاج", fa: "تاج", ps: "تاج" },
  "fareedullah": { ur: "فرید اللہ", ar: "فريد الله", fa: "فریدالله", ps: "فرید الله" },
  "faridullah": { ur: "فرید اللہ", ar: "فريد الله", fa: "فریدالله", ps: "فرید الله" },
  "fareed": { ur: "فرید", ar: "فريد", fa: "فرید", ps: "فرید" },
  "farid": { ur: "فرید", ar: "فريد", fa: "فرید", ps: "فرید" },
  "najeebullah": { ur: "نجیب اللہ", ar: "نجيب الله", fa: "نجیب‌الله", ps: "نجیب الله" },
  "najeeb ullah": { ur: "نجیب اللہ", ar: "نجيب الله", fa: "نجیب‌الله", ps: "نجیب الله" },
  "najibullah": { ur: "نجیب اللہ", ar: "نجيب الله", fa: "نجیب‌الله", ps: "نجیب الله" },
  "najeeb": { ur: "نجیب", ar: "نجيب", fa: "نجیب", ps: "نجيب" },
  "najib": { ur: "نجیب", ar: "نجيب", fa: "نجیب", ps: "نجيب" },
  "njyb": { ur: "نجیب", ar: "نجيب", fa: "نجیب", ps: "نجيب" },
  "taseebullah": { ur: "تصیب اللہ", ar: "تصيب الله", fa: "تصیب‌الله", ps: "تصیب الله" },
  "taseeb ullah": { ur: "تصیب اللہ", ar: "تصيب الله", fa: "تصیب‌الله", ps: "تصیب الله" },
  "haseebullah": { ur: "حسیب اللہ", ar: "حسيب الله", fa: "حسیب‌الله", ps: "حسیب الله" },
  "haseeb": { ur: "حسیب", ar: "حسيب", fa: "حسیب", ps: "حسیب" },
  "naqeebullah": { ur: "نقیب اللہ", ar: "نقيب الله", fa: "نقیب‌الله", ps: "نقیب الله" },
  "naqeeb": { ur: "نقیب", ar: "نقيب", fa: "نقیب", ps: "نقیب" },
  "habeebullah": { ur: "حبیب اللہ", ar: "حبيب الله", fa: "حبیب‌الله", ps: "حبیب الله" },
  "habibullah": { ur: "حبیب اللہ", ar: "حبيب الله", fa: "حبیب‌الله", ps: "حبیب الله" },
  "habeeb": { ur: "حبیب", ar: "حبيب", fa: "حبیب", ps: "حبیب" },
  "habib": { ur: "حبیب", ar: "حبيب", fa: "حبیب", ps: "حبیب" },
  "sanaullah": { ur: "ثناء اللہ", ar: "ثناء الله", fa: "ثناءالله", ps: "ثناء الله" },
  "amanullah": { ur: "امان اللہ", ar: "أمان الله", fa: "امان‌الله", ps: "امان الله" },
  "khalilullah": { ur: "خلیل اللہ", ar: "خليل الله", fa: "خلیل‌الله", ps: "خلیل الله" },
  "matiullah": { ur: "مطیع اللہ", ar: "مطيع الله", fa: "مطیع‌الله", ps: "مطیع الله" },
  "waliullah": { ur: "ولی اللہ", ar: "ولي الله", fa: "ولی‌الله", ps: "ولی الله" },
  "hafizullah": { ur: "حفیظ اللہ", ar: "حفيظ الله", fa: "حفیظ‌الله", ps: "حفیظ الله" },
  "samieullah": { ur: "سمیع اللہ", ar: "سميع الله", fa: "سمیع‌الله", ps: "سمیع الله" },
  "samiullah": { ur: "سمیع اللہ", ar: "سميع الله", fa: "سمیع‌الله", ps: "سمیع الله" },
  "zabihullah": { ur: "ذبیح اللہ", ar: "ذبيح الله", fa: "ذبیح‌الله", ps: "ذبیح الله" },
  "zabiullah": { ur: "ذبیح اللہ", ar: "ذبيح الله", fa: "ذبیح‌الله", ps: "ذبیح الله" },
  "roohullah": { ur: "روح اللہ", ar: "روح الله", fa: "روح‌الله", ps: "روح الله" },
  "rohullah": { ur: "روح اللہ", ar: "روح الله", fa: "روح‌الله", ps: "روح الله" },
  "saifullah": { ur: "سیف اللہ", ar: "سيف الله", fa: "سیف‌الله", ps: "سیف الله" },
  "asadullah": { ur: "اسد اللہ", ar: "أسد الله", fa: "اسدالله", ps: "اسد الله" },
  "nasratullah": { ur: "نصرت اللہ", ar: "نصرت الله", fa: "نصرت‌الله", ps: "نصرت الله" },
  "qudratullah": { ur: "قدرت اللہ", ar: "قدرة الله", fa: "قدرت‌الله", ps: "قدرت الله" },
  "inayatullah": { ur: "عنایت اللہ", ar: "عناية الله", fa: "عنایت‌الله", ps: "عنایت الله" },
  "rehmatullah": { ur: "رحمت اللہ", ar: "رحمة الله", fa: "رحمت‌الله", ps: "رحمت الله" },
  "barkatullah": { ur: "برکت اللہ", ar: "بركة الله", fa: "برکت‌الله", ps: "برکت الله" },
  "fazalullah": { ur: "فضل اللہ", ar: "فضل الله", fa: "فضل‌الله", ps: "فضل الله" },
  "ziaullah": { ur: "ضیاء اللہ", ar: "ضياء الله", fa: "ضیاءالله", ps: "ضیاء الله" },
  "noorullah": { ur: "نور اللہ", ar: "نور الله", fa: "نورالله", ps: "نور الله" },
  "ullah": { ur: "اللہ", ar: "الله", fa: "الله", ps: "الله" },
  "ollah": { ur: "اللہ", ar: "الله", fa: "الله", ps: "الله" },
  "abdullah": { ur: "عبداللہ", ar: "عبد الله", fa: "عبدالله", ps: "عبد الله" },
  "abdul": { ur: "عبدال", ar: "عبد ال", fa: "عبدال", ps: "عبدال" },
  "abdel": { ur: "عبدال", ar: "عبد ال", fa: "عبدال", ps: "عبدال" },
  "abd": { ur: "عبد", ar: "عبد", fa: "عبد", ps: "عبد" },
  "muhammad": { ur: "محمد", ar: "محمد", fa: "محمد", ps: "محمد" },
  "mohammad": { ur: "محمد", ar: "محمد", fa: "محمد", ps: "محمد" },
  "saleem": { ur: "سلیم", ar: "سليم", fa: "سلیم", ps: "سلیم" },
  "salim": { ur: "سلیم", ar: "سليم", fa: "سلیم", ps: "سلیم" },
  "anees": { ur: "انیس", ar: "أنيس", fa: "انیس", ps: "انیس" },
  "anis": { ur: "انیس", ar: "أنيس", fa: "انیس", ps: "انیس" },
  "shareef": { ur: "شریف", ar: "شريف", fa: "شریف", ps: "شریف" },
  "sharif": { ur: "شریف", ar: "شريف", fa: "شریف", ps: "شریف" },
  "idrees": { ur: "ادریس", ar: "إدريس", fa: "ادریس", ps: "ادریس" },
  "idris": { ur: "ادریس", ar: "إدريس", fa: "ادریس", ps: "ادریس" },
  "haroon": { ur: "ہارون", ar: "هارون", fa: "هارون", ps: "هارون" },
  "sana": { ur: "ثناء", ar: "ثناء", fa: "ثناء", ps: "ثناء" },
  "shahbaz": { ur: "شہباز", ar: "شهباز", fa: "شهباز", ps: "شهباز" },
  "kamil": { ur: "کامل", ar: "كامل", fa: "کامل", ps: "کامل" },
  "khan": { ur: "خان", ar: "خان", fa: "خان", ps: "خان" },
  "tariq": { ur: "طارق", ar: "طارق", fa: "طارق", ps: "طارق" },
  "jamil": { ur: "جمیل", ar: "جميل", fa: "جمیل", ps: "جمیل" },
  "iqbal": { ur: "اقبال", ar: "إقبال", fa: "اقبال", ps: "اقبال" },
  "ghani": { ur: "غنی", ar: "غني", fa: "غنی", ps: "غنی" },
  "rashid": { ur: "راشد", ar: "راشد", fa: "راشد", ps: "راشد" },
  "ahmad": { ur: "احمد", ar: "أحمد", fa: "احمد", ps: "احمد" },
  "ahmed": { ur: "احمد", ar: "أحمد", fa: "احمد", ps: "احمد" },
  "ali": { ur: "علی", ar: "علي", fa: "علی", ps: "علی" },
  "hassan": { ur: "حسن", ar: "حسن", fa: "حسن", ps: "حسن" },
  "hussain": { ur: "حسین", ar: "حسين", fa: "حسین", ps: "حسین" },
  "bilal": { ur: "بلال", ar: "بلال", fa: "بلال", ps: "بلال" },
  "usman": { ur: "عثمان", ar: "عثمان", fa: "عثمان", ps: "عثمان" },
  "osman": { ur: "عثمان", ar: "عثمان", fa: "عثمان", ps: "عثمان" },
  "othman": { ur: "عثمان", ar: "عثمان", fa: "عثمان", ps: "عثمان" },
  "umar": { ur: "عمر", ar: "عمر", fa: "عمر", ps: "عمر" },
  "omer": { ur: "عمر", ar: "عمر", fa: "عمر", ps: "عمر" },
  "malik": { ur: "ملک", ar: "مالك", fa: "ملک", ps: "ملک" },
  "syed": { ur: "سید", ar: "سيد", fa: "سید", ps: "سید" },
  "shaikh": { ur: "شیخ", ar: "شيخ", fa: "شیخ", ps: "شیخ" },
  "sheikh": { ur: "شیخ", ar: "شيخ", fa: "شیخ", ps: "شیخ" },
  "chaudhary": { ur: "چوہدری", ar: "شودري", fa: "چودهری", ps: "چوهدری" },
  "bhatti": { ur: "بھٹی", ar: "بهتي", fa: "بهتی", ps: "بهټي" },
  "niazi": { ur: "نیازی", ar: "نيازي", fa: "نیازی", ps: "نیازی" },
  "durrani": { ur: "درانی", ar: "دراني", fa: "درانی", ps: "درانی" },
  "kakar": { ur: "کاکڑ", ar: "كاكر", fa: "کاکړ", ps: "کاکړ" },
  "achakzai": { ur: "اچکزئی", ar: "أشاكزاي", fa: "اچکزی", ps: "اچکزی" },
  "tareen": { ur: "ترین", ar: "ترين", fa: "ترین", ps: "ترین" },
  "marwat": { ur: "مروت", ar: "مروات", fa: "مروت", ps: "مروت" },
  "wazir": { ur: "وزیر", ar: "وزير", fa: "وزیر", ps: "وزیر" },
  "damaan": { ur: "دامان", ar: "دامان", fa: "دامان", ps: "دامان" },
  "dgt": { ur: "ڈی جی ٹی", ar: "دي جي تي", fa: "دی جی تی", ps: "ډي جي ټي" },
  "llc": { ur: "ایل ایل سی", ar: "ذ.م.م", fa: "با مسئولیت محدود", ps: "LLC" },
  "fzco": { ur: "ایف زیڈ سی او", ar: "ش.م.ح", fa: "FZCO", ps: "FZCO" },
  "trading": { ur: "ٹریڈنگ", ar: "تجارة", fa: "تجارت", ps: "سوداګري" },
  "company": { ur: "کمپنی", ar: "شركة", fa: "شرکت", ps: "شرکت" },
  "import": { ur: "امپورٹ", ar: "استيراد", fa: "واردات", ps: "واردات" },
  "export": { ur: "ایکسپورٹ", ar: "تصدير", fa: "صادرات", ps: "صادرات" },
  "steel": { ur: "اسٹیل", ar: "فولاذ", fa: "فولاد", ps: "فولاد" },
  "purchase": { ur: "پرچیز", ar: "شراء", fa: "خرید", ps: "پیرود" },
  "united arab emirates": { ur: "متحدہ عرب امارات", ar: "الإمارات العربية المتحدة", fa: "امارات متحده عربی", ps: "متحده عربي امارات" },
  "uae": { ur: "یو اے ای", ar: "الإمارات", fa: "امارات", ps: "امارات" },
  "dubai": { ur: "دبئی", ar: "دبي", fa: "دبی", ps: "دوبۍ" },
  "amart dubai": { ur: "امارت دبئی", ar: "إمارة دبي", fa: "امارت دبی", ps: "دوبۍ امارت" },
  "amart": { ur: "امارت", ar: "إمارة", fa: "امارت", ps: "امارت" },
  "amarat": { ur: "امارت", ar: "إمارة", fa: "امارت", ps: "امارت" },
  "emirates": { ur: "امارات", ar: "الإمارات", fa: "امارات", ps: "امارات" },
  "deira": { ur: "دیرہ", ar: "ديرة", fa: "دیره", ps: "دیره" },
  "dyrh": { ur: "دیرہ", ar: "ديرة", fa: "دیره", ps: "دیره" },
  "al ras": { ur: "الراس", ar: "الراس", fa: "الراس", ps: "الراس" },
  "ras": { ur: "راس", ar: "رأس", fa: "راس", ps: "راس" },
  "aind": { ur: "اینڈ", ar: "و", fa: "و", ps: "او" },
  "and": { ur: "اینڈ", ar: "و", fa: "و", ps: "او" },

  // ── Countries the ERP operates in / trades with (verified renderings) ─────
  "pakistan": { ur: "پاکستان", ar: "باكستان", fa: "پاکستان", ps: "پاکستان" },
  "afghanistan": { ur: "افغانستان", ar: "أفغانستان", fa: "افغانستان", ps: "افغانستان" },
  "india": { ur: "بھارت", ar: "الهند", fa: "هند", ps: "هند" },
  "china": { ur: "چین", ar: "الصين", fa: "چین", ps: "چین" },
  "iran": { ur: "ایران", ar: "إيران", fa: "ایران", ps: "ایران" },
  "russia": { ur: "روس", ar: "روسيا", fa: "روسیه", ps: "روسیه" },
  "kazakhstan": { ur: "قازقستان", ar: "كازاخستان", fa: "قزاقستان", ps: "قزاقستان" },
  "tajikistan": { ur: "تاجکستان", ar: "طاجيكستان", fa: "تاجیکستان", ps: "تاجکستان" },
  "turkmenistan": { ur: "ترکمانستان", ar: "تركمانستان", fa: "ترکمنستان", ps: "ترکمنستان" },
  "uzbekistan": { ur: "ازبکستان", ar: "أوزبكستان", fa: "ازبکستان", ps: "ازبکستان" },
  "turkiye": { ur: "ترکیہ", ar: "تركيا", fa: "ترکیه", ps: "ترکیه" },
  "turkey": { ur: "ترکی", ar: "تركيا", fa: "ترکیه", ps: "ترکیه" },
  // ── Business words and places inside account / customer names (auto-converted names, owner decision 28-Nov) ──
  "office": { ur: "آفس", ar: "مكتب", fa: "دفتر", ps: "دفتر" },
  "sales": { ur: "سیلز", ar: "مبيعات", fa: "فروش", ps: "پلور" },
  "sale": { ur: "سیل", ar: "بيع", fa: "فروش", ps: "پلور" },
  "city": { ur: "سٹی", ar: "سيتي", fa: "سیتی", ps: "سټي" },
  "branch": { ur: "برانچ", ar: "فرع", fa: "شعبه", ps: "څانګه" },
  "account": { ur: "اکاؤنٹ", ar: "حساب", fa: "حساب", ps: "حساب" },
  "goods": { ur: "گڈز", ar: "بضائع", fa: "کالا", ps: "توکي" },
  "traders": { ur: "ٹریڈرز", ar: "تجار", fa: "بازرگانان", ps: "سوداګر" },
  "demo": { ur: "ڈیمو", ar: "تجريبي", fa: "نمایشی", ps: "ډیمو" },
  "personal": { ur: "پرسنل", ar: "شخصي", fa: "شخصی", ps: "شخصي" },
  "general": { ur: "جنرل", ar: "عام", fa: "عمومی", ps: "عمومي" },
  "main": { ur: "مین", ar: "رئيسي", fa: "اصلی", ps: "اصلي" },
  "business": { ur: "بزنس", ar: "أعمال", fa: "تجارت", ps: "سوداګري" },
  "customer": { ur: "کسٹمر", ar: "عميل", fa: "مشتری", ps: "پېرودونکی" },
  "supplier": { ur: "سپلائر", ar: "مورد", fa: "تأمین‌کننده", ps: "عرضه کوونکی" },
  "bank": { ur: "بینک", ar: "بنك", fa: "بانک", ps: "بانک" },
  "cash": { ur: "کیش", ar: "نقد", fa: "نقد", ps: "نغدي" },
  "store": { ur: "اسٹور", ar: "متجر", fa: "فروشگاه", ps: "هټۍ" },
  "shop": { ur: "شاپ", ar: "محل", fa: "مغازه", ps: "دوکان" },
  "transport": { ur: "ٹرانسپورٹ", ar: "نقل", fa: "حمل‌ونقل", ps: "ټرانسپورټ" },
  "quetta": { ur: "کوئٹہ", ar: "كويتا", fa: "کویته", ps: "کوټه" },
  "chaman": { ur: "چمن", ar: "تشمن", fa: "چمن", ps: "چمن" },
  "kabul": { ur: "کابل", ar: "كابول", fa: "کابل", ps: "کابل" },
  "karachi": { ur: "کراچی", ar: "كراتشي", fa: "کراچی", ps: "کراچۍ" },
  "lahore": { ur: "لاہور", ar: "لاهور", fa: "لاهور", ps: "لاهور" },
  "kumar": { ur: "کمار", ar: "كومار", fa: "کومار", ps: "کمار" },
  "manish": { ur: "منیش", ar: "منيش", fa: "منیش", ps: "منیش" },
  "haji": { ur: "حاجی", ar: "حاجي", fa: "حاجی", ps: "حاجي" },
  "waqas": { ur: "وقاص", ar: "وقاص", fa: "وقاص", ps: "وقاص" },
  "kamal": { ur: "کمال", ar: "كمال", fa: "کمال", ps: "کمال" },
  "omar": { ur: "عمر", ar: "عمر", fa: "عمر", ps: "عمر" },
  "adam": { ur: "آدم", ar: "آدم", fa: "آدم", ps: "آدم" },
  "mama": { ur: "ماما", ar: "ماما", fa: "ماما", ps: "ماما" },
  "wholesale": { ur: "ہول سیل", ar: "جملة", fa: "عمده‌فروشی", ps: "عمده پلور" },
  "dry": { ur: "ڈرائی", ar: "مجففة", fa: "خشک", ps: "وچ" },
  "fruit": { ur: "فروٹ", ar: "فواكه", fa: "میوه", ps: "مېوه" },
  "fruits": { ur: "فروٹس", ar: "فواكه", fa: "میوه‌ها", ps: "مېوې" },
  "desk": { ur: "ڈیسک", ar: "مكتب", fa: "میز", ps: "مېز" },
  "al": { ur: "ال", ar: "ال", fa: "ال", ps: "ال" },
  "nuts": { ur: "نٹس", ar: "مكسرات", fa: "آجیل", ps: "مغز" },
  "walnut": { ur: "اخروٹ", ar: "جوز", fa: "گردو", ps: "غوز" },
  "almond": { ur: "بادام", ar: "لوز", fa: "بادام", ps: "بادام" },
  "group": { ur: "گروپ", ar: "مجموعة", fa: "گروه", ps: "ګروپ" },
  "global": { ur: "گلوبل", ar: "عالمي", fa: "جهانی", ps: "نړیوال" },
  "admin": { ur: "ایڈمن", ar: "مسؤول", fa: "مدیر", ps: "مدیر" },
  "super": { ur: "سپر", ar: "سوبر", fa: "سوپر", ps: "سوپر" },
  "imran": { ur: "عمران", ar: "عمران", fa: "عمران", ps: "عمران" },
  "yaaqoub": { ur: "یعقوب", ar: "يعقوب", fa: "یعقوب", ps: "يعقوب" },
  "hamdan": { ur: "حمدان", ar: "حمدان", fa: "حمدان", ps: "حمدان" },
  "hidayat": { ur: "ہدایت", ar: "هداية", fa: "هدایت", ps: "هدایت" },
  "hikmat": { ur: "حکمت", ar: "حكمت", fa: "حکمت", ps: "حکمت" },
  "bismillah": { ur: "بسم اللہ", ar: "بسم الله", fa: "بسم‌الله", ps: "بسم الله" },
  "hai": { ur: "حی", ar: "حي", fa: "حی", ps: "حی" },
  "asad": { ur: "اسد", ar: "أسد", fa: "اسد", ps: "اسد" },
  "rohit": { ur: "روہت", ar: "روهت", fa: "روهیت", ps: "روهیت" },
  "irani": { ur: "ایرانی", ar: "إيراني", fa: "ایرانی", ps: "ایراني" },
  "pista": { ur: "پستہ", ar: "فستق", fa: "پسته", ps: "پسته" },
  "mundi": { ur: "منڈی", ar: "مندي", fa: "مندی", ps: "منډۍ" },
  "warehouse": { ur: "ویئر ہاؤس", ar: "مستودع", fa: "انبار", ps: "ګودام" },
  "investment": { ur: "سرمایہ کاری", ar: "استثمار", fa: "سرمایه‌گذاری", ps: "پانګونه" },
  "accounts": { ur: "اکاؤنٹس", ar: "حسابات", fa: "حساب‌ها", ps: "حسابونه" },
  "mashreqbank": { ur: "مشرق بینک", ar: "بنك المشرق", fa: "بانک مشرق", ps: "مشرق بانک" },
};

function romanizeToArabicSkeleton(word: string): string {
  const lower = word.toLowerCase();
  let out = "";
  let i = 0;
  while (i < lower.length) {
    const rest = lower.slice(i);
    let matched = false;
    for (const [seq, rep] of DIGRAPHS) {
      if (rest.startsWith(seq)) {
        out += rep;
        i += seq.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const ch = lower[i];
    out += SINGLES[ch] ?? ch;
    i += 1;
  }
  return out;
}

function romanizeWord(word: string, lang: SupportedLanguage): string {
  const clean = word.toLowerCase().trim();
  if (!clean) return word;
  
  // 1. Direct whole-word dictionary lookup
  const exact = AUTHENTIC_NAMES_DICT[clean];
  if (exact && exact[lang]) return exact[lang];

  // 2. Suffix stemming for compound "ullah" / "ollah" names
  const ullahSuffixes = ["ullah", "ollah", "ulla", "olla"];
  for (const suf of ullahSuffixes) {
    if (clean.length > suf.length + 2 && clean.endsWith(suf)) {
      const base = clean.slice(0, -suf.length);
      const baseMapped = AUTHENTIC_NAMES_DICT[base]?.[lang] || romanizeWord(base, lang);
      const ullahWord = lang === "ar" ? "الله" : lang === "fa" ? "‌الله" : "اللہ";
      return `${baseMapped} ${ullahWord}`.trim();
    }
  }

  // 3. Prefix stemming for "abdul-" / "abdel-" names
  const abdulPrefixes = ["abdul", "abdel", "abd"];
  for (const pref of abdulPrefixes) {
    if (clean.length > pref.length + 2 && clean.startsWith(pref)) {
      const remainder = clean.slice(pref.length);
      const remMapped = AUTHENTIC_NAMES_DICT[remainder]?.[lang] || romanizeWord(remainder, lang);
      const abdulWord = lang === "ar" ? "عبد ال" : "عبدال";
      return `${abdulWord}${remMapped}`.trim();
    }
  }

  // 4. Fallback character skeleton with overrides
  return romanizeToArabicSkeleton(word);
}

const URDU_CANONICAL_CORRECTIONS: Array<[RegExp, string]> = [
  [/اسماٹ[و]*ل[ل]*اہ/gi, "عصمت اللہ"],
  [/اسمات[و]*ل[ل]*اہ/gi, "عصمت اللہ"],
  [/عصمت[و]*ل[ل]*اہ/gi, "عصمت اللہ"],
  [/ابد[و]*ل[ل]*اہ/gi, "عبداللہ"],
  [/ابدا[ل]*لہ/gi, "عبداللہ"],
  [/تاج[ ]*بیب[و]*ل[ل]*اہ/gi, "تاج حبیب اللہ"],
  [/تاج[ ]*حبیب[و]*ل[ل]*اہ/gi, "تاج حبیب اللہ"],
  [/تاجبیب/gi, "تاج حبیب"],
  [/ناسیب[و]*ل[ل]*اہ/gi, "نصیب اللہ"],
  [/نسیب[و]*ل[ل]*اہ/gi, "نصیب اللہ"],
  [/نکیب[و]*ل[ل]*اہ/gi, "نقیب اللہ"],
  [/نقیب[و]*ل[ل]*اہ/gi, "نقیب اللہ"],
  [/نجیب[و]*ل[ل]*اہ/gi, "نجیب اللہ"],
  [/فارید[و]*ل[ل]*اہ/gi, "فرید اللہ"],
  [/فرید[و]*ل[ل]*اہ/gi, "فرید اللہ"],
  [/حسیب[و]*ل[ل]*اہ/gi, "حسیب اللہ"],
  [/سان[و]*ل[ل]*اہ/gi, "ثناء اللہ"],
  [/ثناء[ ]*شاہباز/gi, "ثناء شہباز"],
  [/اسماٹ/gi, "عصمت"],
  [/ابدول/gi, "عبدال"]
];

/** Transliterate a proper noun (place/person name) into the target script. English passes through unchanged. */
export function transliterateProperNoun(text: string, lang: SupportedLanguage): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  // English view of a name that was typed in Arabic / Urdu / Persian / Pashto script → Latin (never leave source-script text in the English UI).
  if (lang === "en") return /[؀-ۿ]/.test(trimmed) ? transliterateToLatin(trimmed) : trimmed;

  // 1. Check full multi-word phrase in authentic dictionary
  const fullKey = trimmed.toLowerCase();
  if (AUTHENTIC_NAMES_DICT[fullKey]?.[lang]) {
    return AUTHENTIC_NAMES_DICT[fullKey][lang];
  }

  // 2. If already in Perso-Arabic script, apply authentic Urdu/Arabic phonetic corrections
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    let corrected = trimmed;
    for (const [re, repl] of URDU_CANONICAL_CORRECTIONS) {
      corrected = corrected.replace(re, repl);
    }
    return corrected;
  }

  // 3. Split on words while preserving punctuation and whitespace delimiters
  const parts = trimmed.split(/([\s,;&\-\/\.\(\)]+)/);
  const mapped = parts.map((part) => {
    if (!part || /^[\s,;&\-\/\.\(\)]+$/.test(part)) {
      if (part.includes("&")) {
        const andWord = lang === "ur" ? " اور " : lang === "ar" ? " و" : " اور ";
        return part.replace("&", andWord);
      }
      return part;
    }
    return romanizeWord(part, lang);
  });

  let skeleton = mapped.join("");

  // 4. Apply canonical corrections on the resulting skeleton
  for (const [re, repl] of URDU_CANONICAL_CORRECTIONS) {
    skeleton = skeleton.replace(re, repl);
  }

  const overrides = LANG_OVERRIDES[lang] ?? {};
  if (Object.keys(overrides).length === 0) return skeleton;

  let out = "";
  for (const ch of skeleton) {
    out += overrides[ch] ?? ch;
  }
  return out;
}

/**
 * Reverse direction: Perso-Arabic script (Urdu/Arabic/Persian/Pashto) -> Latin romanization.
 * Without this, a name typed in one of those scripts had no path to an English rendering at
 * all — autoTranslateText() fell back to literally copying the original script into the
 * "English" slot (a real source-language leak: selecting English would still show Urdu/Arabic/
 * Farsi/Pashto text). Covers the full Urdu/Pashto/Persian/Arabic letter inventory (retroflex
 * ٹ/ڈ/ڑ, Urdu/Pashto/Persian-only پ/چ/گ/ژ, Pashto-only ږ/ښ/ځ/ډ̢-family, Arabic-only ة/ث/ذ/ض/ظ/ع/غ,
 * hamza forms, diacritics), longest-match-first so multi-letter combinations (e.g. "خواہ")
 * resolve before single letters. Same "best-effort phonetic approximation" bar as the forward
 * direction above — not a linguistic authority, correctable via the manual-correction path.
 */
const REVERSE_MULTI: Array<[string, string]> = [
  // Common digraph-producing combinations, longest first.
  ["ای", "ai"], ["او", "au"], ["وا", "wa"], ["یا", "ya"],
  ["ھ", "h"] // aspiration marker (بھ -> bh handled by base+این combination via per-char pass below)
];

const REVERSE_SINGLES: Record<string, string> = {
  // Base letters shared across Urdu/Arabic/Persian/Pashto
  "ا": "a", "آ": "aa", "ب": "b", "پ": "p", "ت": "t", "ٹ": "t", "ث": "s",
  "ج": "j", "چ": "ch", "ح": "h", "خ": "kh", "د": "d", "ڈ": "d", "ذ": "z",
  "ر": "r", "ڑ": "r", "ز": "z", "ژ": "zh", "س": "s", "ش": "sh", "ص": "s",
  "ض": "z", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "q",
  "ک": "k", "ك": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "ں": "n", "و": "w",
  "ہ": "h", "ه": "h", "ۀ": "h", "ۃ": "h", "ة": "h", "ء": "", "ی": "y", "ے": "e", "ئ": "y",
  // Pashto-specific
  "ټ": "t", "ډ": "d", "ړ": "r", "ږ": "g", "ښ": "kh", "ځ": "z", "څ": "ts",
  "ڼ": "n", "ۍ": "ai", "ې": "e", "ۂ": "h", "ګ": "g", "ڲ": "g", "ڳ": "g", "ڱ": "ng",
  // Persian-specific / diacritics
  "أ": "a", "إ": "e", "ؤ": "o", "ي": "y", "ٱ": "a", "ﻻ": "la",
  // Tanween / harakat -> dropped
  "ً": "", "ٌ": "", "ٍ": "", "َ": "", "ُ": "", "ِ": "", "ّ": "", "ْ": "", "ٓ": "", "ٰ": "a",
  // Zero-width joiners / non-joiners -> dropped
  "‌": "", "‍": "", "‎": "", "‏": "", "﻿": "",
  // Digits — Eastern Arabic-Indic (Persian/Urdu) and Arabic-Indic -> Latin
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9"
};

/** Reverse of transliterateProperNoun: script text in ur/ar/fa/ps -> a Latin/English rendering. */
export function transliterateToLatin(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;

  let out = "";
  let i = 0;
  while (i < trimmed.length) {
    const rest = trimmed.slice(i);
    let matched = false;
    for (const [seq, rep] of REVERSE_MULTI) {
      if (rest.startsWith(seq)) {
        out += rep;
        i += seq.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const ch = trimmed[i];
    if (ch in REVERSE_SINGLES) {
      out += REVERSE_SINGLES[ch];
    } else {
      // Not a recognized Perso-Arabic letter (space, digit, Latin passthrough, punctuation) —
      // keep as-is rather than dropping it.
      out += ch;
    }
    i += 1;
  }
  // Collapse accidental double spaces/letters from the char-by-char pass and title-case words.
  let latin = out.replace(/\s+/g, " ").trim();
  // Arabic punctuation -> Latin punctuation (an English view never keeps stray source-script marks)
  latin = latin.replace(/،/g, ",").replace(/؛/g, ";").replace(/؟/g, "?");

  // Readability pass: Perso-Arabic script omits short vowels, so the raw char map
  // yields consonant clusters ("Mhmd", "Ywsf"). Fix the most common Islamic name
  // fragments to their conventional Latin spelling (whole-word, case-insensitive).
  for (const [re, rep] of LATIN_NAME_CORRECTIONS) latin = latin.replace(re, rep);

  return latin
    .split(" ")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ");
}

// Common Perso-Arabic personal / place name fragments -> conventional Latin spelling.
// Applied after the char-by-char pass, whole-word only, so it never mangles a
// genuine word it does not know (that word just stays consonant-only).
const LATIN_NAME_CORRECTIONS: Array<[RegExp, string]> = ([
  ["mhmd", "muhammad"], ["mohmd", "mohammad"], ["ahmd", "ahmad"], ["ahmed", "ahmed"],
  ["hamd", "hamid"], ["mahmwd", "mahmood"], ["mahmwod", "mahmood"], ["mhmwd", "mahmood"],
  ["ywsf", "yousuf"], ["ywswf", "yousuf"], ["ysf", "yousuf"], ["ibrahym", "ibrahim"],
  ["ismayyl", "ismail"], ["ismaayl", "ismail"], ["abdallh", "abdullah"], ["abdallah", "abdullah"],
  ["abdalrhmn", "abdurrahman"], ["abdalrahman", "abdurrahman"], ["rhmn", "rahman"],
  ["rhym", "rahim"], ["karym", "karim"], ["halym", "halim"], ["hakym", "hakim"],
  ["shryf", "sharif"], ["nabyl", "nabil"], ["jamyl", "jamil"], ["khalyl", "khalil"],
  ["saayd", "saeed"], ["sayyd", "sayed"], ["syd", "syed"], ["zynb", "zainab"],
  ["ftmh", "fatima"], ["fatmh", "fatima"], ["aayshh", "aisha"], ["aaysh", "aisha"],
  ["khan", "khan"], ["hsyn", "hussain"], ["hussyn", "hussain"], ["hsn", "hassan"],
  ["ali", "ali"], ["aly", "ali"], ["akbry", "akbari"], ["akbr", "akbar"],
  ["kabl", "kabul"], ["qndhar", "kandahar"], ["qandhar", "kandahar"], ["hrat", "herat"],
  ["jlalabad", "jalalabad"], ["mzar", "mazar"], ["qwyth", "quetta"], ["qyth", "quetta"],
  ["chmn", "chaman"], ["pshawr", "peshawar"], ["lahwr", "lahore"], ["krachy", "karachi"],
  ["nngrhar", "nangarhar"], ["ngrhar", "nangarhar"], ["swdagr", "sodagar"], ["swdagar", "sodagar"],
  ["tjarty", "tijarati"], ["tjarty", "tijarati"], ["adarh", "idara"], ["sharkt", "sharikat"],
  ["mnh", "manra"], ["baba", "baba"], ["saheb", "saheb"], ["hajy", "haji"], ["haajy", "haji"],
  ["dbyy", "dubai"], ["abwzby", "abu dhabi"], ["shrjh", "sharjah"], ["tstyng", "testing"],
  ["tyst", "test"], ["kmpny", "company"], ["kmpany", "company"], ["trady", "trading"],
  ["trdyng", "trading"], ["gljstan", "gulistan"], ["glstan", "gulistan"], ["fwd", "food"],
  ["shyl", "shell"], ["swybr", "super"], ["shahjhan", "shahjahan"], ["asghr", "asghar"],
  ["mft", "muft"], ["astar", "ustad"], ["astad", "ustad"], ["bsm allh", "bismillah"], ["bsm", "bismillah"],
  ["abdalslam", "abdulsalam"], ["nsrallh", "nasrullah"], ["nsraillh", "nasrullah"],
  ["wly", "wali"], ["shahnwaz", "shahnawaz"], ["jhan", "jahan"],
] as Array<[string, string]>).map(([k, v]) => [new RegExp(`\\b${k}\\b`, "gi"), v]);

const PERSO_ARABIC_RE = /[؀-ۿ]/;
const LATIN_RE = /[A-Za-z]/;

/** Urdu-only letters rewritten for an Arabic / Persian / Pashto reader (same script, their own letters). */
const SCRIPT_ADAPT: Partial<Record<SupportedLanguage, Record<string, string>>> = {
  ar: { "ٹ": "ت", "ڈ": "د", "ڑ": "ر", "ں": "ن", "ے": "ي", "ۓ": "ئ", "ی": "ي", "ہ": "ه", "ۂ": "ه", "ھ": "ه", "ک": "ك", "گ": "ج", "پ": "ب", "چ": "تش", "ژ": "ج" },
  fa: { "ٹ": "ت", "ڈ": "د", "ڑ": "ر", "ں": "ن", "ے": "ی", "ۓ": "ئ", "ہ": "ه", "ۂ": "ه", "ھ": "ه" },
  ps: { "ٹ": "ټ", "ڈ": "ډ", "ڑ": "ړ", "ں": "ن", "ے": "ې", "ۓ": "ئ", "ہ": "ه", "ۂ": "ه", "ھ": "ه" }
};

function adaptScript(text: string, lang: SupportedLanguage): string {
  const table = SCRIPT_ADAPT[lang];
  if (!table) return text;
  let out = "";
  for (const ch of text) out += table[ch] ?? ch;
  return out;
}

const KEEP_ACRONYMS = new Set(["KPT", "LLC", "FZE", "FZC", "FZCO", "FZ", "LTD", "PVT", "PLC", "INC", "CO", "DMCC", "JAFZA", "UAE", "USA", "UK", "KSA", "AE", "PK", "AF", "IR", "CN", "IN", "SA", "ACC", "GEN", "BC", "PS", "DR", "CR", "VAT", "TRN", "NTN", "ID", "PO", "CC"]);

/** A token that is a code / reference ("AE-006", "ACC-000174", "LLC", "PK") — never converted. */
function isCodeToken(token: string): boolean {
  return /\d/.test(token) || KEEP_ACRONYMS.has(token.toUpperCase().replace(/\.$/, "")) && token === token.toUpperCase();
}

/** Latin name → target script, word by word: whole name / whole word from the curated dictionary first, codes kept. */
function latinNameToScript(text: string, lang: SupportedLanguage): string {
  const whole = AUTHENTIC_NAMES_DICT[text.trim().toLowerCase()]?.[lang];
  if (whole) return whole;
  return text
    .split(/(\s+|[(),/&]+)/)
    .map((part) => {
      if (!part || !LATIN_RE.test(part)) return part;
      if (isCodeToken(part)) return part;
      return AUTHENTIC_NAMES_DICT[part.toLowerCase()]?.[lang] ?? transliterateProperNoun(part, lang);
    })
    .join("");
}

// Converted output → the saved name it came from, so SavedText can mark it "auto" wherever it is rendered.
const AUTO_SOURCES = new Map<string, string>();
const AUTO_SOURCES_MAX = 5000;
function rememberAuto(lang: string, converted: string, saved: string) {
  if (AUTO_SOURCES.size >= AUTO_SOURCES_MAX) AUTO_SOURCES.clear();
  AUTO_SOURCES.set(`${lang}|${converted}`, saved);
}

/** The saved name an automatically converted name was made from (undefined when `text` is not an automatic conversion). */
export function autoNameSource(text: string, lang: string): string | undefined {
  return AUTO_SOURCES.get(`${lang}|${text}`);
}

export type LocalizedName = { text: string; auto: boolean; saved: string };

/**
 * A NAME (account, customer, company, bank, branch, person) in the viewer's language.
 * Owner decision 28-Nov (replaces Issue #36's "saved name only"): the saved name stays unchanged in the database, but it is
 * shown in the viewer's script — an approved / curated variant when one exists, otherwise an automatic conversion through the
 * local dictionary and translator, flagged `auto` so the UI marks it:
 *   - English viewer, name typed in Urdu / Pashto / Persian / Arabic → Latin spelling ("حاجی نجیب اللہ" → "Haji Najibullah");
 *   - Urdu / Arabic / Persian / Pashto viewer, name typed in English → that script ("Manish kumar" → "منیش کمار");
 *   - Arabic / Persian / Pashto viewer, name typed in Urdu → the same name with their own letters (ٹ→ت, ے→ي …).
 * Codes and references inside a name ("AE-006", "LLC") are kept as they are.
 */
export function autoLocalizeName(val: string | null | undefined, lang: string = "en"): LocalizedName {
  const saved = val == null ? "" : String(val);
  const trimmed = saved.trim();
  if (!trimmed) return { text: saved, auto: false, saved };
  const curated = AUTHENTIC_NAMES_DICT[trimmed.toLowerCase()]?.[lang];
  if (curated && lang !== "en") return { text: curated, auto: false, saved };
  const target = lang as SupportedLanguage;
  let text = saved;
  if (lang === "en") {
    if (PERSO_ARABIC_RE.test(trimmed)) text = suggestLatinName(trimmed);
  } else if (PERSO_ARABIC_RE.test(trimmed)) {
    text = adaptScript(trimmed, target);
  } else if (LATIN_RE.test(trimmed)) {
    text = latinNameToScript(trimmed, target);
  }
  const auto = Boolean(text) && text !== saved;
  if (!auto) return { text: saved, auto: false, saved };
  rememberAuto(lang, text, saved);
  return { text, auto, saved };
}

/** Display a NAME in `lang` (see autoLocalizeName): curated variant, else the automatic conversion, else the saved name. */
export function localizeName(val: string | null | undefined, lang: string = "en"): string {
  if (!val) return "";
  return autoLocalizeName(val, lang).text;
}

/** Goods on a bill, in the viewer's language: "Walnut Kernel + Black Matpe" and "A · B" are translated name by name. */
export function localizeGoods(val: string | null | undefined, lang: string = "en"): string {
  if (!val) return "";
  return val.split(/(\s*[+·,]\s*)/).map((part, i) => (i % 2 ? part : localizeName(part, lang))).join("");
}

/** Localize or transliterate any business/entity term dynamically into the target language. Not for names — use localizeName. */
export function localizeTerm(val: string | null | undefined, lang: string = "en"): string {
  if (!val) return "";
  if (lang === "en") return val;
  return transliterateProperNoun(val, lang as SupportedLanguage);
}


// ── Review-queue SUGGESTION for an English spelling of a name typed in Urdu / Pashto / Persian / Arabic script ──────────────
// Never displayed as the name: it only pre-fills a suggestion in Translation Management, where a person accepts or corrects it
// (that person's entry is the approved English variant). The char-by-char rendering above drops short vowels ("Namt Allah");
// common name parts, honorifics and trade words are looked up whole, "-ullah" / "-uddin" / "-zai" forms are joined.
const NAME_LEXICON: Record<string, string> = {
  // honorifics / titles
  "حاجی": "Haji", "ملا": "Mulla", "سردار": "Sardar", "ڈاکٹر": "Dr.", "استاد": "Ustad", "استاز": "Ustad", "ماما": "Mama",
  "خان": "Khan", "شاہ": "Shah", "سید": "Syed", "مولوی": "Maulvi", "مولانا": "Maulana", "میاں": "Mian", "صاحب": "Sahib",
  "آغا": "Agha", "بابا": "Baba", "ملک": "Malik", "چوہدری": "Chaudhry", "حضرت": "Hazrat", "شیخ": "Sheikh", "قاری": "Qari",
  // given names and name parts
  "محمد": "Muhammad", "احمد": "Ahmad", "محمود": "Mahmood", "المحمود": "Al Mahmood", "علی": "Ali", "حسن": "Hassan", "حسین": "Hussain",
  "کریم": "Karim", "پہلوان": "Pehlwan", "گل": "Gul", "جمع": "Juma", "جمعہ": "Juma", "سلیم": "Saleem", "ستار": "Sattar",
  "رحمن": "Rehman", "رحمان": "Rahman", "نعمت": "Naimat", "سفر": "Safar", "خیر": "Khair", "فتح": "Fateh", "یوسف": "Yousuf",
  "غلام": "Ghulam", "امین": "Amin", "نجیب": "Najib", "سخی": "Sakhi", "پیر": "Pir", "فدا": "Fida", "داد": "Dad", "ظریف": "Zarif",
  "عارف": "Arif", "نافع": "Nafi", "شفیع": "Shafi", "روزی": "Rozi", "مہربان": "Mehrban", "سعید": "Saeed", "سیعد": "Saeed",
  "فضل": "Fazal", "ولی": "Wali", "جان": "Jan", "عزیز": "Aziz", "نور": "Noor", "گلاب": "Gulab", "شیر": "Sher", "زمان": "Zaman",
  "ظاہر": "Zahir", "نذیر": "Nazir", "بشیر": "Bashir", "رشید": "Rashid", "حمید": "Hamid", "مجید": "Majid", "وحید": "Waheed",
  "امان": "Aman", "عصمت": "Asmat", "عزت": "Izzat", "نصیب": "Naseeb", "کلیم": "Kaleem", "حبیب": "Habib", "محیب": "Muhib",
  "نقیب": "Naqib", "روح": "Ruh", "نصر": "Nasr", "رحمت": "Rahmat", "سمیع": "Sami", "عطا": "Ata", "ذبیح": "Zabih", "احسان": "Ehsan",
  "سیف": "Saif", "کرم": "Karam", "برکت": "Barkat", "حمد": "Hamd", "سابد": "Sabid", "اصغر": "Asghar", "اکبر": "Akbar",
  "شاجھان": "Shahjahan", "شاہجہان": "Shahjahan", "متین": "Mateen", "ماتین": "Mateen", "عبدال": "Abdul", "عبد": "Abdul",
  "عبدالسلام": "Abdul Salam", "عبدالقیوم": "Abdul Qayyum", "عبدالباقی": "Abdul Baqi", "عبدالحی": "Abdul Hai",
  "عبدالرحمن": "Abdul Rahman", "عبدالرحمان": "Abdul Rahman", "عبدالمتین": "Abdul Mateen", "عبداللہ": "Abdullah",
  "ضیاالحق": "Ziaul Haq", "ضیاءالحق": "Ziaul Haq", "بسم": "Bismillah", "یار": "Yar", "دوست": "Dost", "طاہر": "Tahir",
  "مغٹ": "Mughat", "قیوم": "Qayyum", "باقی": "Baqi", "سلام": "Salam", "اللہ": "Allah", "الله": "Allah",
  // trade words, places and business terms that appear inside account names
  "بادام": "Badam", "زیرہ": "Zeera", "مغز": "Maghz", "مرچ": "Mirch", "منڈی": "Mandi", "والا": "Wala", "والے": "Wale",
  "باڈر": "Border", "بارڈر": "Border", "کمیشن": "Commission", "کار": "Kar", "ایجنٹ": "Agent", "ڈرایی": "Dry", "ڈرائی": "Dry",
  "فروٹ": "Fruit", "کمپنی": "Company", "اینڈ": "&", "اور": "&", "ویش": "Wesh", "کریانہ": "Kiryana", "مرچنٹ": "Merchant",
  "بروکر": "Broker", "پنیر": "Paneer", "اناردانہ": "Anardana", "مارکہ": "Marka", "ٹرانسپورٹ": "Transport", "کسٹم": "Customs",
  "کلیرنگ": "Clearing", "اکاونٹ": "Account", "اکاؤنٹ": "Account", "کھاتہ": "Khata", "آفس": "Office", "ٹوٹل": "Total",
  "خریداری": "Purchase", "فروخت": "Sales", "برنس": "Business", "بزنس": "Business", "پرسنل": "Personal", "ذاتی": "Personal",
  "دفتر": "Office", "گڈز": "Goods", "سامان": "Goods", "کسٹمر": "Customer", "سپلائر": "Supplier", "شاخ": "Branch", "برانچ": "Branch",
  "سٹی": "City", "شہر": "City", "بینک": "Bank", "کیش": "Cash", "نقد": "Cash",
  "سرمایہ": "Sarmaya", "کاری": "Kari", "دبی": "Dubai", "دبئی": "Dubai", "چمن": "Chaman", "کوئٹہ": "Quetta", "کندھار": "Kandahar",
  "قندھار": "Kandahar", "واھگہ": "Wahga", "واہگہ": "Wahga", "پاک": "Pak", "افغان": "Afghan", "شخص": "Shakhs", "درمان": "Darman",
  "وفا": "Wafa", "تیری": "Teri", "پٹہ": "Patta", "ڈوڈی": "Dodi", "ٹریڈرز": "Traders", "ٹریڈنگ": "Trading", "جنرل": "General",
  "تجری": "Tijori", "ضیاء": "Zia", "الحق": "ul Haq", "کلیرینگ": "Clearing", "ڈودی": "Dodi", "بادر": "Badar", "نانی": "Nani", "وھاب": "Wahab", "وہاب": "Wahab", "شخصی": "Personal", "ھاشم": "Hashim", "ہاشم": "Hashim", "لعل": "Lal", "نمک": "Namak", "مرزا": "Mirza", "مال": "Maal", "خرید": "Purchase", "نزیر": "Nazir", "شوکت": "Shaukat", "برادرز": "Brothers", "ھدایت": "Hidayat", "ہدایت": "Hidayat", "کویٹہ": "Quetta", "گھر": "Home", "خرچہ": "Expense", "خراچہ": "Expense", "خرچ": "Expense", "عبید": "Obaid", "ڈاریی": "Dry", "فروت": "Fruit", "دوکان": "Shop", "دکان": "Shop", "مہک": "Mehak", "انسپکٹر": "Inspector", "رسول": "Rasool", "برمہ": "Burma", "عرفان": "Irfan", "پراچہ": "Paracha", "طفیل": "Tufail", "کاجو": "Cashew", "شمس": "Shams", "چمک": "Chamak", "کیلم": "Kaleem", "عمران": "Imran", "یعقوب": "Yaqoob", "حمدان": "Hamdan", "حکمت": "Hikmat", "وقاص": "Waqas", "قرض": "Loan", "نیا": "New", "وکیل": "Wakil",
  "فیصل": "Faisal", "رضوان": "Rizwan", "فقیر": "Faqir", "روڈ": "Road", "پارکنگ": "Parking", "کرایہ": "Kiraya", "سعد": "Saad", "المخدوم": "Al Makhdoom", "ایم": "M", "ایچ": "H", "رفیع": "Rafi", "لنگری": "Langri", "الرحمان": "ur Rahman", "جانان": "Janan", "بندر": "Bandar", "عباس": "Abbas", "ادوزی": "Adozai", "پلی": "Pali", "کا": "Ka"
};
const ULLAH_RE = /^(.+?)(اللہ|الله|آللہ)$/;
const UDDIN_RE = /^(.+?)(الدین|الدّین)$/;
const ZAI_RE = /^(.+?)(زئی|زیی|زی)$/;

function lexiconWord(word: string): string | null {
  const clean = word.replace(/[ؐ-ًؚ-ٰٟ]/g, "");
  return NAME_LEXICON[clean] ?? null;
}

/** A suggested English spelling of a name typed in Perso-Arabic script (review queue only — never shown as the name). */
export function suggestLatinName(text: string): string {
  const words = String(text ?? "").replace(/[ؐ-ًؚ-ٰٟ]/g, "").trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    // "X اللہ" written as two words is one name: Naimatullah, Asmatullah
    if ((word === "اللہ" || word === "الله" || word === "آللہ") && out.length && i > 0 && words[i - 1] !== "بسم") {
      out[out.length - 1] = `${out[out.length - 1]}ullah`;
      continue;
    }
    if (word === "اللہ" && words[i - 1] === "بسم") continue; // "بسم اللہ" → Bismillah
    if ((word === "الدین" || word === "الدّین") && out.length) {
      out[out.length - 1] = `${out[out.length - 1]}uddin`; // "امان الدین" → Amanuddin
      continue;
    }
    const known = lexiconWord(word);
    if (known) { out.push(known); continue; }
    const ullah = word.match(ULLAH_RE);
    if (ullah) { out.push(`${lexiconWord(ullah[1]) ?? transliterateToLatin(ullah[1])}ullah`); continue; }
    const uddin = word.match(UDDIN_RE);
    if (uddin) { out.push(`${lexiconWord(uddin[1]) ?? transliterateToLatin(uddin[1])}uddin`); continue; }
    const zai = word.match(ZAI_RE);
    if (zai && zai[1].length >= 2) { out.push(`${lexiconWord(zai[1]) ?? transliterateToLatin(zai[1])}zai`); continue; }
    // "داداللہ" style already handled; "فدامحمد" / "دادخان" / "خیرمحمد": a known part glued to a known part
    const glued = Object.keys(NAME_LEXICON).find((part) => part.length >= 2 && word.endsWith(part) && lexiconWord(word.slice(0, word.length - part.length)));
    if (glued) { out.push(`${lexiconWord(word.slice(0, word.length - glued.length))} ${NAME_LEXICON[glued]}`); continue; }
    out.push(/[؀-ۿ]/.test(word) ? transliterateToLatin(word) : word);
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}
