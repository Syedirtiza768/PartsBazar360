/**
 * Reads a search typed in Arabic into the English words the catalogue is
 * written in. Part titles are English, so an Arabic search would otherwise
 * find nothing. The words are the ones Gulf parts counters use, beside the
 * standard Arabic names. A word this list does not know is left out of the
 * search and reported, so the page can say what it searched for.
 */

/** Arabic term → English search words. Longer terms are matched first. */
const TERMS: Array<[string, string]> = [
  // Brakes
  ["فحمات فرامل", "brake pads"], ["فحمات", "brake pads"], ["سفايف", "brake pads"], ["تيل فرامل", "brake pads"],
  ["اقمشه فرامل", "brake pads"], ["هوبات", "brake disc"], ["هوب", "brake disc"], ["ديسكات", "brake disc"],
  ["اقراص فرامل", "brake disc"], ["قرص فرامل", "brake disc"], ["كليبر", "brake caliper"], ["كاليبر", "brake caliper"],
  ["ماستر فرامل", "brake master cylinder"], ["باكم", "brake booster"], ["لي فرامل", "brake hose"],
  ["خرطوم فرامل", "brake hose"], ["حساس ايه بي اس", "abs sensor"], ["فرامل", "brake"], ["بريك", "brake"],
  // Suspension
  ["مساعدات", "shock absorber"], ["مساعد", "shock absorber"], ["ممتص صدمات", "shock absorber"],
  ["مقصات", "control arm"], ["مقص", "control arm"], ["جلد مقص", "control arm bushing"], ["جلود مقصات", "control arm bushing"],
  ["جلب", "bushing"], ["جلبه", "bushing"], ["كرسي مساعد", "strut mount"], ["كراسي مساعدات", "strut mount"],
  ["كرسي مكينه", "engine mount"], ["كراسي مكينه", "engine mount"], ["كرسي محرك", "engine mount"],
  ["كرسي قير", "transmission mount"], ["كرسي جير", "transmission mount"],
  ["عمود توازن", "stabilizer bar"], ["مسمار توازن", "stabilizer link"], ["ذراع توازن", "stabilizer link"],
  ["جلد عمود توازن", "stabilizer bushing"], ["ركبه", "ball joint"], ["ركب", "ball joint"], ["بيضه", "ball joint"],
  ["بيضات", "ball joint"], ["سبرنق", "coil spring"], ["يايات", "coil spring"], ["ياي", "coil spring"],
  ["زنبرك", "coil spring"], ["رمان بلي", "wheel bearing"], ["رمانه", "wheel bearing"], ["بلي عجل", "wheel bearing"],
  ["بيرنق", "wheel bearing"], ["صره", "wheel hub"], ["فلنجه", "wheel hub"],
  // Steering
  ["علبه دركسون", "steering rack"], ["جير دركسون", "steering rack"], ["طرمبه دركسون", "power steering pump"],
  ["طرمبه باور", "power steering pump"], ["راس ذراع", "tie rod end"], ["روس اذرعه", "tie rod end"],
  ["ذراع دركسون", "tie rod"], ["اذرعه", "tie rod"], ["دركسون", "steering"], ["مقود", "steering wheel"],
  // Engine
  ["بواجي", "spark plug"], ["بوجيهات", "spark plug"], ["شمعات احتراق", "spark plug"], ["كويلات", "ignition coil"],
  ["كويل", "ignition coil"], ["سير مكينه", "drive belt"], ["سير تايمن", "timing belt"], ["جنزير", "timing chain"],
  ["شداد سير", "belt tensioner"], ["شداد", "tensioner"], ["سير", "belt"], ["وجه راس", "head gasket"],
  ["وجيه", "gasket"], ["وجه", "gasket"], ["صوفه", "oil seal"], ["صوف", "oil seal"], ["طرمبه زيت", "oil pump"],
  ["طرمبه ماء", "water pump"], ["طرمبه مويه", "water pump"], ["مضخه ماء", "water pump"],
  ["فلتر زيت", "oil filter"], ["فلتر هواء", "air filter"], ["فلتر مكيف", "cabin filter"],
  ["فلتر بنزين", "fuel filter"], ["فلتر ديزل", "fuel filter"], ["فلتر قير", "transmission filter"], ["فلتر", "filter"],
  ["ثروتل", "throttle body"], ["بوابه هواء", "throttle body"], ["حساس اكسجين", "oxygen sensor"],
  ["حساس شكمان", "oxygen sensor"], ["حساس كرنك", "crankshaft sensor"], ["حساس كام", "camshaft sensor"],
  ["تيربو", "turbocharger"], ["توربو", "turbocharger"], ["بخاخات", "fuel injector"], ["بخاخ", "fuel injector"],
  ["طرمبه بنزين", "fuel pump"], ["مضخه وقود", "fuel pump"], ["غطا بلوف", "valve cover"],
  ["غطاء صمامات", "valve cover"], ["كارتير", "oil pan"], ["كرتير", "oil pan"], ["ثرموستات", "thermostat"],
  ["بلف حراره", "thermostat"], ["مكينه", "engine"], ["ماكينه", "engine"], ["محرك", "engine"],
  // Cooling and air conditioning
  ["مروحه رديتر", "radiator fan"], ["قربه ماء", "coolant reservoir"], ["قربه رديتر", "coolant reservoir"],
  ["لي رديتر", "radiator hose"], ["خرطوم رديتر", "radiator hose"], ["رديتر", "radiator"], ["راديتر", "radiator"],
  ["رادياتير", "radiator"], ["كمبروسر مكيف", "ac compressor"], ["كمبروسر", "ac compressor"],
  ["ثلاجه مكيف", "evaporator"], ["ثلاجه", "evaporator"], ["كندنسر", "condenser"], ["كوندنسر", "condenser"],
  ["مروحه مكيف", "blower motor"], ["بلور", "blower motor"], ["مروحه", "fan"], ["مكيف", "air conditioning"],
  // Electrical
  ["دينمو", "alternator"], ["سلف", "starter"], ["بطاريه", "battery"], ["كمبيوتر مكينه", "engine control module"],
  ["كمبيوتر", "control module"], ["علبه فيوزات", "fuse box"], ["فيوزات", "fuse"], ["فيوز", "fuse"],
  ["بوري", "horn"], ["هرن", "horn"], ["ماطور قزاز", "window motor"], ["ماكينه قزاز", "window regulator"],
  ["مكينه زجاج", "window regulator"], ["ماطور مساحات", "wiper motor"], ["مساحات", "wiper blade"],
  ["سويتش", "switch"], ["مفتاح", "switch"], ["حساس", "sensor"], ["ضفيره", "wiring harness"],
  // Lighting
  ["كشاف ضباب", "fog light"], ["كشافات ضباب", "fog light"], ["شمعات", "headlight"], ["شمعه", "headlight"],
  ["مصباح امامي", "headlight"], ["كشاف", "headlight"], ["اسطبات", "tail light"], ["اسطب", "tail light"],
  ["مصباح خلفي", "tail light"], ["اشارات", "turn signal"], ["اشاره", "turn signal"], ["لمبات", "bulb"], ["لمبه", "bulb"],
  // Body
  ["صدام امامي", "front bumper"], ["صدام خلفي", "rear bumper"], ["صدام", "bumper"], ["كبوت", "hood"],
  ["بطانه رفرف", "fender liner"], ["رفرف", "fender"], ["شبك", "grille"], ["مسكه باب", "door handle"],
  ["يد باب", "door handle"], ["باب", "door"], ["شنطه", "trunk lid"], ["مرايا", "mirror"], ["مرايه", "mirror"],
  ["مراه", "mirror"], ["زجاج امامي", "windshield"], ["قزاز امامي", "windshield"], ["قزاز", "glass"],
  ["زجاج", "glass"], ["غطاء", "cover"], ["غطا", "cover"],
  // Transmission and driveline
  ["ناقل حركه", "transmission"], ["قير", "transmission"], ["جير", "transmission"], ["كلتشات", "clutch"],
  ["كلتش", "clutch"], ["دبرياج", "clutch"], ["جلده عكس", "cv boot"], ["عكوس", "axle shaft"], ["عكس", "axle shaft"],
  ["دفرنس", "differential"], ["دفرنش", "differential"], ["عمود كردان", "driveshaft"],
  // Exhaust
  ["دبه بيئه", "catalytic converter"], ["علبه بيئه", "catalytic converter"], ["دبه شكمان", "muffler"],
  ["شكمان", "exhaust"], ["عادم", "exhaust"],
  // Wheels
  ["جنوط", "wheel rim"], ["جنط", "wheel rim"], ["كفرات", "tire"], ["كفر", "tire"], ["اطار", "tire"],
  ["صواميل", "wheel nut"],
  // Interior
  ["حزام امان", "seat belt"], ["ايرباق", "airbag"], ["وساده هوائيه", "airbag"], ["طبلون", "dashboard"],
  ["عداد", "instrument cluster"], ["مرتبه", "seat"], ["كرسي", "seat"],
  // Position and condition
  ["امامي", "front"], ["اماميه", "front"], ["قدام", "front"], ["خلفي", "rear"], ["خلفيه", "rear"], ["ورا", "rear"],
  ["يمين", "right"], ["يسار", "left"], ["علوي", "upper"], ["سفلي", "lower"], ["اصلي", "genuine"],
  ["اصليه", "genuine"], ["وكاله", "genuine"], ["تجاري", "aftermarket"],
  // Makes
  ["تويوتا", "Toyota"], ["لكزس", "Lexus"], ["لكسس", "Lexus"], ["نيسان", "Nissan"], ["انفنتي", "Infiniti"],
  ["انفينيتي", "Infiniti"], ["هوندا", "Honda"], ["ميتسوبيشي", "Mitsubishi"], ["متسوبيشي", "Mitsubishi"],
  ["مازدا", "Mazda"], ["سوبارو", "Subaru"], ["سوزوكي", "Suzuki"], ["ايسوزو", "Isuzu"], ["هيونداي", "Hyundai"],
  ["هونداي", "Hyundai"], ["كيا", "KIA"], ["جنسس", "Genesis"], ["جينيسيس", "Genesis"], ["شفروليه", "Chevrolet"],
  ["شيفروليه", "Chevrolet"], ["شفر", "Chevrolet"], ["جمس", "GMC"], ["جي ام سي", "GMC"], ["كاديلاك", "Cadillac"],
  ["فورد", "Ford"], ["لنكولن", "Lincoln"], ["دودج", "Dodge"], ["جيب", "Jeep"], ["كرايسلر", "Chrysler"],
  ["مرسيدس بنز", "Mercedes-Benz"], ["مرسيدس", "Mercedes-Benz"], ["بي ام دبليو", "BMW"], ["بي ام", "BMW"],
  ["اودي", "Audi"], ["فولكس واجن", "Volkswagen"], ["فولكس", "Volkswagen"], ["بورش", "Porsche"],
  ["لاند روفر", "Land Rover"], ["رنج روفر", "Range Rover"], ["رنج", "Range Rover"], ["جاكوار", "Jaguar"],
  ["بنتلي", "Bentley"], ["رولز رويس", "Rolls-Royce"], ["ميني", "Mini"], ["فولفو", "Volvo"], ["بيجو", "Peugeot"],
  ["رينو", "Renault"], ["فيات", "Fiat"], ["مازيراتي", "Maserati"], ["فيراري", "Ferrari"],
  ["لامبورجيني", "Lamborghini"], ["تسلا", "Tesla"], ["ام جي", "MG"], ["جيلي", "Geely"], ["شانجان", "Changan"],
  ["هافال", "Haval"], ["شيري", "Chery"], ["جيتور", "Jetour"], ["بي واي دي", "BYD"],
  // Models seen most in the Gulf
  ["لاند كروزر", "Land Cruiser"], ["لاندكروزر", "Land Cruiser"], ["كامري", "Camry"], ["كورولا", "Corolla"],
  ["برادو", "Prado"], ["هايلكس", "Hilux"], ["يارس", "Yaris"], ["راف فور", "RAV4"], ["فورتشنر", "Fortuner"],
  ["باترول", "Patrol"], ["التيما", "Altima"], ["صني", "Sunny"], ["مكسيما", "Maxima"], ["اكورد", "Accord"],
  ["سيفيك", "Civic"], ["باجيرو", "Pajero"], ["لانسر", "Lancer"], ["سوناتا", "Sonata"], ["النترا", "Elantra"],
  ["توسان", "Tucson"], ["سنتافي", "Santa Fe"], ["اكسنت", "Accent"], ["تاهو", "Tahoe"], ["سوبربان", "Suburban"],
  ["سييرا", "Sierra"], ["يوكن", "Yukon"], ["سلفرادو", "Silverado"], ["اكسبلورر", "Explorer"],
  ["موستنج", "Mustang"], ["تشارجر", "Charger"], ["رانجلر", "Wrangler"], ["شيروكي", "Cherokee"],
];

/** Small words that carry no search meaning. */
const FILLER = new Set(["من", "في", "على", "الى", "مع", "حق", "مال", "لسياره", "سياره", "قطعه", "قطع", "غيار", "ابي", "ابغى", "اريد", "بدي", "و"]);

const ARABIC = /[\u0600-\u06FF]/;

/** Letters that are written several ways are brought to one, and marks are dropped. */
export function plainArabic(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[،؛؟.,!?()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LOOKUP: Map<string, string> = new Map(TERMS.map(([arabic, english]) => [plainArabic(arabic), english]));
const LONGEST = Math.max(...[...LOOKUP.keys()].map((term) => term.split(" ").length));

function lookup(words: string[]): string | undefined {
  const phrase = words.join(" ");
  // "الرديتر" is "رديتر" with the article.
  return LOOKUP.get(phrase) ?? (phrase.startsWith("ال") && phrase.length > 4 ? LOOKUP.get(phrase.slice(2)) : undefined);
}

export interface ArabicQuery {
  /** The search to run. The same text when nothing was Arabic. */
  query: string;
  /** True when Arabic words were read into English. */
  changed: boolean;
  /** Arabic words the list does not know, left out of the search. */
  unread: string[];
}

export function readArabicQuery(input: string): ArabicQuery {
  if (!ARABIC.test(input)) return { query: input, changed: false, unread: [] };
  const words = plainArabic(input).split(" ").filter(Boolean);
  const out: string[] = [];
  const unread: string[] = [];
  for (let i = 0; i < words.length; ) {
    let matched = false;
    for (let size = Math.min(LONGEST, words.length - i); size >= 1; size--) {
      const english = lookup(words.slice(i, i + size));
      if (english) {
        out.push(english);
        i += size;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const word = words[i] ?? "";
    // Part numbers, years and Latin words pass through as typed.
    if (!ARABIC.test(word)) out.push(word);
    else if (!FILLER.has(word) && !FILLER.has(word.replace(/^ال/, ""))) unread.push(word);
    i += 1;
  }
  const query = out.join(" ").replace(/\s+/g, " ").trim();
  // Nothing readable: search what was typed, so the buyer gets the usual "no match" help.
  return query ? { query, changed: true, unread } : { query: input, changed: false, unread };
}
