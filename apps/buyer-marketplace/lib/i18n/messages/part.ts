/** Messages for the part pages. English is the source; Arabic must have the same keys. */
export const partEn = {
  // app/parts/[slug]/page.tsx
  "part.detailsHeading": "Part details",
  "part.otherNumbersHeading": "Other numbers for this part",
  "part.otherNumbersNote": "If one of these is on your old part, this may replace it.",
  "part.fromSellerHeading": "From the seller",
  "part.somethingWrong": "Something wrong on this page?",
  "part.tellUs": "Tell us",
  "part.browseMore": "Browse more",

  // PartDetailLive
  "part.photosMayShowVehicle": "Some photos may show the vehicle the part came from.",
  "part.priceAndDelivery": "Price and delivery",

  // BuyBox: what the part is
  "part.vehicleMaker": "Vehicle maker",
  "part.brand": "Brand",
  "part.alsoListedAs": "Also listed as",
  "part.andMore": "and {count} more",

  // BuyBox: the fit
  "part.matchNumberOnPart": "Match the number on your part",
  "part.checkItFits": "Check it fits your vehicle",
  "part.chooseVehicleToCheck": "Choose your vehicle to check the fit",
  "part.checkingFitFor": "Checking the fit for your {vehicle}…",
  "part.askUsToCheck": "Ask us to check",
  "part.changeVehicle": "Change vehicle",

  // BuyBox: the offers
  "part.offersForPart": "{count} offers for this part",
  "part.soldBy": "Sold by {seller}",
  "part.shipsInOne": "Ships in {count} day",
  "part.shipsInMany": "Ships in {count} days",
  "part.minimum": "Minimum {count}",
  "part.soldOut": "Sold out",
  "part.conditionNotStated": "Condition not stated",

  // BuyBox: delivery
  "part.deliveryByQuoteStrong": "Delivery by quote.",
  "part.deliveryByQuoteBody": "This part is too large or heavy for a normal courier. Ask for the price before you order.",
  "part.freeDelivery": "Free delivery",
  "part.deliveryPriceBefore": "Delivery ",
  "part.deliveryPriceAboutBefore": "Delivery about ",
  "part.deliveryLeadTime": ", {leadTime}",
  "part.deliveredTotal": "Delivered total",
  "part.noDeliveryTo": "We don't deliver this part to {destination}.",
  "part.deliveryPriceNotLoading": "The delivery price isn't loading. Checkout shows it before you pay.",
  "part.chooseCountryForPrice": "Choose a country to see the delivery price.",
  "part.gettingDeliveryPrice": "Getting the delivery price…",

  // BuyBox: price and action
  "part.noUnitToSell": "We have no unit of this part to sell right now.",
  "part.inStock": "In stock",
  "part.soldAtATime": "Sold {count} at a time:",
  "part.weCheckBeforeSell": "We check it before we sell it.",
  "part.buyNow": "Buy now",
  "part.askAboutPart": "Ask about this part",
  "part.buyThisPart": "Buy this part",
  "part.askOnWhatsApp": "Ask about this part on WhatsApp",
  "part.whatsappQuestion": "Hello, I have a question about this part: {part}",

  // PdpPurchaseContext
  "part.addedToCart": "Added to cart",
  "part.viewCart": "View cart",
  "part.notAdded": "This part wasn't added",
  "part.tryAgainInMoment": "Try again in a moment.",

  // lib/format.ts: delivery time
  "part.leadTimeRange": "{from} to {to} business days",
  "part.leadTimeDays": "{count} business days",

  // lib/part-view.ts: condition
  "part.conditionNewOpened": "New, opened",
  "part.conditionUsedGood": "Used, good",
  "part.conditionUsedExcellent": "Used, excellent",
  "part.conditionUsedLikeNew": "Used, like new",
  "part.conditionUsedAcceptable": "Used, acceptable",
  "part.conditionUsedFair": "Used, fair",
  "part.conditionRemanufactured": "Remanufactured",
  "part.conditionRefurbished": "Refurbished",
  "part.conditionForParts": "For parts, not working",
  "part.conditionBeingChecked": "Condition being checked",
  "part.conflictNewUsed": "This listing says both new and used.",
  "part.conflictUsedNew": "This listing says both used and new.",

  // lib/part-view.ts: who made it
  "part.originOffVehicle": "Genuine, off a vehicle",
  "part.meaningGenuine": "Sold under the vehicle maker's own brand.",
  "part.meaningOriginal": "Made for the vehicle maker and taken off a vehicle.",
  "part.meaningAftermarketBrand": "Made by {maker}, not by the vehicle maker.",
  "part.meaningAftermarketNoBrand": "Made by a parts brand, not by the vehicle maker.",

  // lib/part-view.ts: number, name and position
  "part.oeNumber": "OE number",
  "part.manufacturerPartNumber": "Manufacturer part number",
  "part.carPart": "Car part",
  "part.positionFront": "front",
  "part.positionRear": "rear",
  "part.positionUpper": "upper",
  "part.positionLower": "lower",
  "part.positionInner": "inner",
  "part.positionOuter": "outer",
  "part.positionLeft": "left",
  "part.positionRight": "right",

  // lib/fitment.ts
  "part.fitConfirmed": "Fit confirmed",
  "part.fitsYour": "Fits your {vehicle}",
  "part.fitConfirmedExplainer": "Confirmed for this exact vehicle.",
  "part.fitCheckEngineTrim": "Check engine and trim",
  "part.fitListedFor": "Listed for your {vehicle}",
  "part.fitLikelyExplainer": "This part is listed for your vehicle, but the exact version is not confirmed. Check the engine and trim, or match the number on your part.",
  "part.fitNotConfirmedFor": "Not confirmed for your {vehicle}",
  "part.fitCheckExplainer": "We can't confirm this part for your vehicle. Match the number on your part, or ask us to check.",
  "part.fitDoesntFit": "Doesn't fit",
  "part.fitDoesntFitYour": "Doesn't fit your {vehicle}",
  "part.fitIncompatibleExplainer": "This part is not made for the vehicle you chose.",
  "part.fitUniversal": "Universal part",
  "part.fitUniversalExplainer": "Made for many vehicles. Check the size and connector before you order.",
  "part.fitUnknownExplainer": "This listing has no vehicle information. Match the number on your part, or ask us to check.",

  // lib/protection.ts
  "part.fitCheckMessage": "Hello, please check that this part fits my car before I order: {part}. My chassis number (VIN) is: ",

  // lib/purchase-action-policy.ts
  "part.findAnother": "Find another one",
  "part.askCheckListing": "Ask us to check this listing",
  "part.noDeliveryToCountry": "No delivery to this country",
  "part.getDeliveryQuote": "Get a delivery quote",
  "part.findOneThatFits": "Find one that fits",
  "part.noNumberNote": "This listing has no part number. Ask us to check it before you order.",

  // lib/product-specs.ts
  "part.specManufacturer": "Manufacturer",
  "part.specCategory": "Category",
  "part.specPosition": "Position on vehicle",
  "part.specMaterial": "Material",
  "part.specColour": "Colour",
  "part.specFinish": "Finish",
  "part.specFeatures": "Features",
  "part.specMadeIn": "Made in",
  "part.warranty": "Warranty",

  // BuyerProtection
  "part.beforeYouBuy": "Before you buy",
  "part.weCheckFit": "We check the fit for you.",
  "part.sendChassisWhatsApp": "Send your chassis number on WhatsApp",
  "part.beforeYouOrder": "before you order.",
  "part.returnsStrong": "Returns.",
  "part.returnsSentence": "Eligible parts can be returned within 14 days of delivery.",
  "part.returnsPolicy": "Returns policy",
  "part.warrantyStrong": "Warranty.",
  "part.payBy": "Pay by",
  "part.payCard": "card",
  "part.payTamara": "Tamara instalments",
  "part.payCod": "cash on delivery",
  "part.joinComma": ", ",
  "part.joinOr": " or ",

  // CompatibilitySection
  "part.vehiclesHeading": "Vehicles",
  "part.confirmedToFit": "Confirmed to fit",
  "part.listingNamesVehicles": "The listing names these vehicles. Engine and trim can still differ, so match the number on your part.",
  "part.findYourVehicle": "Find your vehicle",
  "part.findYourVehicleInList": "Find your vehicle in this list",
  "part.vehiclesNamedInListing": "Vehicles named in the listing",
  "part.colYear": "Year",
  "part.colMake": "Make",
  "part.colModel": "Model",
  "part.colTrim": "Trim",
  "part.colEngine": "Engine",
  "part.noVehicleMatches": "No vehicle here matches “{query}”.",
  "part.showFewer": "Show fewer",
  "part.showAllVehicles": "Show all {count} vehicles",
  "part.noVehiclesNamedBefore": "This listing doesn't name any vehicles. Match the number on your part, or ",
  "part.noVehiclesNamedLink": "ask us to check",

  // ProductCard
  "part.crossReferenceFor": "Cross-reference for",
  "part.yourNumber": "your number",
  "part.deliveryByQuote": "Delivery by quote",
  "part.offersPlusDelivery": "{count} offers, plus delivery",
  "part.plusDeliveryShort": "+ delivery",
  "part.plusDelivery": "Plus delivery",
  "part.viewPart": "View part",

  // Price
  "part.priceFrom": "From",

  // QuantityStepper
  "part.decreaseQuantity": "Decrease quantity",
  "part.increaseQuantity": "Increase quantity",

  // WatchlistButton
  "part.removeFromSaved": "Remove from saved parts",
  "part.saveThisPart": "Save this part",
  "part.partSaved": "Part saved",
  "part.removedFromSaved": "Removed from saved parts",
  "part.savedAnyDevice": "Find it under Saved, on any device you sign in on.",
  "part.savedThisDevice": "Find it under Saved on this device.",
  "part.savedState": "Saved",

  // AlertButton
  "part.signInToBeTold": "Sign in to be told when one arrives",
  "part.alertSaved": "We'll write to you when “{query}” is listed.",
  "part.yourAlerts": "Your alerts",
  "part.alertSaveFailed": "We couldn't save the alert. Try again.",
  "part.tellMeWhenArrives": "Tell me when one arrives",

  // ImageGallery, PartImage
  "part.enlargePhoto": "Enlarge photo",
  "part.previousPhoto": "Previous photo",
  "part.nextPhoto": "Next photo",
  "part.photos": "Photos",
  "part.photoOf": "Photo {index} of {count}",
  "part.photoNumber": "Photo {index}",
  "part.enlargedPhoto": "{title} — enlarged photo",
  "part.closeZoom": "Close zoom",
  "part.noPhotoFor": "No photo available for {name}",
  "part.noPhoto": "No photo",
  "part.noPhotoYet": "No photo of this item yet",
  "part.donorCar": "The car this part came from",
  "part.askForNumber": "Ask us for the part number",
  "part.askForPhoto": "Ask for a photo",
  "part.usedNoPhotoNote": "This used part has no photo yet. You can order now, or ask for a photo first.",
  "part.matchNumberNoPhoto": "Compare this number with the one on your old part before you order.",
  "part.whatsappPhoto": "Hello, please send me a photo of this part: {part}",

  // RelatedParts, RecentlyViewed, SamePartLine
  "part.otherListingsHeading": "Other listings of this part",
  "part.otherListingsNote": "These carry the same part number. Compare the condition, photos and price.",
  "part.relatedParts": "Related parts",
  "part.recentlyViewed": "Recently viewed",
  "part.otherListingOne": "1 other listing of this part",
  "part.otherListingMany": "{count} other listings of this part",
  "part.samePartFrom": ", from ",

  // CopyNumber
  "part.numberCopied": "{value} copied",
  "part.copyNumber": "Copy number {value}",
  "part.copied": "Copied",

  // SalvagePanel
  "part.thisUsedPart": "This used part",
  "part.cameOff": "Came off",
  "part.vehicleMileage": "Vehicle mileage",
  "part.grade": "Grade",
  "part.tested": "Tested",
  "part.damage": "Damage",
  "part.missingPieces": "Missing pieces",

  // DeliveryControl, ShippingDestinationPicker, CountryOptions
  "part.deliverTo": "Deliver to",
  "part.chooseCountry": "Choose country",
  "part.deliveryAndCurrency": "Delivery and currency",
  "part.done": "Done",
  "part.showPricesIn": "Show prices in",
  "part.alsoPayInCurrency": "You also pay in this currency.",
  "part.countriesGulf": "Gulf",
  "part.countriesAll": "All countries",
  "part.countryUae": "UAE",
  "part.countrySaudiArabia": "Saudi Arabia",
  "part.countryKuwait": "Kuwait",
  "part.countryQatar": "Qatar",
  "part.countryBahrain": "Bahrain",
  "part.countryOman": "Oman",

  // ConditionControl
  "part.conditionAll": "All",
  "part.partCondition": "Part condition",
  "part.conditionNotApplied": "Every condition is listed for a part-number search. Your “{condition}” choice is not applied here.",
  "part.showingConditionOnly": "Showing {condition} parts only, as you chose…",
  "part.nothingListedAs": "Nothing here is listed as {conditions}.",
  "part.otherConditionsOne": "{count} part is listed in other conditions.",
  "part.otherConditionsMany": "{count} parts are listed in other conditions.",
  "part.showAllConditions": "Show all conditions",

  // CurrencySwitcher
  "part.changeDisplayCurrency": "Change display currency",
  "part.displayCurrency": "Display currency",
  "part.suggestedFromLocation": "Suggested from location: {country}",
  "part.currencyNote": "Browse and pay in this currency. Stripe settles to AED for PartsBazar360.",
} as const;

export const partAr: Record<keyof typeof partEn, string> = {
  // app/parts/[slug]/page.tsx
  "part.detailsHeading": "تفاصيل القطعة",
  "part.otherNumbersHeading": "أرقام أخرى لهذه القطعة",
  "part.otherNumbersNote": "إذا كان أحد هذه الأرقام مكتوبا على قطعتك القديمة، فقد تكون هذه القطعة بديلا لها.",
  "part.fromSellerHeading": "من البائع",
  "part.somethingWrong": "هل يوجد خطأ في هذه الصفحة؟",
  "part.tellUs": "أخبرنا",
  "part.browseMore": "تصفح المزيد",

  // PartDetailLive
  "part.photosMayShowVehicle": "قد تظهر في بعض الصور السيارة التي أخذت منها القطعة.",
  "part.priceAndDelivery": "السعر والتوصيل",

  // BuyBox: what the part is
  "part.vehicleMaker": "الشركة المصنعة للسيارة",
  "part.brand": "العلامة التجارية",
  "part.alsoListedAs": "مدرجة أيضا بالأرقام",
  "part.andMore": "وأرقام أخرى: {count}",

  // BuyBox: the fit
  "part.matchNumberOnPart": "طابق الرقم المكتوب على قطعتك",
  "part.checkItFits": "تحقق من أنها تناسب سيارتك",
  "part.chooseVehicleToCheck": "اختر سيارتك للتحقق من التوافق",
  "part.checkingFitFor": "جار التحقق من التوافق مع سيارتك {vehicle}…",
  "part.askUsToCheck": "اطلب منا التحقق",
  "part.changeVehicle": "تغيير السيارة",

  // BuyBox: the offers
  "part.offersForPart": "عروض هذه القطعة: {count}",
  "part.soldBy": "البائع: {seller}",
  "part.shipsInOne": "تشحن خلال يوم واحد",
  "part.shipsInMany": "أيام الشحن: {count}",
  "part.minimum": "الحد الأدنى: {count}",
  "part.soldOut": "غير متوفر",
  "part.conditionNotStated": "الحالة غير مذكورة",

  // BuyBox: delivery
  "part.deliveryByQuoteStrong": "التوصيل بعرض سعر.",
  "part.deliveryByQuoteBody": "هذه القطعة أكبر أو أثقل من أن تنقلها شركة توصيل عادية. اسأل عن السعر قبل أن تطلب.",
  "part.freeDelivery": "توصيل مجاني",
  "part.deliveryPriceBefore": "التوصيل ",
  "part.deliveryPriceAboutBefore": "التوصيل حوالي ",
  "part.deliveryLeadTime": "، {leadTime}",
  "part.deliveredTotal": "الإجمالي مع التوصيل",
  "part.noDeliveryTo": "لا نوصل هذه القطعة إلى {destination}.",
  "part.deliveryPriceNotLoading": "تعذر تحميل سعر التوصيل. يظهر لك عند إتمام الطلب قبل الدفع.",
  "part.chooseCountryForPrice": "اختر الدولة لمعرفة سعر التوصيل.",
  "part.gettingDeliveryPrice": "جار حساب سعر التوصيل…",

  // BuyBox: price and action
  "part.noUnitToSell": "لا توجد لدينا الآن أي قطعة من هذه للبيع.",
  "part.inStock": "متوفر",
  "part.soldAtATime": "تباع {count} معا بسعر:",
  "part.weCheckBeforeSell": "نتحقق منها قبل أن نبيعها.",
  "part.buyNow": "اشتر الآن",
  "part.askAboutPart": "اسأل عن هذه القطعة",
  "part.buyThisPart": "شراء هذه القطعة",
  "part.askOnWhatsApp": "اسأل عن هذه القطعة عبر واتساب",
  "part.whatsappQuestion": "مرحبا، لدي سؤال عن هذه القطعة: {part}",

  // PdpPurchaseContext
  "part.addedToCart": "أضيفت إلى السلة",
  "part.viewCart": "عرض السلة",
  "part.notAdded": "لم تضف هذه القطعة",
  "part.tryAgainInMoment": "حاول مرة أخرى بعد قليل.",

  // lib/format.ts: delivery time
  "part.leadTimeRange": "المدة بأيام العمل: من {from} إلى {to}",
  "part.leadTimeDays": "المدة بأيام العمل: {count}",

  // lib/part-view.ts: condition
  "part.conditionNewOpened": "جديد، مفتوح العبوة",
  "part.conditionUsedGood": "مستعمل، جيد",
  "part.conditionUsedExcellent": "مستعمل، ممتاز",
  "part.conditionUsedLikeNew": "مستعمل، كالجديد",
  "part.conditionUsedAcceptable": "مستعمل، مقبول",
  "part.conditionUsedFair": "مستعمل، متوسط",
  "part.conditionRemanufactured": "معاد تصنيعه",
  "part.conditionRefurbished": "مجدد",
  "part.conditionForParts": "لقطع الغيار، لا يعمل",
  "part.conditionBeingChecked": "الحالة قيد التحقق",
  "part.conflictNewUsed": "هذا الإعلان يذكر أن القطعة جديدة ومستعملة معا.",
  "part.conflictUsedNew": "هذا الإعلان يذكر أن القطعة مستعملة وجديدة معا.",

  // lib/part-view.ts: who made it
  "part.originOffVehicle": "أصلي، مأخوذ من سيارة",
  "part.meaningGenuine": "تباع تحت علامة الشركة المصنعة للسيارة نفسها.",
  "part.meaningOriginal": "مصنوعة للشركة المصنعة للسيارة ومأخوذة من سيارة.",
  "part.meaningAftermarketBrand": "من صنع {maker}، وليست من صنع الشركة المصنعة للسيارة.",
  "part.meaningAftermarketNoBrand": "من صنع علامة تجارية لقطع الغيار، وليست من صنع الشركة المصنعة للسيارة.",

  // lib/part-view.ts: number, name and position
  "part.oeNumber": "رقم OE",
  "part.manufacturerPartNumber": "رقم القطعة من المصنع",
  "part.carPart": "قطعة سيارة",
  "part.positionFront": "أمامي",
  "part.positionRear": "خلفي",
  "part.positionUpper": "علوي",
  "part.positionLower": "سفلي",
  "part.positionInner": "داخلي",
  "part.positionOuter": "خارجي",
  "part.positionLeft": "يسار",
  "part.positionRight": "يمين",

  // lib/fitment.ts
  "part.fitConfirmed": "تم تأكيد التوافق",
  "part.fitsYour": "تناسب سيارتك {vehicle}",
  "part.fitConfirmedExplainer": "مؤكدة لهذه السيارة بالتحديد.",
  "part.fitCheckEngineTrim": "تحقق من المحرك والفئة",
  "part.fitListedFor": "مدرجة لسيارتك {vehicle}",
  "part.fitLikelyExplainer": "هذه القطعة مدرجة لسيارتك، لكن النسخة بالتحديد غير مؤكدة. تحقق من المحرك والفئة، أو طابق الرقم المكتوب على قطعتك.",
  "part.fitNotConfirmedFor": "غير مؤكدة لسيارتك {vehicle}",
  "part.fitCheckExplainer": "لا يمكننا تأكيد هذه القطعة لسيارتك. طابق الرقم المكتوب على قطعتك، أو اطلب منا التحقق.",
  "part.fitDoesntFit": "لا تناسب",
  "part.fitDoesntFitYour": "لا تناسب سيارتك {vehicle}",
  "part.fitIncompatibleExplainer": "هذه القطعة ليست مصنوعة للسيارة التي اخترتها.",
  "part.fitUniversal": "قطعة عامة",
  "part.fitUniversalExplainer": "مصنوعة لسيارات كثيرة. تحقق من المقاس والموصل قبل أن تطلب.",
  "part.fitUnknownExplainer": "هذا الإعلان لا يذكر معلومات عن السيارات. طابق الرقم المكتوب على قطعتك، أو اطلب منا التحقق.",

  // lib/protection.ts
  "part.fitCheckMessage": "مرحبا، أرجو التحقق من أن هذه القطعة تناسب سيارتي قبل أن أطلب: {part}. رقم الشاصي (VIN) هو: ",

  // lib/purchase-action-policy.ts
  "part.findAnother": "ابحث عن قطعة أخرى",
  "part.askCheckListing": "اطلب منا التحقق من هذا الإعلان",
  "part.noDeliveryToCountry": "لا يوجد توصيل إلى هذه الدولة",
  "part.getDeliveryQuote": "اطلب عرض سعر للتوصيل",
  "part.findOneThatFits": "ابحث عن قطعة مناسبة",
  "part.noNumberNote": "هذا الإعلان بلا رقم قطعة. اطلب منا التحقق منه قبل أن تطلب.",

  // lib/product-specs.ts
  "part.specManufacturer": "المصنع",
  "part.specCategory": "التصنيف",
  "part.specPosition": "الموضع على السيارة",
  "part.specMaterial": "المادة",
  "part.specColour": "اللون",
  "part.specFinish": "التشطيب",
  "part.specFeatures": "المزايا",
  "part.specMadeIn": "بلد الصنع",
  "part.warranty": "الضمان",

  // BuyerProtection
  "part.beforeYouBuy": "قبل الشراء",
  "part.weCheckFit": "نتحقق لك من التوافق.",
  "part.sendChassisWhatsApp": "أرسل رقم الشاصي عبر واتساب",
  "part.beforeYouOrder": "قبل أن تطلب.",
  "part.returnsStrong": "الإرجاع.",
  "part.returnsSentence": "يمكن إرجاع القطع المؤهلة خلال 14 يوما من التسليم.",
  "part.returnsPolicy": "سياسة الإرجاع",
  "part.warrantyStrong": "الضمان.",
  "part.payBy": "ادفع عبر",
  "part.payCard": "البطاقة",
  "part.payTamara": "أقساط Tamara",
  "part.payCod": "الدفع عند الاستلام",
  "part.joinComma": "، ",
  "part.joinOr": " أو ",

  // CompatibilitySection
  "part.vehiclesHeading": "السيارات",
  "part.confirmedToFit": "توافق مؤكد",
  "part.listingNamesVehicles": "يذكر الإعلان هذه السيارات. قد يختلف المحرك والفئة، لذا طابق الرقم المكتوب على قطعتك.",
  "part.findYourVehicle": "ابحث عن سيارتك",
  "part.findYourVehicleInList": "ابحث عن سيارتك في هذه القائمة",
  "part.vehiclesNamedInListing": "السيارات المذكورة في الإعلان",
  "part.colYear": "سنة الصنع",
  "part.colMake": "الشركة المصنعة",
  "part.colModel": "الموديل",
  "part.colTrim": "الفئة",
  "part.colEngine": "المحرك",
  "part.noVehicleMatches": "لا توجد هنا سيارة تطابق «{query}».",
  "part.showFewer": "عرض أقل",
  "part.showAllVehicles": "عرض كل السيارات: {count}",
  "part.noVehiclesNamedBefore": "هذا الإعلان لا يذكر أي سيارة. طابق الرقم المكتوب على قطعتك، أو ",
  "part.noVehiclesNamedLink": "اطلب منا التحقق",

  // ProductCard
  "part.crossReferenceFor": "رقم مقابل للرقم",
  "part.yourNumber": "الذي بحثت عنه",
  "part.deliveryByQuote": "التوصيل بعرض سعر",
  "part.offersPlusDelivery": "العروض: {count}، يضاف التوصيل",
  "part.plusDeliveryShort": "+ التوصيل",
  "part.plusDelivery": "يضاف التوصيل",
  "part.viewPart": "عرض القطعة",

  // Price
  "part.priceFrom": "يبدأ من",

  // QuantityStepper
  "part.decreaseQuantity": "تقليل الكمية",
  "part.increaseQuantity": "زيادة الكمية",

  // WatchlistButton
  "part.removeFromSaved": "إزالة من القطع المحفوظة",
  "part.saveThisPart": "احفظ هذه القطعة",
  "part.partSaved": "تم حفظ القطعة",
  "part.removedFromSaved": "أزيلت من القطع المحفوظة",
  "part.savedAnyDevice": "تجدها في «المحفوظات» على أي جهاز تسجل الدخول منه.",
  "part.savedThisDevice": "تجدها في «المحفوظات» على هذا الجهاز.",
  "part.savedState": "محفوظة",

  // AlertButton
  "part.signInToBeTold": "سجل الدخول لنخبرك عند وصول واحدة",
  "part.alertSaved": "سنراسلك عندما تدرج «{query}».",
  "part.yourAlerts": "تنبيهاتك",
  "part.alertSaveFailed": "تعذر حفظ التنبيه. حاول مرة أخرى.",
  "part.tellMeWhenArrives": "أخبرني عند وصول واحدة",

  // ImageGallery, PartImage
  "part.enlargePhoto": "تكبير الصورة",
  "part.previousPhoto": "الصورة السابقة",
  "part.nextPhoto": "الصورة التالية",
  "part.photos": "الصور",
  "part.photoOf": "الصورة {index} من {count}",
  "part.photoNumber": "الصورة {index}",
  "part.enlargedPhoto": "{title} — صورة مكبرة",
  "part.closeZoom": "إغلاق التكبير",
  "part.noPhotoFor": "لا توجد صورة لـ {name}",
  "part.noPhoto": "لا توجد صورة",
  "part.noPhotoYet": "لا توجد صورة لهذه القطعة بعد",
  "part.donorCar": "السيارة التي أُخذت منها هذه القطعة",
  "part.askForNumber": "اسألنا عن رقم القطعة",
  "part.askForPhoto": "اطلب صورة",
  "part.usedNoPhotoNote": "لا توجد صورة لهذه القطعة المستعملة بعد. يمكنك الطلب الآن أو طلب صورة أولاً.",
  "part.matchNumberNoPhoto": "قارن هذا الرقم بالرقم على قطعتك القديمة قبل أن تطلب.",
  "part.whatsappPhoto": "مرحبا، أرجو إرسال صورة لهذه القطعة: {part}",

  // RelatedParts, RecentlyViewed, SamePartLine
  "part.otherListingsHeading": "إعلانات أخرى لهذه القطعة",
  "part.otherListingsNote": "تحمل رقم القطعة نفسه. قارن الحالة والصور والسعر.",
  "part.relatedParts": "قطع ذات صلة",
  "part.recentlyViewed": "شاهدتها مؤخرا",
  "part.otherListingOne": "إعلان آخر واحد لهذه القطعة",
  "part.otherListingMany": "إعلانات أخرى لهذه القطعة: {count}",
  "part.samePartFrom": "، يبدأ السعر من ",

  // CopyNumber
  "part.numberCopied": "تم نسخ {value}",
  "part.copyNumber": "انسخ الرقم {value}",
  "part.copied": "تم النسخ",

  // SalvagePanel
  "part.thisUsedPart": "هذه القطعة المستعملة",
  "part.cameOff": "مأخوذة من",
  "part.vehicleMileage": "المسافة التي قطعتها السيارة",
  "part.grade": "الدرجة",
  "part.tested": "الفحص",
  "part.damage": "الأضرار",
  "part.missingPieces": "أجزاء ناقصة",

  // DeliveryControl, ShippingDestinationPicker, CountryOptions
  "part.deliverTo": "التوصيل إلى",
  "part.chooseCountry": "اختر الدولة",
  "part.deliveryAndCurrency": "التوصيل والعملة",
  "part.done": "تم",
  "part.showPricesIn": "عرض الأسعار بعملة",
  "part.alsoPayInCurrency": "تدفع أيضا بهذه العملة.",
  "part.countriesGulf": "دول الخليج",
  "part.countriesAll": "كل الدول",
  "part.countryUae": "الإمارات",
  "part.countrySaudiArabia": "السعودية",
  "part.countryKuwait": "الكويت",
  "part.countryQatar": "قطر",
  "part.countryBahrain": "البحرين",
  "part.countryOman": "سلطنة عمان",

  // ConditionControl
  "part.conditionAll": "الكل",
  "part.partCondition": "حالة القطعة",
  "part.conditionNotApplied": "تعرض كل الحالات عند البحث برقم القطعة. اختيارك «{condition}» غير مطبق هنا.",
  "part.showingConditionOnly": "نعرض القطع بحالة «{condition}» فقط كما اخترت…",
  "part.nothingListedAs": "لا يوجد هنا ما هو مدرج بحالة {conditions}.",
  "part.otherConditionsOne": "القطع المدرجة بحالات أخرى: {count}.",
  "part.otherConditionsMany": "القطع المدرجة بحالات أخرى: {count}.",
  "part.showAllConditions": "عرض كل الحالات",

  // CurrencySwitcher
  "part.changeDisplayCurrency": "تغيير عملة العرض",
  "part.displayCurrency": "عملة العرض",
  "part.suggestedFromLocation": "مقترحة حسب الموقع: {country}",
  "part.currencyNote": "تصفح وادفع بهذه العملة. تسوي Stripe المبالغ بعملة AED لصالح PartsBazar360.",
};
