# Decision log

**Last reviewed:** 2026-12-29

## 2026-12-29 — Gulf delivery above 2 kg uses the shipping-policy prices

**Decision (owner):** parcels above 2 kg to Saudi Arabia, Kuwait, Qatar, Bahrain and Oman cost the lower of the extended EMX price and the worldwide price in the RealTrack "BLAP shipping policy N KG" policies. Up to 2 kg, the EMX sheet stands.

**Why:** the EMX sheet ends at 2 kg and was extended without limit, so an engine to Bahrain cost AED 13,671 to deliver. The policies hold prices from 1 to 70 kg. Past 70 kg the last step, USD 10 a kg, carries on.

**Known gap:** the policy price is one worldwide rate, not a Gulf road rate, so heavy parts still cost a lot to deliver. The prices are a copy in `gulf-rate-sheet.ts`; a change in RealTrack does not reach it. To Saudi Arabia, a parcel just above 2 kg costs AED 179.92, less than the EMX price of AED 205.20 at 2 kg.

**Revisit when:** a road-freight rate for the Gulf is known.

## 2026-12-29 — UAE delivery above 25 kg is AED 75 plus AED 3 per extra kg

**Decision (owner):** a UAE parcel above 25 kg costs AED 75 plus AED 3 for each started kg above 25. It used to ask the buyer to request a quote. A bumper is about AED 138, a gearbox 225, an engine 480.

**How:** the extra kg are counted on the billable weight without the 15% estimate margin. No delivery time is shown for these parcels, because none is agreed. `requiresFreightQuote` stays in the API and is always false. `SHIPPING_MAX_PARCEL_KG` is removed.

**Revisit when:** a courier's rate for heavy UAE parcels is known; AED 3 is not taken from one.

## 2026-12-29 — Delivery is charged on the shipping-policy weight as stated

**Decision (owner):** every listing should show a delivery price, taken from the weight in its RealTrack shipping policy, not ask the buyer to request a quote. A stated weight (`SELLER`, `SPREADSHEET`, `MEASURED`) with no stated box size is now charged as it is. Before, it was compared with the usual box size of its kind of part, and the larger was charged with a 15% margin. A bumper on a 10 kg policy was billed at 46 kg and asked UAE buyers to request a quote. Real box dimensions still count, and estimated weights still use the box size.

**Weights:** `apply-catalogue-fixes.cli.ts` takes `weight` lines, with undo. The weight is the upper kg limit in the policy name; the larger one when the records disagree.

**Known gap:** listings with no policy in RealTrack still use the estimate for their kind of part.

**Revisit when:** RealTrack holds a policy for every listing.

## 2026-12-29 — A photo of the donor car is kept, and labelled

**Decision (owner):** about 20,400 used listings lead with a photo of the whole car. It is a true photo, but not of the part. It stays, labelled "The car this part came from", and the part number leads. The part stays on sale, with "Ask for a photo" beside the buy buttons.

**How:** `PhotoBlock.status` can be `DONOR_CAR`. The photo is not hidden; the browse index gets `coverIsDonorCar` (also in the public field list in `buyer-visible-offers.util.ts`, or cards never see it) and the part page gets `donorCarPhotos`. The label shows on used offers only. `apply-catalogue-fixes.cli.ts` writes the labels from a photo line with `"status": "DONOR_CAR"`, and can undo them.

**Known gap:** the photos are found by an offline pass (image recognition), so new imports are not labelled until the next pass.

**Revisit when:** the yards send photos of the parts themselves.

## 2026-12-29 — A RealTrack listing keeps the condition it states

**Decision:** the RealTrack import now stores a listing's own condition. It used to store every pulled listing as used, genuine and off a vehicle, so thousands of new Febi, Stellox and Bosch parts were sold as used. A push hint wins, then the condition the listing states, then what is stored; a first listing that states nothing is still taken as a dismantled part. A new part from a parts brand is stored as aftermarket. A new part under a car maker's name is stored as unclassified, because the name alone does not prove who made it.

**Correcting what is stored:** `apply-catalogue-fixes.cli.ts` applies a reviewed file of corrections. It counts only, unless given `--apply`; it leaves out any row edited since the review; it writes one `AuditEvent` per changed row; and `--undo <run>` puts a run back, except for later edits. It also corrects the sentence "Condition: Used. Salvaged OEM part." that an earlier import wrote into the descriptions, and blocks photos that show a different part.

**Deploy order:** the worker with the new import must be live before the corrections are applied. The old import would turn them back to used.

**Revisit when:** RealTrack states a condition on every listing; most pulled ones state none today.

## 2026-12-29 — Photos must match the part's brand; no banners; text label when nothing is left

**Decision (owner):** a photo with a brand or watermark is shown only on that brand's own part. Another shop's watermark, another brand's mark, an advertising banner (our own Salvage and Blackline ones too), a logo on its own, a blank or a screenshot of a catalogue page is not shown. Two exceptions: a FEBEST watermark is fine on any listing, and a genuine used part keeps photos showing the original maker's mark (a Bosch mark on a BMW part). A listing with no photo left is shown as text, with the part number leading. It can still be bought, used or new; a used one also offers "Ask for a photo" beside the buy buttons.

**How:** `PhotoBlock` holds one row per photo, for one listing or (empty `canonicalPartId`) for all, with the reason. `PhotoBlockService` filters what the part page and the browse index serve. `imageUrls` is never changed, so a row set to `ALLOWED` or removed brings the photo back after a reindex. The nightly `grade-browse-rank` job now shows a listing with no usable photo as text when it has a brand and a number, and hides only the rest. Marks are never cropped or blurred out.

**Known gap:** marks are read by an offline pass (text recognition), not on the server, so a newly imported photo is not checked for another brand until the next pass. The cart, orders and the v3/v4 indexes still use the unfiltered list.

**Revisit when:** the server can read text in photos itself, or offers hidden on 2026-12-10 for having no photo are put back on sale. That needs its own price check first.

## 2026-12-27 — Staff can hide listings that have no usable photo

**Decision:** An admin switch (Settings, off by default, `AppSetting` `catalog.hide_unusable_photos`) hides a listing only when none of its photos shows the part: each is missing, a catalogue diagram, a drawing on a used part, or flagged by eye. Photos are never reordered: moving a later photo to the front was tried on 2026-12-27 and undone the same night, because these rules cannot tell a part from a donor car or an advert card. Shared photos (donor car, stock card) never cause hiding. The grading writes `photoUnusable` on `canonical_parts` and a `PartPhotoChoice` row; lists and facets read the first, the part page and sitemaps the second. A direct link still opens, with `noindex`. eBay, RealTrack and `/v1/search` are not filtered.

**Why:** the owner wants listings without a real part photo off the storefront, and chose unusable photos only; hiding shared photos would have removed over a third of the catalogue.

**Accepted consequence:** a new or changed listing shows until the next grading. A photo that cannot be fetched keeps its listing shown. With the switch on, a run that would newly hide over 2% of the catalogue hides none of the new ones and fails, until run with `--allow-large-hide`.

**Deploy:** apply migration `20261227100000_part_photo_choice` by hand before the API starts (`SCHEMA_MODE=skip`), run `grade-browse-rank.cli.js --site https://partsbazar360.com`, check the count in Settings, then switch on.

## 2026-12-27 — Browse leads with covers that show the part, graded from the pictures by our own rules

**Decision:** When a buyer has not chosen a sort, listings whose cover photo shows the part come first, and sources take turns. A cover is weak when it is missing, is a catalogue diagram (or any drawing on a used part), or is a picture shared by 20 or more listings. Nothing is hidden, and price and newest sorts are unchanged.

**Why:** almost every listing has a photo, so "has a photo" ranked nothing: donor cars, vehicle data sheets, diagrams and broken images led the pages. The owner asked for this without an AI model or API key.

**Accepted consequence:** the rules miss some weak covers (a donor car used on only a few listings, most line drawings on new parts, logo cards), and a new listing sorts after graded ones until the next run.

**Revisit when:** the broken private-bucket photos are served again, or the owner accepts a model reading the covers.

## 2026-12-25 — Arabic is a switch behind a flag, the chassis number is read on the device, and the app stores no prices

**Decision:** The storefront has a second language, Arabic, with a right-to-left layout. It is chosen with a switch and remembered in a cookie; there are no `/ar/` addresses. It is off unless the build sets `NEXT_PUBLIC_ARABIC=1`. Part titles, descriptions, category names, the policies and the guides stay in English, and an Arabic reader is told so. A search typed in Arabic is read into English part words before it runs. A chassis number (VIN) is read in the buyer's browser: it gives the make and, for most cars, the model year, and the buyer chooses the model. The storefront can be installed as an app; its service worker shows an "offline" page and stores nothing else.

**Why:** Gulf buyers read Arabic, but the catalogue is 106,000 English titles that nobody can translate reliably, so the interface is translated and the catalogue is not. The Arabic text was written by the assistant and has not been read by a native speaker, and it includes the checkout and the returns wording, so it must not reach buyers until someone has reviewed it: hence the flag. A cookie keeps every existing address, redirect and sitemap as it is; language in the address would have meant moving every route. A chassis number identifies a person's car, so it is never put in an address or sent to a decoding service; the maker's code and the year letter can be read with a table, and the model cannot, because every maker encodes it differently. Saying "we identified your car" from a table would be false. A stored price or "in stock" can be wrong by the time it is read, so the installed app keeps nothing that can go stale.

**Accepted consequence:** While Arabic is on, pages read the language cookie and are rendered per request instead of being cached whole (the data behind them is still cached). Search engines see only the English pages, so Arabic brings no search traffic yet. A chassis number from a European car built for a market outside North America gives no year, and a maker code that several makes share asks the buyer which one. The installed app needs a connection to show parts.

**Revisit when:** A native Arabic speaker has reviewed the wording (`npm run i18n:sheet` writes it out beside the English) and the owner switches it on. When Arabic search traffic matters (then `/ar/` addresses with `hreflang`, and Arabic titles for the main categories). When the policies are translated by someone who can stand behind the legal text. When the owner approves a chassis-number decoding service, or the PIM gains a model table by chassis prefix (then the model can be pre-selected too). When alerts should arrive as push notifications in the installed app.

## 2026-12-25 — Parts are placed in categories by their title, and browsing pages state only what stock shows

**Decision:** A part with no real category group is placed by the part its title names, using one shared table of part names (`@repo/catalog-contracts`). The import uses it for every new and re-imported listing; a backfill script uses it for the parts already live and is run only on the owner's go-ahead. Placement fills a gap and never overrules a stored group or a category staff locked. A title that names no part stays unplaced. Make and model pages open with the models, areas of the car and latest arrivals in stock. Job lists search new stock for each part of a repair for one make and model. Buying guides ship with the storefront and can be replaced from the admin console.

**Why:** 62,471 of 106,671 live parts were outside every category page, so more than half the range could be reached only by search. The plan assumed this was a mapping job from the PIM's category. It is not: the pushed listing carries that category empty for nine in ten of those parts, and the import guessed from ten words by substring. The title is the one field every listing has, and it names the part. Reading it with whole-word rules places 82% and agrees with the existing specific categories at group level 96% of the time. For the browsing pages, the catalogue holds no record of what a model needs or how it fails, and fitment rows are too wide to split a model into generations, so those pages show counts of what is in stock and nothing else. A job list is a search, so it cannot show a part that is not for sale; calling it a kit with one price would promise a selection nobody made.

**Accepted consequence:** About 11,000 live parts stay unplaced (brackets, clips, bolts, covers and titles in another language). Some placements are wrong at category level while right at group level, for example a "front windshield wiper system module" filed under Windshields. A specific category now resolves to its group's weight class, which can change the estimated weight of a part that has no stored weight.

**Revisit when:** The PIM push carries its category filled (then `categoryForImport` should prefer it through a mapping table, and the title becomes the fallback). When staff review the unplaced remainder (the script's dry run lists it). When fitment rows are narrowed to real model years (then generation pages are possible). When the owner wants curated kits with a kit price (they need a chosen part per role and a pricing rule). When a pricing assignment by category is created (it must name the stored category).

## 2026-12-25 — The trade desk lives in the storefront, keeps quotes as records, and promises no trade price or tax invoice

**Decision:** Workshops and traders use the same storefront and sign-in. A trade account holds company details that staff approve. A parts list sent while signed in is kept as a quote that shows today's prices and adds what is in stock to the cart. The order page prints as a document with the company's name and tax number. There are no trade prices, quantity breaks, credit terms or held prices, and the printed document is an order summary, not a tax invoice.

**Why:** The workshop portal is an empty page and a second sign-in would split one customer in two. A workshop's list used to become one free-text support message that could not be reopened or ordered from. Trade pricing is the owner's decision and has not been made; a quote that held a price would be a price promise. A tax invoice has legal content (the supplier's tax number, the VAT amount and whether prices include it) that the business has not supplied, so printing the words would be a false document.

**Revisit when:** The owner sets trade prices or quantity breaks (they attach to an approved `TradeAccount`). When the supplier tax number and VAT treatment are supplied (then the document can become a tax invoice, and the company details should be captured on the order at checkout, not read from the account afterwards). When staff should answer a quote inside it instead of by email.

## 2026-12-25 — Alerts are exact, few and off until switched on; orders are looked up by proving the phone

**Decision:** A buyer can ask to be told when a part they could not find is listed. Only an exact match on a listing created since then counts. One message a day per alert, three in all, then the alert ends. The job that sends them is off until `PART_ALERTS_ENABLED=true`. A guest finds past orders by signing in with the mobile number they ordered with; there is no look-up by order number.

**Why:** 92% of used parts are a single unit, so a part that is missing today is often listed later, and "tell me when one arrives" is what brings that buyer back. A loose match ("closest results") would send messages about parts the buyer did not ask for, which teaches them to ignore us. Text messages cost money and email needs a working sender, so nothing is sent until the owner turns it on. Order numbers are sequential; a look-up by number and phone can be tried at scale, while a texted code cannot.

**Revisit when:** WhatsApp messages are available (they should replace the text for accounts without an email). When alerts by vehicle and category are wanted ("any BMW E90 headlight"): the query form already covers part numbers and plain words. When price-drop and back-in-stock alerts on saved parts are built: they can use the same runner.

## 2026-12-25 — A texted code signs a buyer in, and proving a number outranks a password set without proof

**Decision:** A buyer signs in with a mobile number and a texted code, with no password. The account is the one that number's checkouts file orders under. Sign-in by code is never bypassed, opens buyer accounts only, and reveals nothing about a number before the code matches. When an account's password was set without the number being proved, the first sign-in by code retires that password. A checkout that did not match a code can no longer set a password on an existing account.

**Why:** Buying is guest-first and identity is the phone, so a password account was a second, unrelated identity: an email sign-up showed no orders at all. The checkout's code has been switched off in production (`CHECKOUT_OTP_BYPASS`), and in that state anyone can type any number and, after paying, set a password on the account for it. Once accounts also hold vehicles, saved parts and every order for a number, that is a way into someone else's account. The person who can receive a text on the number is its holder; a password typed by someone who could not is not evidence.

**Accepted consequence:** A buyer who honestly made an account while the code was off loses that password at their first sign-in by code. They are signed in at that moment and can keep signing in by code. Orders placed with a number are shown to whoever proves that number, including orders someone else placed using it; those orders already send their texts to that number.

**Revisit when:** The checkout code is switched back on (then new accounts are proved at checkout and the retirement rule stops firing). When a signed-in buyer can set or change a password from the account page. When sign-in by WhatsApp code is wanted instead of SMS.

## 2026-12-25 — An account keeps a buyer's vehicles and saved parts; the device stays the working copy

**Decision:** A signed-in buyer's garage and saved parts are stored on the account and joined with the device's lists at sign-in. Pages keep reading the device's copy. Removing something on one device removes it on the others at their next visit. A VIN stays on the device.

**Why:** An account gave a buyer one thing, order history, so there was little reason to open one: 17 buyer accounts existed and none had a saved vehicle. A buyer who saves a car and a few parts on a phone expects them on a laptop. Keeping the device as the working copy means a guest, a signed-out buyer and a buyer with no connection all see the same pages, and a failed request cannot empty a list. A VIN identifies a vehicle and its owner, and nothing server-side uses it yet.

**Revisit when:** Sign-in by mobile number is built (the account then matches the checkout identity, and guest orders appear in it). When alerts are built: they need the saved parts and vehicles on the server, which this provides. When the cart should follow the account too.

## 2026-12-25 — A Gulf device gets its country as the delivery default; no warranty is stated until one is set

**Decision:** With no saved country and no country from the network, a device set to a Gulf time zone (Dubai, Riyadh, Kuwait, Qatar, Bahrain, Muscat) is shown delivery to that country. The guess is not saved. The part page gains a "Before you buy" block: a fit check by chassis number on WhatsApp, the published returns sentence, and the payment methods for that country. It says nothing about warranty.

**Why:** The geo hint is empty in production, so every visitor was told "Choose a country to see the delivery price" on the page where they decide. A Gulf time zone names one country; most others span several, so they are not guessed. A warranty is a promise only the owner can make, and none has been agreed. The chassis number is typed by the buyer in WhatsApp and never placed in a link.

**Revisit when:** A network in front of the site reports the visitor's country (then the time zone is only a fallback). When the owner sets warranty terms per condition, dispatch times per stock source, and the rule for a part that does not fit after our check. When Tabby has a merchant account.

## 2026-12-25 — The storefront reads past known listing faults; the data is still to be corrected at the source

**Decision:** Where a stored field is plainly wrong, the storefront shows what the listing itself still says elsewhere. A number field holding a word is ignored and the number in the title is shown as "Part number". A name that lost its side and position gets them back from the position field or from the part's slug. "Related" needs a shared number, or a shared category and a shared vehicle. Category pages open on a recommended order that puts new parts first in wear and service categories.

**Why:** On 2026-12-25 the live site showed "OE number: USED" on 4,833 parts, eleven control arms with one name in a single results page, parts for a Fiat, a Nissan and a Lexus under a BMW part, and used brake pads photographed on wrecked cars at the top of Brake Pads. Correcting 6,000 number fields and the vendor titles belongs in the PIM, which is the only publishing source, and that is a data change needing the owner's go-ahead. Buyers should not see the faults in the meantime. The slug is used for the position because it was built from the vendor's own description before the titles were rewritten.

**Revisit when:** The number fields and titles are corrected in the PIM: the title and slug fallbacks then stop firing and can be removed. Also when fitment rows are cleaned: the vehicles table is only reordered, and one part can still list models from 1975 to 2026. The list of wear categories (`service-categories.ts`) is also the natural place for the per-country rule on used wear parts (Oman, Saudi Arabia), which is not built.

## 2026-12-24 — The storefront has one reading of a part, its own visual values, and a local preview

**Decision:** Every buyer page shows a part through `lib/part-view.ts`, and leaves out what is not known instead of printing a placeholder. Buying is blocked when a listing contradicts itself, is sold, cannot be delivered or does not fit the chosen vehicle; an unknown fit asks the buyer to match the number. The storefront's look lives in its own Tailwind config, not in the shared preset. A local gateway (`dev/preview-gateway.mjs`) reads the public catalogue and answers cart, checkout, SMS, payment and support itself.

**Why:** Cards, product pages and checkout each read the raw part differently, so one listing could be "Genuine" in one place and "Aftermarket" in another. The portals share the preset and must not change with the shop. There was no way to test a purchase without touching the live shop.

**Revisit when:** The API returns a normalised part, the seller's public name, sold parts, or a quote request with rows. Also when Arabic text is written, or the owner decides between the published 14-day returns and the 30 days an old cart note promised.

## 2026-12-24 — File prices use a private multiplier; a retired seller can only go off sale

**Decision:** Listing price = file price x `VENDOR_PRICE_MULTIPLIER`, applied once. It replaces the margin divisor (`PRICE_MARGIN_DIVISOR`). The multiplier has no default and is never committed. Salvage is a retired seller: nothing can be put on sale for it by push or pull, but its sold and ended listings still come off sale. A push that goes on sale must state its condition and an `active` status.

**Why:** The owner's rule is a markup on the vendor price, and a divisor gives a different number. The repository is public, so the value stays on the server. Failing without a value is safer than selling at the vendor's price. Blocking every Salvage message would have left sold parts live, because Salvage offers are still on sale until they are retired.

**Revisit when:** Vendors need different multipliers, or the last Salvage offer is retired and the remaining writers (admin edits, SalvageOS stock events, CLIs) need the same guard.

## 2026-12-22 — PIM replaces SalvageOS; orders can go to Omni Core, which ends the eBay listings (off by default)

**Decision:** Omni Core's PIM becomes the stock master and SalvageOS retires at cutover. This supersedes the 2026-12-18 entry "SalvageOS decides sellable stock; Omnicore mirrors it" from the cutover on. The existing order sender gets a target, `SALVAGEOS_ORDERS_TARGET`: `salvageos` (default, unchanged) or `omnicore`. Omni Core serves the same order API. With `omnicore`, confirmed cash-on-delivery orders are sent too, and an order with a missing address field or SKU is sent instead of being held. A cancelled card-paid order then puts all its units back here, because Omni Core does not release them.

**Why:** The owner wants each order to end the part's eBay listings through Omni Core. eBay sales already did that; orders from this shop never reached Omni Core. Holding back cash-on-delivery orders, or orders without a postal code (normal in the UAE), would leave sold parts live on eBay.

**Revisit when:** The cutover is planned. It needs a verified physical count and the owner's go-ahead. Change the target only when no SalvageOS job is waiting: jobs do not record where they were sent, so an order SalvageOS accepted would be cancelled at Omni Core, which answers 404. The `SALVAGEOS_*` names, the `SalvageOsOrderJob` table and the `/salvageos` admin page keep their names until SalvageOS is removed. Omni Core restores neither its own quantity nor the eBay listing after a cancellation.

## 2026-12-22 — The API's unit tests and build run on every pull request

**Decision:** `.github/workflows/api-tests.yml` runs on every pull request and on manual dispatch. On `ubuntu-latest` with Node 24, it installs npm 11.12.1, the version the root `devEngines` declares, then runs `npm ci` at the root, builds `@repo/catalog-contracts`, generates the Prisma client, builds the API, runs the `apps/api` jest suite, and runs the granular-category script test with `node --test`. The order matches the Dockerfile. The check reports a status and blocks a merge only once branch protection marks it as required, which is a repository setting. It runs neither `tsc`, because the branch still has two errors in spec files, nor the e2e suite, because that needs live services.

**Why:** The API's tests ran only on a developer's machine, so a pull request had no shared result to check. Node 20 passed its end of life on 2026-04-30, and the local runs use Node 24, so CI uses Node 24. npm 11 refuses `npm ci` under any version other than the one `devEngines` declares, and Node 24 bundles a newer npm, so the workflow installs the declared version first. setup-node's npm cache is off, so each run downloads its packages. With `devEngines` naming npm, setup-node would otherwise run `npm config get cache` in the repo, and the bundled npm refuses the pin there; that is why the first run on GitHub failed. A clean-clone run of the same steps, in a Node 24 Linux container from the committed branch, passed: 119 suites and 1,359 tests in jest, and 6 of 6 in the granular-script test. `prisma generate` runs without `DATABASE_URL`, so the workflow sets none.

**Revisit when:** The two spec-file `tsc` errors are fixed, which makes a type-check step possible; until then jest runs transpile-only, so a type error in a spec passes this job. The granular-category CLI gets a test of its own, since the step covers only its helper library. The production image moves off Node 20, which is also past its end of life, and the workflow's Node major moves with it. Add the e2e suite once CI can start the services it needs. Mark the check as required once the team wants it to gate merges. The actions use the floating `v7` major tags; pin them to commit SHAs if the supply-chain policy asks for it. The workflow's npm version must follow any change to the `devEngines` pin.

## 2026-12-21 — Title-parsed parts are shown in browse, with no fitment rows

**Decision:** A part whose compatibility is a title-parsed vehicle (stored as an object, not as fitment rows) is indexed in the legacy browse document when it has a buyer-visible offer. Its document carries no compatibility (`null`) and no fitments: the title-parsed fitment is D level and not buyer-verified, so the buyer-verified filter already keeps it out of `fitments`. Its make still feeds the make facet, as `processRow` intends. The title-parsed vehicle stays unverified fitment, and its review task is unchanged.

**Why:** `indexPart` read `compatibility` as an array, so these parts threw in their legacy write. They were logged, but never reached browse, while their offers were live. The part is sellable. The vehicle is a parse of the title, not a verified fit, so it must not show as fitment.

**Revisit when:** A verified fitment source exists for these parts, so their fitment rows can follow evidence, or the make facet should stop using unverified makes. The fitment status stored for them (`AUTO_MATCHED` or `NEEDS_REVIEW`) is passed through unchanged; revisit if a client treats `AUTO_MATCHED` as a fit.

## 2026-12-21 — An import's legacy index writes are bounded, and a run stops writing while the index is down

**Decision:** Each import row's write to the legacy browse document (`writeLegacyIndex` in `merchant/uploads.service.ts`) has a 10 s deadline on the whole call and a 10 s request timeout, with no retries. A breaker belongs to one import run (`search/import-index-breaker.ts`). Five index outages in a row (a timeout, a lost connection, a 408, a 429 or a 5xx) open it: the rest of the run skips the legacy writes, except one probe a minute, which closes it on success. A failed or skipped write never fails the row. The job's `report.indexWrites` counts written, failed and skipped writes, and the run logs a warning. A document the index rejects, or a bug while building one, is logged per part; it never opens the breaker or delays a probe. Freshness trade-off: a part whose write was skipped or timed out keeps its previous legacy document until `reindex-legacy` runs with `REASON=SELLER_UPLOAD`.

**Why:** The seed waited for each row's index call, and the client kept its 30 s timeout and three retries. One hung call could hold an import for about two minutes per row, and nothing bounded the run. The legacy write is best-effort, so the import does not need to wait for it.

**Revisit when:** The legacy index is retired, which needs `canonical_parts_v4` to be the browse read path. Also revisit the 10 s timeout if `OPENSEARCH_REFRESH_ON_INDEX` is turned on: each write then waits for a refresh, and a slow but healthy index could trip the breaker. Revisit the 5-failure threshold and the 60 s probe if runs show the breaker opening on a healthy index.

## 2026-12-21 — A cancelled card-paid order puts its units back, except units SalvageOS has accepted

**Decision:** When an admin cancels an order whose card payment settled, the cancellation puts back the units of every item, except the items of a seller order that SalvageOS accepted (its job is SENT). SalvageOS holds those units and releases them when it is sent the cancellation. A cancel is refused once any seller order has shipped, and the restock never returns the items of a shipped or delivered seller order. Only the transaction that moves the order to CANCELLED restocks it, so a second cancel that runs at the same time restocks nothing. A payment that an earlier attempt already refunded still counts as settled, so a retry after a failed transaction restocks without refunding again. The browse rebuild for the restocked parts is queued after the commit, the same way the cash-on-delivery restock queues it. An order created before 2026-08-07 13:47:44 +05:00 is not restocked, because card payments took no stock before commit f26ff8b (deploy guest-first verified checkout). The cutover is in `card-stock-cutover.util.ts`.

**Why:** A settled card payment takes its stock, but the cancel returned only cash-on-delivery stock, so a cancelled paid order stayed out of stock. The seller orders cannot show whether stock was taken, because a seller order can move from processing to cancelled on its own without restocking; the payment's status can. SalvageOS takes the stock for an order it accepts (its job is SENT, 2026-12-19), so restocking those units here would count them twice. An order SalvageOS never accepted holds no stock there, so its units come back here. Cash-on-delivery orders never reach SalvageOS, so their restock needs no such rule.

**Revisit when:** The cutover is the commit time, the earliest the code could have run. The production deploy came later, so an order created between the commit and that deploy is still restocked wrongly; set the cutover to the deploy time once it is known. Units of an accepted order are left to SalvageOS: if it sends no stock event after the cancellation it releases, the local count stays low until its next event for that SKU. Two cash-on-delivery changes came with this. The browse rebuild is queued after commit, and the refusal restock now leaves out items of shipped or delivered seller orders, which the restock before this change did not. The cash-on-delivery gate is still count-based: the restock runs only when the cancel moves a processing seller order, so an order whose seller orders were all cancelled first gets no restock. A seller order cancelled on its own returns no stock until the whole order is cancelled. The refund runs before the cancellation transaction, so a failed transaction leaves a refunded order that is still open until a retry, which restocks without refunding again. Also open, all from before this change: settlement does not check the order status, so a card payment that succeeds after its order was cancelled while pending can still take stock; two cancels that overlap can both call the provider refund before the transaction decides which one restocks; and the admin refund route sets REFUNDED without restocking.

## 2026-12-21 — Out of stock means out of browse: stock is part of the legacy browse rule

**Decision:** An offer whose stock rows sum to zero is left out of the legacy browse document. That is the same total the cart checks before it takes an order. `indexPart` refuses an offer that was loaded without its stock rows, rather than guessing whether it is in stock. Every stock write queues a rebuild of its part once its transaction has committed: SalvageOS `inventory.updated` events, checkout commits, cash-on-delivery confirmations, cash-on-delivery refusals and cancellations (restock), card-paid cancellations (restock, see the entry above), and pulled or pushed listings that are no longer importable, whose existing offer's stock is set to zero. The bulk rebuild (`scripts/reindex-active-from-db.mjs`) applies the same rule.

**Why:** The browse document carried no stock, and nothing rebuilt it when stock changed. A sold-out offer stayed in browse. The cart refuses such an offer, so a buyer could see an item that cannot be bought.

**Revisit when:** `canonical_parts_v4` becomes the browse read path, or the v3 index gets the same rule. The read path still cannot see stock, so the write path must keep the document current. Decide whether a failed queue after a checkout commit needs a retry path, rather than the log line it leaves now. Under `SKIP_OS_INDEX_ON_INGEST=1`, which the worker sets, a pulled listing that is no longer importable queues no rebuild. Only the bulk pass that the sync-all-us and sync-marketplace-realtrack jobs end with rebuilds it (PB-SRCH-02 in the audit).

## 2026-12-20 — The legacy browse document is rebuilt from Postgres, so ended and suspended offers leave browse

**Decision:** Every change that can hide or show an offer rebuilds the part's legacy browse document (`canonical_parts`) from its database state, through `LegacyBrowseRefreshService`. The document is built from all of the part's offers. Only offers that are ACTIVE and sold by an ACTIVE seller stay in it, and a part with no such offer loses its document. A push end and a seller's suspension or reactivation are queued as jobs on the `ingestion` queue and retried on failure. A merchant review rebuilds inline. The ingestion and merchant-upload writers no longer write a single offer. The four operator scripts that write the legacy index (`reindex-legacy`, `reconcile-active-listings`, `reconcile-realtrack-reports`, `cleanup-ebay-feed`) rebuild the same way, one part at a time, and report the parts that failed; their database changes are unchanged.

**Why:** The legacy writer used whatever offers its caller passed. Those callers passed one offer with no status, so a pushed or uploaded offer replaced the whole document and hid the other sellers' offers. Nothing rebuilt the document when an offer ended or a seller was suspended, so those offers stayed in browse.

**Revisit when:** `canonical_parts_v4` becomes the browse read path. Until then, browse reads the legacy index, and the outbox writes only v3. The read-time visibility checks still see no status, because the stored offers carry none. Pulled listings skip the per-listing write while `SKIP_OS_INDEX_ON_INGEST=1`. The merchant inventory edit, reprice-from-file and the operator's seller-wide reprice queue a rebuild for the parts whose price they change. A price pulled from eBay waits for the bulk rebuild that follows each sync-all-us run.

## 2026-12-20 — PartsBazar360 refuses pushed listings it cannot count, classify or publish

**Decision:** A RealTrack push is refused, not published with a guessed value. The receiver refuses a push with no whole-number `quantityAvailable` (zero or more) or with a currency other than USD. OmniCore refuses a listing with no condition, a condition the mapper cannot classify, or a status other than published, sold, delisted or archived; this side does not check those again. A push whose stock count the worker cannot read is recorded as `skipped_unknown_stock` and never imported. Every push that is not imported takes the offer it created off sale (status `INACTIVE`). The quantity-1 default is gone for pushes. Two defaults remain on this side: a push with no quality hint is stored as USED, and a listing status this side does not recognise is treated as active.

**Why:** Each old default could make a unit that nobody counted or classified purchasable. The PIM-only replacement spec requires that missing, zero, negative or stale stock never produce a purchasable unit, and that an unknown condition is never defaulted to used. Withdrawing a live offer on refusal reuses the photo rule that already existed.

**Revisit when:** The PIM publication contract replaces listing-record pushes. Before this ships, a dry run over live RealTrack listings must count how many offers would be withdrawn, because any listing without a count or a recognised condition goes off sale. Still open on this side: the USED default means the spec's rule that an unknown condition is never defaulted to used is not met yet, and a status this side does not recognise is still treated as active. `DELISTED` is now in this side's inactive-status list, so a push that carries that literal status comes off sale instead of being imported. No route into this side carries that status: a push sends a delisted listing as `ended`, and the end call has no status field (checked 2026-12-21), so this entry only guards against another sender. The Decision above relies on OmniCore refusing other statuses. In the RealTrack repo that refusal is in the uncommitted working tree, and its committed HEAD sends `active` for every status except sold, delisted and archived, so draft and ready listings would be pushed as active. Confirm which build production runs.

## 2026-12-19 — SalvageOS order sender: seller SKU, paid orders only, no backfill

**Decision:** The order sender treats `SellerOffer.sellerSku` as the SalvageOS SKU. It sends only paid seller orders of the sellers listed in `SALVAGEOS_SELLER_IDS`, created at or after `SALVAGEOS_ORDERS_SINCE`. Cash on delivery orders are not sent. An order with a missing field, such as a postal code, is held as an exception instead of being sent with made-up data.

**Why:** SalvageOS's spec needs a SKU on every line, a payment time and a postal code. There is no confirmed SKU mapping yet, and `sellerSku` is the only SKU we hold per offer. A start time stops the sender from pushing every historical order the first time it is switched on.

**Revisit when:** SalvageOS confirms its SKU format, whether it wants COD orders, and whether `postalCode` can be optional for GCC addresses.

## 2026-12-19 — SalvageOS spec confirms reserve-at-payment and all-or-nothing orders

**Decision:** SalvageOS reserves stock when it accepts a paid order (`POST /partsbazar/orders`). If any line cannot be filled, it refuses the whole order with 422 and reserves nothing. PartsBazar360 sends orders to SalvageOS and receives status and inventory changes by webhook. The event names and signature rules are SalvageOS's, as set out in [[SALVAGEOS_FULFILMENT_DESIGN]].

**Why:** SalvageOS's API spec was received on 2026-12-19 and is the other side of the contract. It answers two open questions in the design: when stock is reserved, and whether partial orders are allowed.

**Revisit when:** SalvageOS confirms the order granularity, multi-warehouse and multi-parcel handling, and negative-stock events.

## 2026-12-18 — SalvageOS decides sellable stock; Omnicore mirrors it

**Decision:** SalvageOS is the authority for sellable counts. Its counts gate checkout and paid orders, and it wins any mismatch with Omnicore. Omnicore receives SalvageOS counts as a mirror for eBay listings. Payment success creates an outbox job that submits the SellerOrder to SalvageOS automatically, with the SellerOrder ID as the idempotency key. Bin and shelf locations stay internal.

**Why:** SalvageOS holds the warehouse and bin detail for the physical units. Two systems holding counts need one rule for conflicts, and the warehouse system is the one that can prove what is on the shelf.

**Revisit when:** SalvageOS's API has been checked against the contracts in [[SALVAGEOS_FULFILMENT_DESIGN]], or when the reserve-at-checkout versus reserve-at-payment question is decided.

## 2026-12-12 — The storefront gets a rebuilt index beside the live one; what its fields mean

**Context.** The storefront's index (`canonical_parts`) is written four ways, so a part's
document depends on which writer touched it last. A read-only check of the production database
(B0, 2026-12-12) found that no fitment row comes from an approved exact-fit source, that there
are no superseded-number rows and no universal flags, and that RealTrack's staff search uses
`/v1/search` and `canonical_parts_v3`.

**Decision.**

- Build `canonical_parts_v4` beside the live indexes, from one builder and one loader. Every
  field the route reads keeps its name, type and analyser, so old and new can be compared with
  the same compiled query before anything is switched. New fields are additions nothing reads
  yet.
- `fitments` keeps meaning "listed for this configuration": a fitment row at level A or B with
  confidence 0.8 or more, from any source. Narrowing it to approved sources would empty the
  vehicle filter. `fitmentsConfirmed` (approved sources) is mapped and empty; `fitmentsListed`
  marks rows from a catalogue or a compatibility list. Fit labels are still decided per part by
  the API from approved sources only. Nothing about fitment is inferred by the builder.
- Seller SKUs are not indexed as searchable numbers. The live index does carry them in
  `normalizedPartNumbers` for parts with a seller-SKU row; that is an expected difference.
- No field for superseded numbers or universal fitment: there is no data, and neither is to be
  derived from titles.
- The rebuild job writes to `canonical_parts_v4` only, never moves an alias, never deletes an
  index, and reads PostgreSQL through a read-only session.
- While v4 is being checked it is kept current by a shadow write from the search outbox
  (`STOREFRONT_INDEX_SHADOW_WRITE=1`). A failed shadow write never fails the outbox row; the
  catch-up pass closes gaps.
- `/v1/search`, the keyed RealTrack route and `canonical_parts_v3` stay as they are.

**Why not the alternatives.** Moving the storefront to the staff route would mean rebuilding
eleven slices of behaviour there. Reusing the staff index's builder would change the analyser
under every query the storefront runs, which is exactly what a comparison cannot then separate
from real differences.

**Status.** Code only. Creating the index, running the job and switching the storefront each
need the owner's approval.

## 2026-12-12 — A product brand typed into a search becomes a scope, from a reviewed list

**Context:** a brand word was one more word that had to appear in the listing title. "lemfoerder"
found 4 of the 1,426 Lemförder parts (the catalogue writes "LEMFORDER"), "bosh wiper" found
nothing, "brake pads by brembo" found 8 of 238, and "genuine bosch alternator" found 1 of 23.

**Decision:** after the vehicle is read, `readBrandQuery` (`search/query/brand-reading.util.ts`)
looks for a product brand in what is left and the rest is searched inside that brand
(`search/reading-browse.util.ts`). The response carries `brandReading`; the storefront shows a
removable brand chip, a note and an "as typed" link.

- **The list is reviewed, not taken from the data** (`search/query/product-brands.ts`, 90
  brands). On 2026-12-12 the brand field held 426 values for visible parts: vehicle makes,
  placeholders ("UNBRANDED", "DOES NOT APPLY"), part names ("ENGINE", "FLOOR"), whole titles and
  several spellings of one brand; 25,229 visible parts have no brand. Reading that field as the
  list would have turned "engine mount" into a brand search.
- **Left out on purpose:** vehicle makes (they are the vehicle); Continental (also a Bentley and
  Lincoln model, in 675 titles); Schnieder, Topdrive and Maxpart (the listings under them name
  other makers in their titles, so they look like a supplier's label); short values that could
  not be confirmed. Typing one of these still searches it as words.
- **Scope means the brand field or the title names the brand.** A used original part made by
  Bosch is listed under the car's make and says Bosch only in its title. "febi bilstein" is
  Febi: a Bilstein search excludes it (36 to 12 shock absorbers, all Bilstein).
- **Spellings are listed, not guessed.** "lemfoerder", "lemförder" and "lemforder" are one
  brand because the list says so. A misspelling not on the list goes to the ordinary spelling
  help, which states what it changed.
- **Two brands are alternatives** ("bosch brembo brake pads"), matching the filter rule: OR
  within a facet.
- **Nothing under the brand is said, not papered over.** The page offers the part under any
  brand and, with a vehicle, each other thing that can be given up, with counts that equal what
  each search returns. Another brand's parts are not shown in their place. Before this,
  "dorman brake pads" showed 1,858 other brake pads under a notice.
- **Not read** when a Brand filter is already chosen, when the buyer asked for exact words, or
  when the search has a part number in it.
- **Counts that fall are deliberate.** "bosch front brake pads set" goes from 393 to 3: the old
  number was any three of the five words, mostly other brands.

**Not done:** the brand chip does not tick the Brand filter in the sidebar; typos of brand names
outside the list rely on the general spelling help; origin words ("genuine") still only order
results.

## 2026-12-11 — A vehicle typed into a search becomes the scope, and is the last thing given up

**Context:** every word of a search had to appear in the listing title. "mercedes w222 headlight"
found nothing (the S500 headlights do not say W222), "camry 2019 radiator" found nothing (no
radiator title says 2019), and "nissan sunny door handle" showed Murano and Altima handles
without saying that none is listed for a Sunny.

**Decision:** `GET /search/parts` reads the make, model, chassis code and year out of the typed
text (`search/query/vehicle-reading.util.ts`) and searches the rest, the part, inside that
vehicle's scope (`search/reading-browse.util.ts`, named `vehicle-browse.util.ts` until
2026-12-12). The response carries `vehicleReading` and the
storefront shows it as two removable chips, vehicle and part, with a note and an "as typed" link.

- **Scope means "listed for", not "fits".** A part is in scope when its title names the model
  (or the chassis code, or one of the model line's designations), or it has a compatibility row
  for one of the model's configurations. No fit label comes from this; those still need an
  approved source.
- **Only known names are read.** Makes, models and chassis codes come from the reviewed
  vocabulary and from the vehicle catalogue the picker uses. A catalogue model that is an
  ordinary word is read only directly after its make ("toyota crown headlight" yes, "toyota wiper
  blade" no). "leaf spring", "pilot bearing", "spark plug" and a search with a part number in it
  are left alone.
- **Model lines.** For Mercedes-Benz, BMW and Lexus a line includes its designations: S-Class
  includes S500 and S550, 5 Series includes 528i, IS includes IS250.
- **A chassis code is a generation.** It limits compatibility rows to the generation's model
  years, and a title that only names the model must carry a year in the generation and none
  before it. The years are model years as listings write them, with no year shared between two
  generations of a model (`CHASSIS_CODES`). A title carrying the code itself always matches.
- **A typed year only orders results.** Titles give year ranges that cannot be compared at query
  time, so filtering on the year would hide most of the model's parts. Listings with the year in
  the title or compatibility data come first, and the page says so. The rebuilt index (B3) adds
  the field that would make this a real filter.
- **Nothing found for the vehicle.** The page says so and offers the same part for the make and
  for any vehicle, with counts. Another vehicle's parts are never shown in their place. Only if
  the part is listed nowhere does spelling and shorter-search help run, still inside the vehicle.
  With a make alone the order is reversed, because the words are then the likelier problem.
- **Words about origin order results.** Inside a reading, "oem", "oe", "genuine" and "original"
  are not required in the title; listings that say them rank first and the page says so. Sellers
  rarely write these words, and once the make left the text they had become required: "oem bmw
  water pump" fell from 132 listings to 2. Added 2026-12-12 after the audit re-run.
- **Preferences are strict.** A typed year, an origin word and a typed designation are fixed
  weights (`constant_score`), so every listing that has one ranks above every listing that does
  not, under Best match. They never change which listings match.
- **Off switches.** "Use my exact words" (`synonyms=off`) turns the reading off. A vehicle
  chosen in the picker (`vehicleConfigId`) is already the scope, so nothing is read.
- The reading needs the vehicle catalogue, which the API builds on first use (about 10 s after a
  start). Until it is ready, searches run as typed and are not cached.

**Not done in this slice:** brand words ("brembo", "lemfoerder") as a brand filter; side and
position ("left", "front") as filters, which need index fields the storefront index does not
have; ranking compatibility-row matches above title matches.

## 2026-12-10 — The header's All / New / Used choice is a URL filter, not hidden state

**Context:** the brief asks for a persistent condition control. A choice that is remembered and
applied out of sight would break two rules the storefront already keeps: filter state lives in
the URL, and a buyer must always be able to see why a list is short.

**Decision:** the choice is kept on the device (`pb360_condition_v1`) and applied as the
ordinary `condition` URL parameter. The rules are in
`packages/catalog-contracts/src/condition-preference.ts` (`decideConditionSync`):

- Only the header control turns the choice on. Filtering one page from the filter panel does not
  start filtering every other page.
- Arriving at a listing with a choice set and no condition in the URL adds it. Search boxes, the
  header's category links and the vehicle picker add it up front; any other link is caught by
  the listing page, which reloads itself with the condition (a replace, so Back does not return
  to the unfiltered page).
- Never applied to a part-number search. The page says so. The buyer can still filter it by hand.
- Removing the condition filter on a listing, by the chip, the panel, "Clear filters" or Back,
  turns the choice off. Changing it in the panel to the other value changes the choice.
- A link that arrives with its own condition (a shared link, or "used alternator" read as the
  Used filter) is shown as it is and does not change the choice.
- An empty listing with a condition filter counts the same listing in all conditions and offers it.

The header shows what the page is filtered by on a listing, and the remembered choice elsewhere.
Server-rendered links never carry the parameter, because the choice is read after the page loads;
canonical URLs and indexing rules are unchanged. Remanufactured (9 offers) has no position in the
header control and stays in the filter panel.

**Not done:** the choice is not synced to an account, and related parts on a product page do not
follow it.

## 2026-12-10 — A partial part number gets suggestions, never a silent completion

**Context:** a search that is only a part number is never loosened, so an unknown number reports
zero (decision of the same date, below). That left a partial number as a dead end: "52119604"
returned nothing, although "5211960481" is listed.

**Decision:** when a part-number search matches nothing, `browseParts` looks for stored numbers
that start with what was typed (`startsWithPattern`: any separators, either letter case, on
`oeNumbers` and `manufacturerPartNumber.keyword`, inside the buyer's filters). For an all-digit
number it also tries the `A`-prefixed form. Each number found is counted with the clause a
search for it would run, and up to five with results are returned as `numberSuggestions`. The
storefront lists them on the "No listing carries this number" page, each with its part count.

The typed number is never replaced. Several parts can share the first digits of a number, so
showing one of them as the answer would be a guess.

Limits: at least six characters are needed; a stored value that holds several numbers in one
field is skipped; a number that appears only in a title is not found.

## 2026-12-10 — A condition word in a search becomes the Condition filter

**Context:** "used alternator" asks for alternators that are used. The search required the word
"used" in the listing. Live on 2026-12-10 (`condition-words.mjs`):

| Typed | As typed | The same search with the condition as a filter |
|---|---|---|
| used alternator | 84 | 247 |
| used headlight | 273 | 1,239 |
| second hand engine bmw | 0 | 324 |
| used bumper bmw x5 | 663, loosely matched | 42 |
| new brake pads toyota camry | 87, loosely matched | 6 |

**Decision:** the storefront search page reads the condition word with
`readConditionFromQuery` (`packages/catalog-contracts/src/query-condition.ts`) and redirects to
the same search with the word removed and `condition` set, for example
`/search?q=alternator&condition=USED&was=used+alternator`. The condition then shows as the
ordinary filter chip, which the buyer can remove, and facets, counts and sort all follow it. A
line under the chips says "Read “used” as the Used condition filter" and links to the search
exactly as typed.

Rules, kept narrow on purpose:

- Words read: used, second hand, secondhand, new, brand new, brandnew, remanufactured, reman,
  rebuilt, refurbished, refurb, reconditioned.
- Left alone: "new" before beetle, holland, yorker, shape, model, style, type, generation,
  version, edition; "like new" and "as new"; "used for / in / on / with / by / to".
- Left alone: a search naming two different conditions, a search with nothing else in it, and a
  search where the buyer already chose a condition or asked for exact words (`synonyms=off`).

**Why a redirect in the storefront and not a hidden rule in the API:** the filter becomes real
URL state, so the chip, the facet selection and paging all agree, and nothing is applied that
the buyer cannot see and undo. The API is unchanged; other clients can use the same shared
function.

**Not done: vehicle words.** Turning "bmw" or "2019" into a filter was considered and rejected
for now. The make field is filled on most listings but not all (searching "audi" finds 13,933
parts; the Audi make filter 12,188), so a make filter would hide parts, and a year in a search
cannot be matched against titles that state a range ("2018-2022"). Both need the indexed
vehicle data planned in B1 to B3.

## 2026-12-10 — The price filter is read in the buyer's currency and converted per offer

**Context:** found while fixing the price sort below. `minPrice` and `maxPrice` were compared with
the bare number on each offer, and the storefront never said which currency the buyer was
typing in. Live on 2026-12-10, in the first results of each filtered search:

- "alternator, 100 to 500": 199 parts, 103 of them outside the range once converted (one at AED
  1,689, which is USD 460).
- "alternator, up to 200": 227 parts, 185 outside.
- "bumper bmw, from 500": 30 parts returned; 163 parts are actually AED 500 or more.

**Decision:**

1. The storefront sends `priceCurrency` with a price range: the currency the buyer is viewing
   prices in when they type it. The inputs are labelled "Min (AED)" and "Max (AED)" and the chip
   reads "Price AED 100-500". A range already applied keeps its currency if the buyer switches
   display currency afterwards, and the chip keeps saying which.
2. The API turns the range into one indexed range per offer currency
   (`offerPriceRangeQuery` in `search/offer-price.util.ts`), using `FX_TO_AED`. No script runs
   for the filter. The same clause is used in the result query, in every facet, in the condition
   facet's offer scope and in the price sort's nested filter, so counts, facets and order agree.
3. The card's offer filter (`sanitizeSearchItem`) converts the same way, so a card never shows
   an offer outside the range.
4. A URL with a range and no `priceCurrency` is read as AED, the storefront's default. An
   unknown code is read as AED too.

An offer with no currency is treated as AED and an unknown currency as unconverted, the same as
the sort.

**Not changed:** the rate table is fixed and approximate, as before. Parts with offers in more
than one currency were not found in a 1,391-part sample, so the card's "lowest offer" logic,
which takes the smallest bare number, was left alone.

## 2026-12-10 — Price sort compares offers in one currency

**Context:** offers keep the currency the seller priced them in. On 2026-12-10 the buyer index
held about 78,000 offers in USD and 29,000 in AED. `browseParts` sorted by the bare number
(`minPrice`, or `offers.price` when an offer filter was active), so a USD 150 part (AED 551) sat
between AED 149 and AED 151 ones. Across the first 200 results, "alternator, high to low" was out
of order in 32 places and "low to high" in 14.

**Decision:** both price sorts use one script sort over the nested offers: the cheapest offer
that passes the active offer filters, with its price multiplied by the AED rate for its currency
(`FX_TO_AED` in `checkout/currency.util.ts`, the same table checkout uses). An offer with no
currency is read as AED, as the storefront does when it shows the price; a currency missing
from the table is left unconverted; an offer with no price sorts last in either direction. The
plan expected this to need a converted price in the index and a reindex. It did not.

**Cost:** the whole-catalogue price sort (106,671 parts) took 0.3 to 0.5 s on the live index,
facets included; a keyword search with a price sort took 0.04 to 0.2 s.

**Rates:** the table is fixed and approximate, as it already was for display and checkout. A
change to it reorders results at the next deploy.

**Not fixed, found while checking this:** the price *filter* has the same flaw. `minPrice` and
`maxPrice` are compared with the bare number, and the storefront does not say which currency the
buyer is typing in. "alternator" filtered to 100 to 500 returned parts priced up to AED 1,689
(USD 460). Fixing it means sending the buyer's display currency with the filter and converting
the range per offer currency, in the query and in the card price logic. Proposed as the next
slice.

## 2026-12-10 — Home page entry points; the trade entry is an enquiry for now

**Context:** the home page offered search, the vehicle picker and systems. Its "By manufacturer"
list was the first sixteen brand names in alphabetical order, which on 2026-12-10 opened with
"1623703186" and "2896B LEFT REAR BRAKE CALIPER LAND ROVER DISCOVERY". The `/vehicles/<make>`
pages existed but nothing on the home page linked to them. There was no way in for a workshop
buyer, and on phones the account and watchlist icons were hidden.

**Decision:**

1. Section III lists vehicle makes that have a landing page (`/seo/taxonomy?kind=make`,
   indexable only), largest first, sixteen of them, each linking to its `/vehicles/<make>` page.
   Below it, up to eight parts brands, largest first, taken from the brand facet after removing
   values that are not brands, vehicle makes, and values that contain a vehicle make.
2. The hero says that part numbers work with or without dashes and spaces and that several can
   be pasted, which is what the search has done since the part-number change above.
3. Workshop and trade buyers get a section on the home page, a footer link and a menu link. All
   three open the support form with the subject "Trade enquiry: parts list". There is no trade
   account, trade price or quotation document yet (owner decision D1 and D2, plan item C4), and
   the copy says so.
4. On phones the header shows the account icon always and the watchlist icon from 360 px up.
   Under 360 px there is no room for both beside the cart; the watchlist stays in the menu.

**Why an enquiry and not a trade page:** promising trade pricing or invoices before they exist
would be a claim the site cannot keep. The enquiry reaches the same team by a route that works
today.

## 2026-12-10 — A category page filtered to nothing shows an empty state, not a 404

**Context:** `TaxonomyLanding` returned a 404 whenever its listing query came back empty. That
is right for a category, brand or vehicle node with no inventory: an empty indexable page is a
soft 404. But the same check fired when the buyer's own filters left nothing (Febest filtered to
"Remanufactured"), which threw them out of the category onto the error page with their filters
gone. The pages also had no sort control and were fixed to newest first.

**Decision:**

1. A node with no listings and no filters still returns a 404. Nothing changes for crawlers on
   clean URLs.
2. When filters are active and the result is empty, the page renders with its heading, filter
   controls and chips, a count of 0, and an empty state offering "Clear filters". That response
   carries `<meta name="robots" content="noindex, follow">` so a URL that used to be a 404 does
   not become an indexable empty page. The canonical is unchanged (the clean landing URL).
3. Landing pages accept `?sort=newest|price_asc|price_desc` and show the sort control. There is
   no keyword on these pages, so "Best match" is not offered. Sort is a query parameter like the
   filters: the canonical URL and the metadata do not depend on it, and `/page/N` links carry it.
4. Search results show breadcrumbs (Home, All parts, then one step for each single-valued
   system, category, make and brand filter, then the query). Each step links to a search for
   that step's filters. Search stays noindex and gets no breadcrumb markup.

**Not changed:** which nodes are indexable, landing-page titles, descriptions, canonicals,
structured data, and the 15-minute revalidation.

## 2026-12-10 — "Genuine make" and "OEM no." need a part type and a brand that agree

**Context:** the result card labelled the brand "Genuine make" and the number "OEM no." for every
part that was not marked aftermarket or used, and "Original make" for every used part. Live on
2026-12-10 (`labels-probe.mjs`, brand facet per part type):

- 3,451 unclassified listings with a brand were shown as "Genuine make": FEBEST 1,400, MEYLE
  185, BOSCH 128, FEBI 121 and others.
- 6,742 used-genuine listings whose brand is not a vehicle manufacturer were shown as "Original
  make": FEBI 2,230, STELLOX 1,947, LEMFORDER 342, BOSCH 326 and others.
- 9 remanufactured NAPA parts and 6 "genuine" Bosch, Brembo and Topdrive parts likewise.

**Decision:** one shared rule, `partIdentityLabels(partType, brand)` in
`packages/catalog-contracts/src/part-identity.ts`, used by the card and the product page:

| Part type | Brand | Brand label | Number label |
|---|---|---|---|
| Aftermarket | any | Brand / Aftermarket brand | Brand part no. |
| Genuine | vehicle manufacturer, or none | Genuine make | OEM no. |
| Used genuine | vehicle manufacturer, or none | Original make | OEM no. |
| Genuine or used genuine | anything else | Brand | Part no. |
| Unclassified and every other type | any | Brand | Part no. |

A listing with no brand keeps its part type's wording, because nothing on it contradicts the
type. A contradicted claim is withheld, not replaced: the part is not relabelled aftermarket.

The filter titled "Part Type" is renamed "Genuine / Aftermarket", which is what it filters.

**Not fixed here, and it should be:** those 6,742 listings still carry the "Used · Used Genuine
OEM" line, because their part type and condition are wrong in the data. FEBI and STELLOX are new
aftermarket parts. Correcting the stored type and condition is plan item C1 (a data change,
which needs its own approval and a backup).

## 2026-12-10 — Synonyms are applied at query time on the live buyer search

**Context:** sellers name the same part differently, and the buyer search matched only the
buyer's own words. Live on 2026-12-10: "bonnet audi a6" found 4 parts and "hood audi a6" 41;
"number plate light" 0 and "license plate light" 26; "tyre pressure sensor" 1 and "tire pressure
sensor" 17; "silencer" 65 and "muffler" 66, with no overlap. The 53 curated synonym groups in
`search/query/automotive-vocabulary.ts` were read only by `/v1/search`, which the storefront
does not call. The plan had this under B5, behind a reindex.

**Decision:** expand at query time in `browseParts`, with no index change.

1. `browse-synonyms.util.ts` finds the phrases of a query that have equivalents (longest phrase
   first, at most three per query) and also links run-together spellings ("landcruiser" and
   "land cruiser", "controlarm" and "control arm").
2. The typed query is kept exactly as it was. One clause is added: each such phrase must appear
   as itself or an equivalent, as a phrase in the title or category, and every other word of the
   query must still be present. It scores at half weight, so listings in the buyer's own words
   rank first. The result set can only grow, and only by listings that name the same part.
3. Nine words are one-way (`boot`, `cat`, `damper`, `guard`, `indicator`, `rotor`, `steering`,
   `strut`, `wing`): typing one finds its equivalents, but a search for the unambiguous name does
   not pull them in. Found on live data: with `strut` and `damper` two-way, "shock absorber"
   grew from 2,076 to 3,247 parts, most of the extra being tailgate struts and vibration dampers.
4. Twelve regional groups were added to the shared vocabulary (number/license plate, tyre/tire,
   gearbox/transmission, turn signal/blinker, handbrake/parking brake, grille/grill, light/lamp,
   caliper, fuel tank, aluminium, centre). `/v1/search` and the staff search read the same file.
5. The response lists what was also searched (`synonyms`), the page shows it, and
   `?synonyms=off` restricts the search to the buyer's own words.

**Why query time:** it needs no reindex and no downtime, it can be changed and rolled back with a
deploy, and the groups are small. Index-time synonyms stay an option when the storefront moves
to `/v1/search` (B2).

**Not covered:** Arabic and transliterated terms (owner decision D3), stemming ("pad" and "pads"
are handled only where a group lists both), and vehicle or condition words, which need the
query parser.

## 2026-12-10 — A search that matches nothing says so; adjustments are stated

**Context:** when a buyer query matched nothing, `browseParts` retried it at
`minimum_should_match: 2<50%`. For a three-word query that is one word. Live on 2026-12-10,
"iphone 15 case" returned 490 parts, "tesla cybertruck windshield" 607 Tesla fenders and "land
cruiser headlight" 3,593 parts, all under "No exact matches, showing related parts", with no word
about what had been dropped. A misspelt word ("alternater") returned a bare zero.

**Decision:** the loose retry is removed. A descriptive query with no match goes through
`resolveNoMatch` (rules in `browse-relaxation.util.ts`):

1. Count, across the whole buyer-visible catalogue, how many listings mention each word, and ask
   the index's term suggester for spellings of the rare ones.
2. Apply a spelling fix when a word is in at most 5 listings, a spelling within two edits scores
   0.75 or more and is in at least 20 listings (and 20 times as many as the typed word), and the
   corrected query has results. The response says so (`relaxation.applied.kind = "spelling"`).
3. Otherwise leave out words no listing mentions, but only when no spelling was on offer for
   them, the remaining words are the majority (numbers not counted) and they match together
   (`kind = "dropped"`).
4. Otherwise return nothing, with `relaxation.alternatives`: up to three shorter searches that
   do have results, each with its count under the buyer's current filters. Dropping a number
   (a year) ranks first, then fewer dropped words, then the larger count.
5. When a vehicle or filters are active, also report how many parts the typed query finds
   without them (`withoutVehicle`, `withoutFilters`).

Every adjusted or suggested query is run with the same clause builder as a typed one, so it
still requires all of its words and a count shown beside a suggestion is the count the buyer
gets on clicking it. A query that is only part numbers is still never adjusted.

A failed search now returns `searchFailed: true` and is not cached, so the storefront shows
"We couldn't load results" instead of "No parts match".

**Why not keep showing something:** unrelated parts under a "related" label cost trust and hide
the real answer, which is usually a synonym the listing uses ("headlamp") or a part that is not
stocked. Synonyms and Arabic terms are plan items B5 and B2; this change makes the zero honest
and gives the buyer the nearest real searches in the meantime.

**Cost:** two or three extra count-only requests, only for queries that match nothing (30 to
160 ms in total on the live index).

## 2026-12-10 — The vehicle picker is built from the search index

**Context:** the picker read the raw vehicle tables. On the live site on 2026-12-10, 84 of the 191
makes it offered had no selectable model (`TOYOTA`, `NISSAN`, `LEXUS`, `Range Rover`, `-`,
`Accent`, `Volkswagen Group` and others), ten makes appeared twice under different spellings
(`KIA` and `Kia`, `Mercedes Benz` and `Mercedes-Benz`, `Skoda` and `Škoda`), 60 models were
duplicated inside a make (`LX 570` and `LX570`), a model's "generation" list was one entry per
year plus overlapping ranges (Camry: 50), and each model list took up to 7 seconds because it
checked fitment rows in Postgres.

**Decision:**

1. `VehicleService` builds an in-memory catalogue from the vehicle configurations the buyer
   index lists parts for (`OpenSearchService.vehicleConfigPartCounts`, a composite aggregation on
   `fitments` under the browse visibility filter) joined to the vehicle tables by id. The index
   is what vehicle search filters on, so an option in the picker always returns parts.
2. Makes and models are merged when their names match after lower-casing and removing accents,
   spaces and punctuation (`vehicle-catalog.util.ts`). The spelling with the most parts is the
   one shown, and any member id answers for the group. `VW` is the one alias (to Volkswagen).
   No rows are changed in the database.
3. The picker steps are Make, Model, Year, Engine. A configuration is offered under a year only
   when its own generation row covers that year. Each option is still exactly one stored
   configuration and shows how many parts list it.
4. The catalogue is cached for 10 minutes and served stale while it refreshes. If the index
   cannot be read, the service falls back to the previous table queries.

**Why not merge the duplicate configurations too:** two configurations often describe the same
car from different sources (Camry 2018: one with 340 parts, one with 58). Showing them as one
vehicle means deciding that a part listed for one fits the other, which is a fitment inference.
That belongs to the tiered vehicle mode (plan item B3, owner decision D4) and to a data repair,
not to the picker.

**Not done here:** the duplicate rows stay in the vehicle tables (a data repair needs its own
approval). Cards still show nothing for a part with no fitment data for the saved vehicle; that
follows the 2026-08-15 decision and is the owner's to revisit.

## 2026-12-10 — Buyer search: vehicle is a filter, condition lives on the offer, identifiers are read out of the query

**Context:** a read-only look at the production indexes on 2026-12-10 explained three storefront
failures found by the search and navigation audit
(`docs/audits/SEARCH_NAV_AUDIT_AND_PLAN_2026-12-10.md`):

- `canonical_parts` maps `fitments` as a plain keyword (68,025 documents, 40,096 vehicle
  configurations), but vehicle search filtered on `fitments.keyword`, a sub-field that does not
  exist. Every vehicle returned zero parts.
- The part-level `conditions` field is mapped but empty on all 106,671 documents, so the
  `conditions.keyword` filter returned zero for NEW and for USED. The nested `offers.condition`
  is populated (29,145 NEW, 77,517 USED, 9 REMANUFACTURED).
- Only 28,784 documents carry `normalizedPartNumbers`; the rest were written by the bulk reindex
  script with the field empty. A dashed, spaced or prefixed number therefore matched nothing.

**Decision:**

1. A `vehicleConfigId` is one more filter on `browseParts`. The separate
   `searchCompatibleParts` branch in the controller is gone, so vehicle mode has facets, sorting,
   price and condition filters and the relaxed retry.
2. The condition filter, its facet and the price sort use the nested `offers.condition`. The
   facet counts parts through `reverse_nested`, not offers.
3. Part numbers are extracted from the query (`browse-identifiers.util.ts`) and probed on
   `oeNumbers` and `manufacturerPartNumber.keyword` as well as `normalizedPartNumbers`,
   including a separator-insensitive regular expression. A query that is only identifiers must
   match all of its text and is never relaxed.
4. Facet aggregations run under a `global` aggregation. Each facet already re-applied every
   filter except its own, but ran inside the filtered result set, so choosing one make hid the
   others and choosing "New" hid "Used".

**Why query-side:** all four work against the index as it is today, so none needs a reindex or a
data change. Identifier matching stays exact apart from separators and case; nothing is fuzzy.

**Trade-offs:**

- The regular-expression probe is capped at six number forms per query and skips values shorter
  than six characters. A number that exists only in a title, typed without its separators, still
  needs the normalised field (a reindex).
- Vehicle mode lists parts with a catalog compatibility entry, which includes title-derived
  fitment. The page says "listed for your vehicle" and cards say "Likely fit" at most. A positive
  exact-fit label still requires an approved source (2026-10-09 entry). Parts with no fitment data
  are not in vehicle mode yet; the storefront offers the vehicle as an optional narrowing and
  states that limit on the page.
- `global` facets cost one extra pass per facet. The replayed requests took 15 to 70 ms on production
  data.

**Revisit when:** `parts_search` is completed and the storefront moves to `/v1/search` (plan
stage B). The part-level `conditions` roll-up and `normalizedPartNumbers` should be filled by
the next legacy reindex either way.

## 2026-12-10 — RealTrack listing sync fixed; Salvage offers reconciled against a fresh full sync

**RealTrack side (repo `realtrackapp`, main `ac72b31b`, recorded in its own decisions.md).** The full sync had not run since late October, because its schedule collided with the delta, and the delta request was invalid for eBay. So RealTrack never marked ended listings. The fix was deployed 2026-12-10 00:00 UTC with the delta `off` and the full sync weekly (Sunday 03:00). A manual full sync of Salvage Auto Parts completed: eBay had 90,155 live listings, and 68,988 stale mirror rows were marked ended. **Blackline's full sync runs the RealTrack backend out of memory** (1,280 MB Node heap; it crashed and restarted twice). The job was removed, and Blackline is still stale until the sync handles one page at a time.

**PartsBazar side.** All 27,606 active SAL offers were matched to the freshly synced Salvage account: 10,122 by `sourceKey` listing id and the other 17,484 by `CanonicalPart.ebayItemId`, because their listing ids no longer exist after the Nov 18 account merge. 18,664 are live on eBay US. 3,073 whose eBay US listing is ended or out of stock (spot-checked: "ended by the seller… no longer available") and that are not 2026-12-07 re-listings were set `INACTIVE`, removing about $661k of listings. 5,869 Dec-7 re-listings whose eBay US listing is not live stay on sale under that day's policy. Backup: `/home/ubuntu/backups/realtrack-sync-salvage-20261210/` (`sal_offers_before.csv`, `sal_hide.csv`). SearchOutbox `reason = realtrack-full-sync-salvage-2026-12-10`. The 3,071 parts were bulk-deleted from the legacy `canonical_parts` and their PDPs purged. Both indexes now hold 106,671 parts, equal to the active set. BLK offers were not reconciled, because the Blackline mirror is still stale. Backup: `/home/ubuntu/backups/ebay-price-sync-20261210/mirror_offers_before.csv`. SearchOutbox `reason = ebay-price-sync-2026-12-10`.

**Findings left as they are:** the $93.99 "placeholder" is the real eBay price on 13,221 of 13,276 matched listings, so PartsBazar mirrors eBay correctly and any repricing has to happen on eBay. 2,186 of the 2,544 duplicate copies more than 2× apart in price carry the same prices on eBay. Of the 3,234 offers that are ended or out of stock on eBay US, 3,068 are the 2026-12-07 re-listings for stock on other eBay sites, and 166 are not.

**Revisit when:** the pull ingestion (`ingestion.processor.ts`) still stores `listing.price` as USD (`MARKETPLACE_CURRENCY`) whatever the listing's currency, so the 1,870 converted offers revert when their eBay listings next sync. It should convert by the listing currency, or skip non-USD listings the way the push path does (`realtrack-publish.validation.ts`).

## 2026-12-08 — Storefront retheme via buyer-only token overrides, not the shared preset

**Decision:** the luxury "Atelier" redesign of the buyer storefront overrides tokens in
`apps/buyer-marketplace/tailwind.config.cjs` (colours, radii, shadows, a φ-based type scale) and
translates legacy heavy/uppercase markup with compound CSS selectors in `app/globals.css`, instead
of editing `packages/ui/tailwind-preset.cjs` or rewriting every call site.

**Why:** the preset is shared with the seller, admin and workshop portals, which were not part of
the brief. Keeping token *names* (`brand`, `signal`, `slate`) and changing only values moved ~90
headings, 60 boxes and every button at once with no functional code touched, and is reversible in
one file. Compound selectors (0-2-0 / 0-1-1) out-rank single utilities without `!important`.

**Trade-off:** the names now lie a little (`brand` is graphite ink, `signal` is leather tan). New
storefront code should prefer the Atelier module or the documented roles over the old names.

## 2026-12-08 — Campaign landing page names manufacturers; WhatsApp enquiry is client-only

**Decision:** `/luxury` is a hand-configured, noindex landing page that names
specific makes (to match the TikTok creatives), unlike the taxonomy routes,
which never name a manufacturer in code. Its enquiry form only builds a
pre-filled `wa.me` link; nothing is stored or posted to the API.

**Why:** ad review and bounce rate both depend on the landing page matching the
ad. Keeping it noindex avoids a thin duplicate of `/vehicles/<make>` competing in
search. A client-only WhatsApp hand-off needs no new endpoint, holds no buyer
PII on our side, and lands where the sales team already works.

**Trade-off:** enquiries are only countable as pixel Contact events and GTM
`luxury_lp_click`, not as rows in our database. If lead volume needs CRM-style
tracking, add a lead endpoint later.

## 2026-12-07 — ChatGPT Ads pixel in the storefront <head>, outside the pixel frame

**Decision:** OpenAI's ChatGPT Ads measurement pixel is an inline script at the
top of the buyer root layout's `<head>`, not inside the same-origin
`/buyer/advertising-pixel-frame/` that isolates Meta and TikTok. Storefront
conversions reach it through the existing `trackAdvertising()` path, so it
shares that path's consent check, dedupe and sanitized page paths. The footer
opt-out (`pb_ad_optout`) also sets the pixel's own consent to false.

**Why:** OpenAI requires the snippet in `<head>` on every page, and the pixel
reads the `oppref` click id from the landing URL, which a frame on a fixed URL
can't see. Wiring `measure` calls keeps one event source for every ad platform
instead of a second set of hooks.

**Trade-off:** unlike Meta/TikTok, the SDK runs in the storefront window, so
it can see full URLs and page content. OpenAI's automatic advanced matching,
which is set in Ads Manager, can hash customer details it finds on the page.
For this reason the back-office portals don't load it.

**Revisit when:** ChatGPT conversions should be sent server-side (Conversions
API, reuse `event_id`). The `debug: true` flag from Ads Manager was removed
the same day, once live events were confirmed.

## 2026-12-07 — Re-list used stock that is in stock on any eBay site, one offer per item

**Decision:** 12,864 Blackline and Salvage `SellerOffer` rows that had been set `INACTIVE` (mostly by the August–November RealTrack reconciliations) were set back to `ACTIVE` on prod. Each one is the single English-titled offer chosen for a physical item that the 2026-11-30 eBay exports show with stock of 1 or more on at least one eBay site (US, UK, AU, DE, …). Offers whose part already has an active offer from the same seller or from Superior were left off. SearchOutbox rows carry `reason = ebay-resync-2026-12-07`, and the legacy `canonical_parts` index was refreshed with the upsert-only reindex.

**Why:** The reconciliations treat the eBay **US** active-listings report as the only source of truth. A used part that is now listed only on eBay UK or AU, or whose US listing was relisted under a new item id that RealTrack never imported, is still physical stock in the warehouse, but it was hidden from PartsBazar360 buyers. Picking one offer per item and keeping English titles only preserves the August cleanups (duplicate offers, translated eBay Mag copies).

**Undo:** `/home/ubuntu/backups/ebay-resync-20261207/offers_before.csv` (id, status, updatedAt before the change) on the prod host. Set those ids back to `INACTIVE` and reindex.

**Revisit when:** Someone re-runs `reconcile-active-listings` or `reconcile-realtrack-reports` with `CONFIRM`/apply. Both will switch these offers off again, because they are not in the US report. Those scripts need a "stock on any eBay site" source before they run again. (2026-12-21: both scripts now skip offers still keyed by a push, whose ids start with `push:`. The US-only scope is unchanged, so they stay do-not-run.)

## 2026-12-06 — Offer cash on delivery in the UAE; confirm the order without payment

**Decision:** UAE orders in AED can choose cash on delivery, up to a cap
(default AED 5,000). COD is off by default; an admin switches it and sets the
cap in admin > Payment settings, stored in a new `AppSetting` table so it
changes without a deploy. The order is committed at checkout
(stock taken, sellers start, cart closed, Purchase conversion queued) and the
payment stays `PENDING` until staff mark the cash collected or the parcel
refused. No new order status was added. `PENDING_PAYMENT` plus
`PaymentIntent.provider = cod` identifies an open COD order.

**Why:** in Nov–Dec 2026, 7 of the 10 Stripe attempts recorded as "declined" never
submitted a card; buyers left at the hosted page. The stock ships from Al Sajaa,
Sharjah, so UAE couriers can collect cash in 1–2 days. Reusing the existing
status avoided a migration and a change to every order screen.

**Trade-off:** a refused COD parcel costs two-way shipping, and ad platforms
count it as a purchase. The cap limits the first; compare collected COD orders
with reported purchases for the second.

**Revisit when:** refusal rates are known (after about 50 COD orders), or COD
should extend to other GCC countries.

## 2026-12-05 — Publish the return policy in structured data; keep shipping unstated

**Decision:** Product offers and the site Organization carry a
`MerchantReturnPolicy` built from the published 14-day policy. `shippingDetails`
is still emitted only from a real per-offer rate, which no offer carries today.

**Why:** Search Console's Merchant listings report flagged both fields on every
product. The return policy is a fixed, published marketplace term, so stating it
is accurate. Shipping is quoted live from destination, weight and class at
checkout, and `SellerOffer.shippingCost` is a surcharge on top of that quote, so
any single figure in markup would be a guess.

**Revisit when:** a default-destination shipping quote can be computed for the
PDP from the same rate engine checkout uses.

## 2026-12-05 — Edit listing photos in admin, locked against feed syncs

**Decision:** admin Listings edits the part's whole gallery (`CanonicalPart.imageUrls`) through
`PATCH /admin/listings/:offerId`, and an edit adds `imageUrls` to `feedLockedFields`. Both feed
writers already spread `preserveFeedLockedFields(part)` last, so neither RealTrack ingestion nor
Trading enrichment can replace a staff-edited gallery. Photos that were already on the part are
accepted as stored. Only added photos must be uploads or https links, because feeds left
`http://` and internal paths that would otherwise block every save.

**Why:** staff needed to fix and add photos on existing listings. Without the lock, a push replaces
the gallery and a pull merges feed photos back in, so removed photos would return.

**Trade-off:** while locked, photos that the seller adds in RealTrack don't arrive. The gallery is
per part, not per offer, so an edit shows on every seller's listing of that part.

## 2026-12-05 — Lock staff-set listing prices against feed syncs

**Decision:** `SellerOffer.priceLockedAt` is set whenever staff change a price
in admin Listings. While it is set, RealTrack ingestion and the bulk reprices
(`repriceSeller`, `repriceFromFilePrices`) do not write the offer's price,
fee, proceeds or currency. Everything else about the offer keeps syncing.
Staff clear the lock from the same row.

**Why:** Every RealTrack sync or push re-quoted the offer from the feed price,
so a hand-set price on a RealTrack listing was undone by the next sync. The lock
sits on the offer, not in `CanonicalPart.feedLockedFields`, because price is
per seller offer.

**Trade-off:** while locked, a price change that the seller makes in RealTrack
does not reach PartsBazar360. The sync still sets the offer back to `ACTIVE`,
so a pause set in admin Listings on a RealTrack listing lasts only until the
next sync.

## 2026-12-04 — Resolve legacy Shopify product URLs only by exact part number

**Decision:** Old `/products/<slug>` paths are internally routed through the
buyer proxy. The proxy extracts identifier-shaped suffixes, checks them against
the live search API's exact MPN/OE-number fields, and returns a 301 only when
there is one current result with an in-stock offer. Unknown, ambiguous, or
unavailable URLs remain 404s.

**Why:** Search Console listed legacy Shopify product paths even when the same
part was active under a new canonical slug. A text-only redirect could send a
buyer or crawler to an unrelated part, while redirecting withdrawn listings
would create chains to 404 pages. Exact identifiers plus live availability
provide a safe migration path.

## 2026-12-04 — Allow targeted service rebuilds in the deployment script

**Decision:** `update.sh` accepts optional Compose service names. Without them,
it keeps rebuilding the full stack. With them, it passes the requested services
to Compose, then still validates and reloads nginx.

**Why:** The production host's Compose build started five concurrent `npm ci`
steps and drove system load above 50 while a buyer-only fix waited to deploy.
Its Buildx v0.35 does not support reliable build concurrency limits, so a
targeted update is safer than rebuilding every app.

**Consequences:** Use `./update.sh buyer-marketplace` for buyer-only changes;
the no-argument command retains its existing full-stack behavior.

## 2026-11-19 — Taxonomy page copy states the search total; blog is in the sitemap

**Decision:** A taxonomy landing page's meta description and on-page
description state the unfiltered search total (`listingCount`, from
`/search/parts`), the same number as the "of N listings" line and the homepage
system tiles (`/search/facets`). `productCount` (from `/seo/taxonomy`) is still
used for indexability and sitemap eligibility only. `static.xml` now lists
`/blog/` and every published post.

**Why:** The two counts come from different sources by design.
`/seo/taxonomy` counts Postgres `CanonicalPart` rows that qualify for the
sitemap (slug, at least one image, an ACTIVE offer with price > 0 from an
ACTIVE seller). The search index keeps any part with a buyer-visible offer,
including parts with no photo. On 2026-11-19 Fuel System was 921 in search
(442 with a photo, 479 without) and 442 in `/seo/taxonomy`, so one page said
"of 921 listings" and "Browse 442 listings". The categoryGroup heading also
read "Fuel System System Parts"; group names already ending in "System(s)"
now get "<name> Parts".

**Revisit when:** Parts without photos are hidden from buyer search. Then the
two counts converge and `listingCount` can go.

**Follow-up (same day):** listing the blog in the sitemap exposed two posts on
one topic. `genuine-oem-fuel-system-parts` was merged into the older
`genuine-oem-fuel-system` (its sections on how the system works, failure signs,
Audi A6 / Infiniti Q50 / injector parts and safety now live there), set to
`DRAFT` in the DB (not deleted; both original rows are backed up on the server
in `/home/ubuntu/blog-merge-fuel-20261119.backup.jsonl`), and 301-redirected in
`nginx/nginx.conf`. Blog posts have no redirect table, so future merges need
the same nginx rule.

## 2026-11-18 — PDP keeps Add to cart and Buy now visible

**Decision:** The product page shows **Add to cart** and **Buy now** whenever the part can be bought. It hides them only for a real block: no delivery to the chosen country, a freight or specialist-review quote, or a known conflict with the selected vehicle. A missing delivery country no longer replaces the buttons with "Choose a delivery destination", and a buyer without a vehicle is no longer sent to the garage before buying.

**Why:** Buyers whose country was not saved or detected saw a price but no way to buy. The 2026-10-09 policy also turned "Buy now" into "Check fitment" for buyers without a vehicle. The client asked for an intuitive journey. Checkout already collects the address, re-quotes shipping, and requires the server acknowledgment for no-vehicle and unverified lines, so these PDP gates added friction without adding safety.

**Consequences:** Unconfirmed fitment is shown as a short note under the buttons instead of a gate. A missing destination shows "+ shipping at checkout". Geo detection now maps any listed country, not only the 15 hard-coded ISO codes.

## 2026-11-18 — RealTrack shipping-policy weights and freight cost for heavy international parcels

**Decision:** Each part linked to an active RealTrack offer takes its listing weight from the upper kg limit in its RealTrack shipping-policy name (for example `BLAP shipping policy 3 KG` → 3 kg, `SUPERIOR AUTO Weight 1-1.99kg` → 1.99 kg). The write set 29,617 `CanonicalPart` rows to `weight`, `weightSource = 'SELLER'` and `billableWeightKg`, in one production transaction. Parts with several RealTrack offers take the largest limit (no conflicts were found). The full list, with each part's prior weight, is in `tmp/realtrack_policy_weights_2026-11-18.csv` (gitignored). International checkout no longer returns `FREIGHT_QUOTE_REQUIRED` above 2 kg. It extends the EMX sheet's 2 kg slope linearly, as `lookupAmount` already did for the sheet's upper band, so heavier parcels get a freight cost. UAE parcels above 25 kg still need a freight quote, because no UAE freight rate is on file.

**Why:** The seller's shipping policy is the best weight source available. Most of the RealTrack-linked catalog had no weight at all, so checkout used class defaults. The client asked for a freight cost, not a quote, and chose to extend the EMX slope after seeing the examples below. The EMX sheet is the only courier rate on file. No freight tariff for heavy parcels exists in the PartsBazar360 or RealTrack databases.

**Coverage:** 68,339 active RealTrack-linked offers were checked. 29,617 parts got a policy weight. About 37k offers have no shipping profile in RealTrack's own tables (`catalog_products.shipping_profile` and `listing_records.shippingProfileName` are empty for them), and about 1k offers carry a price-only policy such as `Flat: … $145` or `Engine Shipping Policy 1000$`. Those keep their previous weight.

**Consequences:**
- EMX extrapolation prices get high for heavy parcels. Afghanistan: 3 kg ≈ AED 356, 30 kg ≈ AED 3,455, 50 kg ≈ AED 5,750. Staff should check these before relying on them for sales of heavy parts.
- About 24,400 policy-weighted parts are over 2 kg. Before the code change is deployed, they show `FREIGHT_QUOTE_REQUIRED` on international checkout, because the running API still has the 2 kg ceiling.
- The PDP's part-level freight flag now uses the UAE 25 kg limit (`buildPartShippingSummary`). The PDP estimate is destination-aware, so international buyers see the EMX price at checkout.
- The EMX rate sheet still lives in code (`checkout/emx-rate-sheet.ts`), not in the database. Moving it into a table is a separate change.

**Revisit when:** A UAE heavy-freight rate or a courier heavy-freight tariff is provided, or when the EMX sheet is re-issued.

## 2026-11-18 — Repair Superior Auto Parts listing text, brand, category and weight data in place

**Decision:** The 68,928 canonical parts sold by Superior Auto Parts were corrected directly in production with one transaction (`UPDATE "CanonicalPart"`), not through the API. Changed: `title` / `normalizedTitle` (feed composites `Brand | Name | OE … | Fits …` split, marketing labels and feed codes removed, brand prefixed when missing), `brand` (label values such as `ORIGINAL`, `Genuine OEM`, `Unknown` replaced from the title or cleared), `category` (generic `General Automotive Parts` / `General` / make-name categories replaced by the part class's category), `partClassKey`, `weight` / `weightSource` (class estimate), `dimensionalWeightKg` / `billableWeightKg`, and `description` (factual template built from verified fields only; no "trusted supplier" claim). `slug`, `fitment` rows and `dimensions` JSON were not touched. A `SearchOutbox` UPSERT was queued for each part, which refreshes the `parts_search` alias (`canonical_parts_v3`). The public `/api/search/parts` endpoint reads the legacy `canonical_parts` index, so it was also refreshed with the upsert-only reindex (`SKIP_DELETE=1`).

**Why:** Superior's feed carried label text in brand and title fields, template descriptions that claimed OEM status for aftermarket parts, and a generic category for about a third of its parts. Dimensional weight was null for every part.

**Consequences:**
- Checkout computes shipping live from `partClassKey`, `weight` and `dimensions`, so about 4,260 parts that were re-classified get new shipping weights and quotes. Their billable weight is estimated from typical carton dimensions with the app's 0.8 dampening, so it is an estimate, not a measurement.
- Shared canonical parts also change on other sellers' offers.
- Compatibility was not repaired. 40,852 Superior parts still have no verified fitment rows, and 449 have a title-make conflict that needs review.
- Backup: `/home/ubuntu/backups/superior-20261118/canonical_parts_superior_before.csv` on the production host (full pre-change rows).
- On its own, the repair did not hold for the 8,916 parts that RealTrack feeds. `IngestionProcessor.processListing` (pull and push) and the RealTrack Trading enrichment rewrite `title`, `brand`, `category` and `description` from the feed. Within hours, 95 brands went back to labels such as `Genuine OEM` and 192 descriptions went back to eBay HTML. The fix is the `CanonicalPart.feedLockedFields` lock (see below). The later RealTrack shipping-policy weight write (2,749 Superior parts, `weightSource = 'SELLER'`) landed after this repair and is the intended value.

**Follow-up — feed locks:** `CanonicalPart.feedLockedFields` (migration `20261118120000_add_canonical_part_feed_locked_fields`) lists fields that feed writers must keep. Both feed writers spread `preserveFeedLockedFields(part)` last in their update. The repaired Superior parts are locked on `title`, `brand`, `category` and `description`. **Trade-off:** a title or description that Superior later edits in RealTrack no longer reaches these parts until the lock is removed. Prices, stock, images, offers and weights still sync.

**Revisit when:** Superior sends measured dimensions or weights (replace `CLASS_DEFAULT`), a fitment backfill is approved for these parts, or Superior's RealTrack listings are cleaned at the source (then drop the locks so the feed owns the text again).

## 2026-11-14 — Part numbers are not phone numbers; OE numbers must look like part numbers

**Decision:**
- The buyer-text phone redaction (`sanitizeBuyerText` in `buyer-visible-offers.util.ts`) keeps a digit run when it is the listing's own MPN, genuine OEM number or OE number, when a part-number label (`Part Number`, `P/N`, `OE`, `MPN`, `SKU`, `Ref`) precedes it, or when it is followed by `/<suffix>`. Callers pass the listing's numbers via `listingPartNumbers()`. Other phone-like runs are still removed.
- `extractOeNumbers` only keeps tokens that pass `looksLikeOeNumber`: at least five digits and not a year. Spreadsheet titles such as "OE AUXILIARY – 2115410001" no longer store `AUXILIARY` as an OE number.
- `partNumberVariants` also yields a Mercedes `A`-prefixed number without the `A` (`A2115410001` → `2115410001`). Buyer search (`browseParts`) now looks up these alternate forms as a second `terms` clause (boost 40), below the exact number (boost 60).
- The exact part-number clauses in `opensearch.service.ts` query `normalizedPartNumbers` / `interchangePartNumbers` directly. They used to query `….keyword`, but the legacy `canonical_parts` index maps both as plain `keyword` with no sub-field, so those clauses never matched in production and pasted numbers only resolved through the `multi_match`.
- Buyer search reads the legacy `canonical_parts` index, while the SearchOutbox worker writes only the `parts_search` alias (v3). A bulk SQL fix plus outbox rows therefore does not reach buyer search. `npm run reindex:legacy` (`REASON=<outbox reason>` or `IDS=a,b`) replays parts through the legacy `OpenSearchService.indexPart`. `canonical_parts_v3` also has `refresh_interval: -1`, so searches against it do not see new writes until it is refreshed or the setting is restored.

**Why:** The 2026-11-13 audit of new listings found about 12,000 descriptions reading "Part Number," with the number blanked by the phone filter, about 6,500 listings with words stored as OE numbers, and Mercedes searches with the `A` prefix returning nothing. The stored data was cleaned directly in production the same day (backups in schema `la_20261113`, rollback script in `~/listing-audit-2026-11-13/` on the server). This change stops the display bug and stops new imports recreating the OE problem.

**Revisit when:** sellers start putting real contact numbers next to part-number labels, or a make other than Mercedes needs prefix-stripping in search.

## 2026-11-13 — Admin listing tools: fixed shipping override and local photo storage

**Decision:** Per-listing shipping is an optional fixed AED amount per unit on
`SellerOffer.shippingCost`, layered on top of the weight-based quote rather
than replacing the rate engine. Admin-uploaded listing photos are stored on
the API's `enrichment_media` volume and served by the API, not uploaded to S3.

**Why:** The client asked to edit shipping cost per listing. Most of the
catalog still needs the weight/destination quote, so an override that
defaults to `null` changes nothing until staff set it. Fixed-charge lines
still respect destination support and special-handling review. The S3 bucket
is private and the server's AWS profile is deliberately read-only (see
[[apps/private-image-proxy]]). Giving the API write credentials to add an
upload feature would have widened that boundary.

**Revisit when:** listing photos need a CDN or multi-host serving, or
shipping needs per-destination fixed rates rather than one flat amount.

## 2026-11-06 — Use the current RealTrack US feed origin and store IDs

**Status 2026-11-13:** Merged to `main` but not deployed. The existing read-only feed account returns 401 on the new origin, and the server `.env` has no `REALTRACK_API_EMAIL` / `REALTRACK_API_PASSWORD` yet. Compose no longer carries the credential that was previously committed in plain text, so the next deploy needs those two values in `.env` first, and the old value should be rotated.

**Decision:** The prepared release routes the marketplace reader and worker to https://app.omnicoreholding.com/api and uses the current Salvage US mapping 1ee76e27-7da8-4429-9cc7-0ee8be42c880; Blackline remains d16199c4-55b5-429e-ad27-892bed94e00d. Apply the read-only feed credentials through protected runtime config, then verify one page for each store before running any full sync.

**Why:** The former `mhn.realtrackapp.com` host no longer resolves, and the former SalvageA mapping points at a stale store. A successful read-only feed check for each seller is a prerequisite to any full sync because the sync can change which offers remain visible.

**Revisit when:** RealTrack publishes a versioned, stable marketplace-store discovery API or the current US store ownership changes.


## 2026-11-10 — Production reconciled into git; MVL identity matches are LIKELY, not CONFIRMED

**Decision:**
- The production server's uncommitted work (RealTrack push and report reconciliation, the private image proxy route, Omni Core nginx blocks, buyer/admin updates) and its two unpushed commits are now in `main`. Production is deployed from git through `update.sh`, not from a hand-patched working tree.
- Checkout validates each cart line and stores decision snapshots on the cart, order, seller order, order item and payment attempt. Migration `20261009170000_add_per_line_checkout_validation` only adds nullable columns and a new table.
- An MVL identity match with no exact fitment evidence is stored as `LIKELY` at 0.65 with `MVL_VEHICLE_IDENTITY_VERIFIED`. Production had `CONFIRMED` at 0.9 with `MVL_VERIFIED`.

**Why:**
- Production had drifted from git: 19 commits not on origin and 20 uncommitted files, with hand-applied image routing and Omni Core nginx blocks that a git-based deploy would have removed.
- An MVL identity match confirms the vehicle identity, not the part's fitment, so `CONFIRMED` overstated fitment to buyers.

**Revisit when:** the owner confirms whether an identity-only MVL match should show as confirmed fitment. If it should, restore `CONFIRMED` in `ingestion.processor.ts` and update `mvl-fitment.service.spec.ts`.

## 2026-10-27 — Cross-references: read item specifics by role, look numbers up through one indexed function

**Decision:**
- **Item specifics are a first-class number source.** Number-bearing listing aspects (`ITEM_SPECIFIC_NUMBER_KEYS` in `number-graph.ts`: interchange, superseded, OE/OEM in en/de/fr/it/es, MPN) are read with their role. When the same number is also in `oeNumbers`, the role-tagged ref wins.
- **One indexed lookup.** "Which parts carry number N" goes through one immutable SQL function, `pb_part_numbers(mpn, oeNumbers, itemSpecifics)`, with a GIN index (migration `20261027120000_part_numbers_lookup`). This replaces the separate whole-value MPN and `oeNumbers` matches.
- **Structured fitment counts as compatibility data.** `Fitment` rows feed the make context and the documented-fitment summary next to the `compatibility` list.

**Why:**
- **Lost roles:** importers copied item specifics into `oeNumbers` (roughly 18k of 19k parts with superseded numbers), which turned superseded and interchange numbers into plain OE numbers. The "superseded" group was therefore always empty although the data existed.
- **Unreachable numbers:** comma-joined `oeNumbers` entries were matched only as whole strings, so numbers inside them could not be found. Neither could ~5k numbers that exist only in item specifics. 21,312 part-number pairs on 9,268 parts became reachable.
- **Speed:** a full scan to reach them costs ~5.5 s per search.
- **Missing makes:** ~190k parts have `Fitment` rows, and some have no `compatibility` list, so their make was unknown to the make context.

**Revisit when:** importers write role-typed `CatalogPartNumber` rows (then the function can shrink to MPN + catalogue), or the OpenSearch document builder indexes the same split numbers.

## 2026-10-27 — Staff options search: verdicts by evidence kind, expansion by number role

**Decision:**
- **Fitment verdicts** are decided by the evidence *type*. `TITLE_MVL` / `MVL_MATCH` / generic `TITLE_PARSE` can at most make a part "likely"; only catalogue or compatibility-table evidence can make it "fits", and only when the engine matches or every engine of the model year is documented.
- **Number expansion** classifies by the role the number plays on each part (own number / superseded / OE list of an OEM part / aftermarket declaration). It follows one hop through unverified numbers into a collapsed "possible" group, and goes further only through verified references.
- **Candidates** are collected from Postgres as well as the index.

**Why:** Production data (2026-10-27) grades 1.55M fitments "B / VERIFIED". But the largest source is title parsing expanded to every engine of the parsed years, so the grade would overstate precision. All 65k `CatalogPartNumber` rows are unverified (confidence 0.55) and there are no superseded rows, so treating every cross-reference as an equivalent would mislead; treating none would lose sales. `oeNumbers` (on 250k parts) is the main cross-reference graph and mixes formats, so values are split and normalized. The index is known to miss parts with live offers.

**Revisit when:** verified or superseded `CatalogPartNumber` rows arrive (they automatically allow deeper expansion and the superseded group), evidence gains engine-level detail, or a GIN index on *normalized* OE numbers is added (would replace the raw-format `oeNumbers &&` lookup).

## 2026-10-26 — Internal search for Omni Core reuses v1 ranking and reloads offers from Postgres

**Decision:** Omni Core's Parts Search portal gets a separate, key-guarded endpoint
(`/integrations/realtrack/search`, `RealtrackSearchGuard`, `REALTRACK_SEARCH_API_KEY`)
instead of extra flags on the public `/v1/search`. It calls `SearchV1Service.search`
unchanged, then replaces each result's offers with every `SellerOffer` row for that part
(any status, with seller, store, source, SKU, base price and warehouse stock), labelled
`buyerVisible` / `outrankedBySuperior` using the same helpers buyer search uses.

**Why:** The public endpoint is anonymous and shared-cacheable; staff data must never be
one query-flag away from it. Reusing the v1 query keeps internal and public results in
lock-step (same matching, same interpretation), while Postgres is authoritative for offers:
the index only holds buyer-visible offers and drifts (outbox lag, deleted offers). A
separate key from the publish key lets read access be revoked without stopping publishing.

**Revisit when:** buyer search sanitisation (`sanitizeSearchItems`, blanked seller/source
facets) lands on `main` — keep it out of the internal path, or the portal loses its
seller/source facets; or when the portal needs offers that are not attached to an indexed
part (then search Postgres, not only the index).
**Last reviewed:** 2026-09-29
**Last reviewed:** 2026-10-25

## 2026-10-25 — Show the logo through a shared AppShell prop and per-app public assets

**Decision:** `@repo/ui` `AppShell` accepts an optional `logo` node that replaces
the text brand. Each app serves the lockup from its own `public/brand/` folder and
references it with its base path, following the buyer's existing `/buyer/ebay-logo.png`
pattern. The favicon set is copied into each app's `app/` (`icon.svg`, `favicon.ico`,
`apple-icon.png`), so Next.js serves it by file convention.

**Why:** `basePath` applies to `next/image` and `<img>` only when the path includes it,
so bare `/brand/...` URLs return 404 in every app. A `logo` slot keeps the shell
text fallback for accessibility and avoids a logo-specific branch in the shared
package. Copying assets per app keeps each deploy self-contained behind nginx.

**Revisit when:** a fifth app or a second shell tone appears, or when the assets
move to a CDN. Then move the lockup into one shared static origin and drop the
per-app copies.

## 2026-10-25 — Build the brand identity from one scripted geometry source

**Decision:** The PartsBazar360 identity (draft v1.0, the Hex P) is generated by
scripts in `assets/brand/partsbazar360/source/` rather than drawn by hand in a
design tool. One Python module holds the geometry and writes SVG (RGB), PDF and
EPS (CMYK). Raster, favicon and app-icon exports render from those SVGs with the
repo's `sharp`. The brand book inlines the same geometry as `<symbol>` defs.
Wordmarks are outlined from the fonts the buyer app already ships, and the
palette reuses the Tailwind preset tokens.

**Why:** No Illustrator was available, and a scripted source keeps every file
format and size in step. A change to R, the stroke or the wordmark weight
rebuilds all 200 files consistently. Reusing the product's fonts and tokens
keeps the logo and the UI one system.

**Revisit when:** A designer takes the mark into a native vector tool (add an
`.ai` master and treat the scripts as legacy), or the identity is approved and
trademark-cleared and the apps adopt it.

## 2026-10-23 — Renew the storefront TLS certificate from its Docker store

**Decision:** Use a dedicated systemd timer to run the PartsBazar360 Compose
Certbot service for `partsbazar360.com`, then reload the Docker Nginx container.
Keep this job scoped to the storefront certificate so stale unrelated hostnames
cannot block its renewal. The host Certbot timer remains separate because its
default certificate directory is not the directory mounted by this deployment.

**Why:** The storefront certificate expired while the host Certbot timer kept
checking an empty certificate directory. The active certificates and ACME
webroot live under the repository's `certbot/` directory, so renewal must use
the Compose service and reload the Nginx container after issuance.

**Revisit when:** TLS termination moves to a managed certificate service or the
Compose certificate and webroot mounts change; verify both scheduled renewal
and the Nginx reload path after any such migration.

## 2026-10-12 — Serve private inventory images through a scoped internal proxy

**Decision:** Keep the source S3 bucket private. The buyer's existing image
proxy routes only the approved inventory-image bucket and prefix to a small
internal service using the server-side AWS profile; the service validates the
host and key and Nginx caches successful images. Other image hosts keep their
existing path.

**Why:** The listing pages already contain image URLs, but anonymous S3 access
returns 403 while an AWS-signed read succeeds. Making the backup bucket public
would expose a larger storage namespace than this storefront needs.

**Revisit when:** The inventory images move behind a dedicated CDN origin or a
separate public-safe asset bucket with an equivalent least-privilege policy.

## 2026-10-09 — Send order confirmation only after payment succeeds

**Decision:** Do not send buyer or operations order-created notifications when
checkout creates a pending order. Order confirmation notifications are sent
after the payment provider's successful status transition marks the order paid.
Payment-failure, refund, cancellation, and fulfillment updates remain tied to
their own lifecycle events.

**Why:** A created order only indicates that checkout started; the buyer may
still abandon or fail payment. Sending the confirmation after the authoritative
paid transition avoids presenting an unpaid order as completed.

**Revisit when:** A separate, explicitly worded pending-payment reminder is
introduced with retry, suppression, and delivery policies.

## 2026-10-09 — Keep buyer fitment and shipping claims inside verified boundaries

**Decision:** Buyer-confirmed fitment requires A/B evidence at the existing
confidence threshold and an explicit exact-application source allowlist.
MVL/title matching can identify a vehicle but cannot establish that a part fits
it. OE catalog expansion remains advisory until relationship evidence exists.
Unsupported destinations return no automatic charge or delivery window, while
freight above the highest priced rate band and explicitly restricted handling
require a separate quote/review. International rates stop at the EMX sheet's
highest band; UAE flat tiers stop at 25 kg, with no capped floor charge shown.
Buyer search/PDP/cart/order/support responses use safe field projections and
anonymous shipment labels; operational seller data stays server-side.

**Why:** The prior paths could promote vehicle-catalog identity into fitment,
price unsupported shipping with an average, and serialize internal seller or
feed fields through buyer responses. A boundary-level policy prevents those
claims from being reintroduced by browser heuristics or new entity fields.

**Revisit when:** The catalog/fulfillment owners approve versioned exact-fitment
and carrier/restriction profiles. Then replace the current first-wave shipping
guards with reviewed service, origin, dangerous-goods, packaging, quote-expiry
and freight-approval profiles. Existing OpenSearch documents also need a
reviewed reindex before normalized manufacturer/OE matching is effective
across the whole index.

## 2026-10-09 — Bind PDP add intent to each cart line

**Decision:** PDP add and buy-now actions store the selected garage vehicle's
canonical configuration ID on the cart line. An explicit no-vehicle action
stores no configuration. The same offer intended for two vehicles remains on
two lines, while inventory checks aggregate its quantity across all lines.
Desktop and sticky mobile actions share one display policy fed by the current
server fitment result and shipping state; checkout independently revalidates
each line on the server.

**Why:** A single offer line cannot safely represent two different vehicle
decisions. The active garage selection is buyer context, while checkout
validation and order snapshots remain the transaction authority.

**Revisit when:** Search cards add purchase controls or cart review adopts a
shared client display contract; those entry points must preserve the same
intent while continuing to honor server validation.

## 2026-10-09 — Bind checkout approval to each cart line and payment attempt

**Decision:** Every checkout review is a short-lived, one-use server record
bound to the cart/session, current item and fitment evidence, destination,
payment choices, shipping decision and checkout policy version. The buyer
acknowledges only lines the server marks unverified or without an intended
vehicle. The order and its lines keep the accepted decision, intended vehicle,
acknowledgment timestamp, item facts and seller shipment quote; retries and
unpaid-session resumes require a fresh matching review before a payment URL is
returned.

**Why:** A browser checkbox cannot establish fitment or shipping eligibility,
and a stale approval must not authorize a changed cart or payment retry. The
server recomputes decisions before reservations/provider calls, while the
fingerprint lets a saved buyer acknowledgment survive a refresh only when the
new review has identical inputs. Checkout drafts remain untrusted; only the
current server validation can authorize payment.

**Revisit when:** Checkout policy gains reviewed risk tiers or versioned
carrier quote freshness rules, or an audited override is approved. Any such
policy must be included in the validation fingerprint and snapshots.

## 2026-10-01 — Keep admin-generated Stripe Payment Links standalone

**Decision:** The admin console creates fixed-amount Stripe Payment Links for
one completed payment, with an optional reconciliation reference in Stripe
metadata and the audit log. These links do not mutate marketplace orders.

**Why:** The existing order checkout depends on an internal `PaymentIntent`,
idempotent order creation, and webhook metadata to transition an `Order` to
`PAID`. A manually generated link creates a Stripe Checkout Session but has no
internal order or `PaymentIntent` identity to authorize that transition.
Keeping it standalone avoids treating an unrelated Stripe payment as order
fulfillment; staff reconcile it in Stripe.

**Revisit when:** A requirement needs links tied to marketplace orders; then
create them from the order's existing payment attempt and preserve its webhook,
authorization, and idempotency checks.

## 2026-09-29 — Accept RealTrack pushes by queueing them into the existing ingestion pipeline

**Decision:** RealTrack publishes listings to `POST /api/integrations/realtrack/listings`
(shared-secret bearer, `REALTRACK_PUSH_API_KEY`; 503 when unset). The API container validates,
then enqueues a `push-listing` job; the worker runs the same `IngestionProcessor.processListing`
the pull sync uses, under a store-scoped `push:<storeId>:<listingId>` id. Rejected or ineligible
re-pushes deactivate the offer they previously created. `processListing` gained optional
provenance overrides (`qualityTier`, `partSource`, `partType`) and a `push` flag.

**Why:** The HTTP API runs with `RUN_INGESTION_WORKER=0`, so `IngestionProcessor` does not exist
there — queueing is the only way to reuse it without extracting a 500-line method. Reusing it
keeps one set of catalog rules (USD, US Motors, English title, stock, pricing policy, MVL
fitment, search outbox) instead of a second, drifting importer. The `push:` namespace keeps
pushed offers out of the pull sync's tombstone sweep (a sweep that only sees its own feed would
otherwise deactivate every pushed offer) and out of collisions between sellers. The pull path
hard-coded `SALVAGE_OEM`/`OEM`/`USED`; a new aftermarket part pushed through it would have been
sold as used salvage, hence the overrides (defaults unchanged, so the pull path is byte-for-byte
the same). Status is a 7-day Redis key plus the catalog itself, not a new table, so there is no
migration. Pushes bypass `SKIP_OS_INDEX_ON_INGEST` for the legacy index (that flag assumes a bulk
reindex follows; a single push has none, so the part would not be searchable). A re-push replaces the image list
instead of merging it (the pull sync merges), so RealTrack can swap hot-linked photos for S3 WebP copies.
Deployed and verified with one live listing on 2026-09-29.

**Revisit when:** pushes need a synchronous answer (extract the per-listing write into an
always-available service), or volume makes the ingestion queue the bottleneck.

## 2026-09-02 — Gate purchase analytics on authoritative payment state

**Decision:** The API, rather than the confirmation-page URL or browser order
cache, builds the GTM purchase payload. It returns that payload only when both
`Order.status=PAID` and `PaymentIntent.status=SUCCEEDED`. The storefront
pushes it once per backend-generated transaction ID and persists that marker
in localStorage to prevent refresh duplicates. Product, add-to-cart, and
checkout events share the canonical product identity and buyer-facing/charge
currency conversion path.

**Why:** A payment-provider redirect only means the buyer returned to the
site; it does not prove the webhook was valid or the order was settled.
Deriving revenue and item data from the database snapshot prevents cancelled
or failed payments, query-string tampering, stale cart prices, multi-item loss,
and refresh-driven duplicate conversions.

**Revisit when:** purchase dispatch moves to a server-side Measurement
Protocol/outbox flow or the order schema gains a first-class tax total.

## 2026-08-31 — Fan out order lifecycle updates to customer and operations

**Decision:** Persist `SellerOrder.trackingUrl` and route order creation,
payment, cancellation/refund, fulfillment, delivery, and shipment-detail
changes through one `OrderNotificationService`. Customer notifications use
SMSGlobal and SendGrid when the corresponding contact is available; every
event is also emailed to `info@partsbazar360.com`.

**Why:** Order updates were previously split between checkout confirmation and
one admin-only shipment email, so guest buyers and non-shipment state changes
could miss important information. A single post-mutation fan-out keeps contact
fallbacks and provider-failure handling consistent while preserving the
existing compare-and-update and payment-claim duplicate guards.

**Revisit when:** delivery reliability requires a durable notification outbox,
per-channel retry state, or customer notification preferences.

## 2026-08-29 — Add additive public order numbers

**Decision:** New parent orders receive a public `orderNumber` starting at
`PB1110`, incrementing by one per order, with an unpadded numeric suffix that
can grow beyond four digits. A singleton Postgres counter is incremented inside
the same transaction as order creation.

**Why:** Buyers, sellers, operations staff, and notifications need a readable
order reference without exposing UUID fragments. The public number is separate
from `Order.id`, so existing orders, payment-provider references, webhook
callbacks, internal routes, and support relationships remain unchanged.
Historical rows stay nullable and display their existing UUID fallback.

**Revisit when:** Public order-number lookup or a different numbering scope
(for example, per seller or per market) is required.

## 2026-08-26 — Give SEO users an isolated blog-CMS role

**Decision:** Add `SEO_EDITOR` as a staff role. It can authenticate to the
admin portal and use only the blog CMS API and UI; the portal hides all other
navigation and routes the user directly to `/blog/`. The account is
provisioned separately with explicit email/password environment variables so
the regular marketplace seed cannot create a shared default credential.

**Why:** SEO contributors need to publish and maintain buyer education content
without access to orders, support, catalog governance, seller operations, or
bridge controls. Server-side role guards remain authoritative even if a user
manually calls an API route.

**Revisit when:** a broader content-management surface (such as editable
policies or landing pages) is added and needs to be included in this role.

## 2026-08-24 — Keep filter counts and explicit sort order on one eligibility set

**Decision:** The buyer browse path uses one shared staged filter state across
quick filters and the full filter sheet. Source-tag and price refinements are
applied to nested offers, and price sorting uses the same matching offers that
the card displays. Explicit newest and price sorts take precedence over image
availability.

**Why:** A part-level price/source rollup can disagree with the offer shown on
the card when a part has several offers. Separately staged desktop controls can
discard un-applied multi-selections when the buyer moves between surfaces.
Both behaviors make counts and high/low ordering appear anomalous even when the
URL looks valid.

**Revisit when:** the buyer switches from `canonical_parts` to the versioned
search index; re-check the live nested-offer mapping and the final sort
tiebreak field at that cutover.


## 2026-08-17 — Reuse the existing RealTrack reader credentials for the bridge

**Decision:** The bridge falls back to the existing `REALTRACK_API_EMAIL` and
`REALTRACK_API_PASSWORD` values when dedicated `REALTRACK_BRIDGE_*` overrides
are absent. RealTrack remains authoritative for permission checks; a reader-
only account can browse existing data but will fail bridge writes until its
permissions are expanded.

**Why:** The requested deployment already has the RealTrack account configured,
and duplicating the same secret into a second environment variable adds secret
drift without adding capability.

**Revisit when:** the existing account must remain strictly read-only or a
separate least-privilege write account is provisioned.


## 2026-08-24 — Sort tiebreaks must match the live keyword mapping

**Decision:** Browse/fitment sort tiebreakers use the keyword field exposed by
the live `canonical_parts` mapping. Production currently maps `id` as a
top-level keyword, so queries sort by `id`; they must not assume an `id.keyword`
child field.

**Why:** The earlier legacy mapping was observed with `id` as text and an
`id.keyword` child, but the current production mapping has since changed. The
deployed `id.keyword` assumption caused `search_phase_execution_exception` and
made the API return zero results until the field was verified directly.

**Revisit when:** the index is recreated or the QA-02 versioned mapping becomes
the production index; inspect the live mapping before changing the tiebreak.

---

## 2026-08-14 — QA Phase-1 pagination correctness fixes

**Decision:** Four search-pagination defects from [[QA_AUDIT_2026-08-14]]
(QA-01/04/05/06/07) were fixed in one pass:

1. **Relaxed matching applies on every page, not just page 1.** Page 1 used to
   report the relaxed total while page 2+ re-ran the strict query and returned
   `total: 0` ("No matching parts" one click after thousands of related parts).
2. **Beyond-window pages report the true total** via a `size: 0` count (with
   the same relaxation rule) plus a `pageOutOfRange` flag — never a fake `0`.
3. **Every browse/fitment sort ends with an `id` tiebreak** so ties at a page
   boundary cannot swap order across segment merges.
4. **The fitment branch honors `pageSize`** (alias of `limit`), matching the
   browse branch; the UI's 75-per-page ranges now match reality.
5. **`/search` redirects out-of-range pages to the last valid page** instead of
   rendering the zero-result empty state over a query that did match.

**Why:** the audit verified each live (e.g. `q=xyzzy+brake+pad`: page 1 total
7,917 → page 2 total 0; browse-all 107,565 > 100,000 window with page 1,400
claiming an empty catalog). Regression tests lock all five behaviors in
`opensearch.browse-query.spec.ts` (14 passing).

**Revisit when:** cursor/`search_after` pagination replaces offset for deep
pages (QA-04 long-term path), or the QA-02 dual-stack convergence changes
which service owns `/search/parts`.

## 2026-08-14 — Keep DealSEAL routing in the shared nginx deployment

**Decision:** The `dealseal.realtrackapp.com` HTTP and HTTPS virtual hosts live
in the repository's shared nginx configuration. HTTP serves ACME challenges and
redirects other requests to HTTPS; HTTPS proxies to the `dealseal-app:3050`
container on the shared Docker network.

**Why:** Keeping the route in version control prevents a server-only nginx
change from being lost on the next `docker compose` recreate and ensures the
hostname's certificate and upstream behavior are deployed together.

---

## 2026-08-14 — Keep payment-verification shipping free

**Decision:** The fixed hidden payment-verification part is excluded from
chargeable shipping weight. A cart containing only that part gets a zero
shipping quote; mixed carts still calculate shipping from their normal items.

**Why:** The listing exists only to verify live payment rails. Its placeholder
catalog row has no physical package dimensions, so generic shipping estimates
made the 2 AED test charge misleadingly expensive.

**Revisit when:** The payment-verification item is removed or replaced by a
real, physically shippable test product.

## 2026-08-14 — Repair brand-blind MPN redirects in place

**Decision:** The 2026-08-01 MPN-only redirect batch is repaired by removing
redirects with a structured identity conflict (brand namespace, source/type,
or position), restoring mapped offers and brand-scoped part numbers to their
source canonical parts, recording `REPAIR_MPN_DEDUP` audit events, and queuing
both sides for search reindexing. The repair is transaction-scoped per
redirect and remains dry-run by default.

**Why:** Matching only on a normalized number caused different aftermarket
brands and source/condition variants to appear as multiple offers on one
listing. Offer ownership is restored from retained upload candidate IDs or a
unique seller-title match; ambiguous mappings are left untouched for review.
Future exact MPN matching must require the same trusted brand namespace and
must not treat OEM/cross-reference numbers as brand MPNs.

**Revisit when:** The repair report's held-back cases are manually resolved or
the catalog identity model gains a stronger authoritative cross-reference
source.

## 2026-08-14 — Superior enrichment stays local and exports approved deltas

**Decision:** The Superior Auto Parts enrichment workflow is a standalone local
Next.js workspace. Source exports remain immutable; local drafts are stored
separately and only fully validated, explicitly approved listing deltas can be
exported. Existing compatibility is stored in a byte-offset side index and
loaded on demand rather than held in the in-memory catalogue.

**Why:** The workflow must cover all 60,923 active Superior listings and retain
large compatibility sets without risking accidental production writes or
loading a roughly 1 GB compatibility archive into application memory.

**Revisit when:** A production enrichment API supports optimistic concurrency,
audited approvals, image provenance, and structured compatibility upserts. At
that point the CSV handoff may be replaced with a controlled push step.

---

## 2026-08-12 — FEBI image repair uses strict parallel Luna review

**Decision:** Active FEBI image URLs are reviewed through
`apps/api/scripts/rectify-febi-images-luna.mjs` with bounded parallel workers.
Only a HIGH-confidence `WRONG_PART`, `UNRELATED`, `NON_PRODUCT`, or
`PLACEHOLDER` result is removable automatically; uncertain results remain in
place. Writes update both `CanonicalPart.imageUrls` and matching `ProductMedia`
rows in one transaction, enqueue a `SearchOutbox` UPSERT, and preserve a JSONL
backup/report.

**Why:** The FEBI catalog contained a mixture of valid Bilstein product images
and contaminated URLs from unrelated government, news, social, and media sites.
Domain-only filtering would risk deleting legitimate third-party product photos,
while removing only the obvious model-confirmed mismatches protects catalog
coverage and keeps buyer search consistent with Postgres.

**Revisit when:** FEBI imagery is re-imported or the image-evidence provider or
model contract changes.

## 2026-08-12 — Re-review non-approved Superior image proposals by candidate ID

**Decision:** Superior Auto Parts listings whose prior Luna proposal was not
fully approved are re-reviewed by `rectify-febi-images-luna.mjs` through a
deduplicated candidate-ID file. The worker sends the image plus current catalog,
offer, compatibility, and listing metadata to GPT-5.6 Luna, removes only
HIGH-confidence wrong-part/unrelated/non-product/placeholder images, and keeps
uncertain images unchanged. Every committed cleanup updates `ProductMedia` and
`CanonicalPart.imageUrls` transactionally and queues one `SearchOutbox` UPSERT.

**Why:** The first Superior pass produced review and content-updated/image-review
proposals across bounded report windows. Candidate-ID targeting lets the repair
cover exactly those image-bearing, non-approved proposals without re-spending
on already approved listings or silently expanding into unrelated Superior
inventory.

**Revisit when:** a new Superior proposal campaign creates a later report set,
or the image-review gate changes.

## 2026-08-12 — A part-source label in `brand` is not a brand

**Decision:** `isMeaningfulBrand()` rejects values like "Genuine OEM",
"ORIGINAL", "Unbranded", and "N/A" everywhere a brand becomes user- or
URL-visible. See [[SEO_ARCHITECTURE]].

**Why:** Found on production during the SEO deploy: `CanonicalPart.brand` holds
a part-source label on ~7% of the catalog (14,860 "Genuine OEM" + 5,042
"ORIGINAL"). The slug generator trusted the column and produced
`genuine-oem-2019-2023-bmw-x6-front-bumper-51118069942`, and the taxonomy layer
would have published an indexed `/brands/genuine-oem` page. Caught after 7
slugs had been auto-assigned and before the 274k-row backfill — slugs are
frozen once assigned, so these would have been permanent URLs.

**Revisit when:** a new supplier feed lands. Check with
`select brand, count(*) from "CanonicalPart" group by brand order by 2 desc`
and extend `NON_BRAND_LABELS` in `packages/catalog-contracts/src/seo/text.ts`.
The real fix is upstream — brand and part-source should not share a column.

## 2026-08-12 — SEO lives in the domain, and hangs off the search indexer

**Decision:** The whole programmatic SEO system (slugs, URLs, metadata, JSON-LD,
breadcrumbs, indexability, internal links, sitemaps) lives in a pure engine at
`packages/catalog-contracts/src/seo/`, and **slug assignment is triggered from
`SearchIndexerService.indexPart`** rather than from the individual write paths.
See [[SEO_ARCHITECTURE]].

**Why:** A listing enters the catalog through at least six paths (listing form,
CSV/Excel upload, eBay sync, supplier/ERP integrations, seed scripts, direct SQL
+ an outbox row). Hooking each one is a rule a seventh path will silently break.
Every path already funnels through `SearchOutbox` → `indexPart`, so hanging the
SEO lifecycle there means a part cannot become buyer-visible without a canonical
URL, and a future import path inherits it without knowing SEO exists. The engine
is dependency-free (no Prisma, Next, or React) specifically so the API, the
storefront, CLI backfills, and Jest all run the identical code — the API and the
frontend cannot drift about what a canonical or a title is.

**Also decided:**
- Product URLs moved from `/part/<uuid>` to `/parts/<slug>`. The old route is
  kept **permanently** as a one-hop 301 — deleting it would 404 the indexed
  catalog. Slug history points at the *part*, not at the replacing slug, so
  redirect chains are impossible by construction.
- Slugs are assigned once and frozen; a title edit does not move a ranked URL.
  Collisions get a deterministic hash of the part id, not a counter, so a
  re-run of the backfill is idempotent.
- `/search` is now **always `noindex, follow`**. Taxonomy landing pages
  (`/parts/category/…`, `/brands/…`, `/vehicles/…`) are the indexable surfaces;
  indexing both would put two of our own pages on the same query.
- Programmatic pages are gated on inventory thresholds that scale with how many
  URLs the pattern can generate. Below threshold: renders, crawlable,
  `noindex, follow`, out of sitemaps.

**Revisit when:** the catalog approaches ~1M listings (`SEO_SITEMAP_PAGE_SIZE`
and the chunk-boundary cache may need tuning), or if `/buyer` is ever dropped
from the public path — every canonical carries that prefix today.

## 2026-08-12 - Make OE-to-MVL recovery a durable database-backed job

**Decision:** Run compatibility recovery through a resumable Postgres-backed
job with item-level claims, retries, progress counters, and transactional
fitment/evidence writes. Use exact bounded You.com vehicle applications only
as lookup input, then validate every application against the live `MvlVehicle`
table before attaching rows. The runner uses `FOR UPDATE SKIP LOCKED` so a
bounded worker pool can process one job concurrently.

**Why:** The production catalog still has a large unmatched active-listing
queue, and a one-shot script would lose its place during deploys or transient
lookup failures. At implementation time the connected You.com credential was
available to the task lookup layer but not configured in the production
worker, so the job supports both direct Research API mode and an explicit
export/ingest feed boundary without moving credentials into application logs
or database rows. Direct mode is now enabled for the active production job.

**Revisit when:** You.com credentials are provisioned in the production
worker, or the MVL source schema changes.

## 2026-08-12 - Treat fulfillment as an audited seller-order workflow

**Decision:** Keep payment status on the parent `Order`, keep delivery status
on each `SellerOrder`, and expose only validated next-step transitions to the
admin/fulfillment console. Fulfillment writes use a compare-and-update guard,
record an audit event, and send shipment email only when a shipment first
enters `SHIPPED` with tracking information.

**Why:** Multi-seller checkouts can produce separate shipments, so one global
delivery status would be ambiguous. The compare-and-update guard prevents two
operators working from stale screens from silently overwriting each other.

**Decision:** Send the paid-order confirmation asynchronously through both
SendGrid and SMSGlobal when the verified customer has the corresponding
contact channel. Resolve guest contacts from `Customer`/`Order.verifiedPhone`,
and claim payment success before dispatching so replayed provider webhooks do
not duplicate the confirmation.

**Why:** Guest checkout is a first-class purchase path, and notification
failures must not turn a successfully paid order into a failed payment.

## 2026-08-10 - Log redacted SMSGlobal failure bodies

**Decision:** Failed SMSGlobal sends now log the HTTP status, optional provider
request ID, and a response body that has been recursively redacted for OTPs,
phone numbers, destinations, credentials, and authorization fields, with a
4 KB maximum length.
**Why:** Production checkout testing showed repeated HTTP 400 responses, but
the previous log retained only the status code, leaving the SMS provider
without a useful rejection reason. The diagnostic body must remain safe for
application logs because it is external, provider-controlled content.
**Revisit when:** the provider changes its error schema or centralized log
retention/access controls are introduced.

## 2026-08-10 - Use SMSGlobal as the temporary approved OTP origin

**Decision:** Production checkout uses `SMSGlobal` as the SMS origin while the
branded `PartsBazar` sender ID is awaiting provider approval.
**Why:** SMSGlobal confirmed that the API key was reaching the provider, but
the live request was rejected with HTTP 400 because `PartsBazar` was not yet an
approved sender ID. The provider supplied `SMSGlobal` as an active test origin.
**Revisit when:** `PartsBazar` is approved and verified for the target delivery
region.

## 2026-08-10 - GEN catalog enhancement uses evidence-only enrichment

**Decision:** Active `GEN` listings are enhanced by `apps/api/scripts/enhance-gen-listings.mjs`
with GPT-5.6 Luna content, exact brand/MPN image evidence, and MVL verification only from
existing compatibility rows. `apps/api/scripts/reindex-gen-enhanced.mjs` then refreshes the
buyer-search index for that campaign.

**Why:** The catalog needed consistent SEO titles, descriptions, and item specifics, but generic
part names are not sufficient evidence for vehicle fitment or OEM claims. The worker therefore
preserves factual uncertainty and leaves unverified fitment unclaimed. During the production
refresh, an OpenSearch flood-stage disk block was cleared after removing only a rebuildable
Next.js fetch cache; the targeted refresh then completed for all 1,771 active GEN parts.

**Revisit when:** the image evidence provider or the MVL source changes, or the GEN catalog is
re-imported and needs a new campaign version.

## 2026-08-10 - Tavily image enrichment is evidence-first and cluster-targeted

**Decision:** `apps/api/scripts/tavily-image-superior-listings.mjs` enriches only
active `Superior Auto Parts` listings with no image. Tavily image candidates must
carry exact brand + MPN evidence, pass image-content validation, avoid placeholder
or non-product imagery, and survive product-type and conflicting-code checks.
Existing images are never replaced. The worker supports a brand filter so high-
probability clusters can be measured and processed independently; `FEBI` was
selected first after its 100% MPN coverage and a 66-68% clean-match yield in
production pilots.

**Why:** Search results sometimes repeated the requested MPN while returning a
different component, technical drawing, or a URL containing another part code.
Conservative rejection keeps ambiguous listings image-free and prevents weak
images from going live. Search is refreshed from Postgres after writes because
buyer search reads OpenSearch.

Running log of non-obvious decisions, workarounds, and their reasons. Newest first. Add an entry whenever a change is driven by something that isn't obvious from the code alone (a past incident, an external constraint, a workaround for a broken dependency).

Format:
```
## YYYY-MM-DD — Short title
**Decision:** what was decided/done.
**Why:** the constraint or incident that drove it.
**Revisit when:** condition under which this should be reconsidered (optional).
```

---

## 2026-08-17 — Use an explicit, dry-run-first RealTrack listing bridge

**Decision:** PartsBazar360 owns the admin-facing selection and pricing step
through `realtrack-bridge`; it creates or updates RealTrack listing records by
deterministic SKU and delegates optional eBay publishing to RealTrack's
existing publisher. The bridge uses `SellerOffer.sellerBasePrice` as cost,
falls back to `price`, requires an explicit source currency, skips costs below
$5, and defaults live transfer to an explicit opt-in from the admin screen.

**Why:** RealTrack already has the authoritative listing/eBay workflow and
seller OAuth state, while PartsBazar owns the source offers. Keeping the
boundary at RealTrack's existing API avoids duplicating eBay publishing logic
or storing seller OAuth tokens in PartsBazar. Currency matching and dry-run
defaults prevent an AED/ USD mix-up or accidental bulk publish.

**Revisit when:** the bridge needs a versioned RealTrack bulk-write endpoint or
the source-of-truth ownership moves away from RealTrack.

## 2026-08-18 — Convert bridge costs to USD and preserve listing detail

**Decision:** The RealTrack bridge converts each offer's actual source currency
to USD before applying its pricing bands and always sends USD output. It uses a
configured direct `REALTRACK_BRIDGE_FX_RATES` map when supplied, otherwise the
open-access ExchangeRate-API USD table with an in-process cache. Offers without
an available rate are skipped. The bridge also sends the complete stored image
gallery, item details, compatibility JSON, and all relational fitment rows.

**Why:** RealTrack listings must be priced consistently in USD, while silently
dropping source-currency offers or losing fitment and gallery data creates
incorrect or incomplete destination listings. The bridge therefore sends all
source detail, uses the accepted `itemPhotoUrl` gallery field, and normalizes
compatibility for RealTrack's publish contract.

**Revisit when:** RealTrack publishes a typed listing contract for compatibility,
images, or FX conversion that should replace the bridge's compatibility fields
or provider configuration.

## 2026-08-18 — Persist bridge galleries and fitments in RealTrack's catalog

**Decision:** The RealTrack `/listings` create contract accepts the bridge's
`imageUrls`, `fitmentData`, and `fitmentRows` fields. Listing creation upserts
the SKU-linked `catalog_products` row, preserving the full gallery and raw
fitment rows for the existing eBay publisher; eBay publish still receives the
normalized `compatibility.compatibleProducts` payload.

**Why:** The listing-record table mirrors eBay File Exchange columns and has no
JSON columns for structured compatibility. Sending those fields only on the
PartsBazar side could not make them durable. Reusing the existing catalog
product as the canonical store fixes transfer-only drafts without a migration
or a second bridge write.

**Revisit when:** RealTrack publishes a versioned bulk-write contract or moves
gallery/fitment ownership to a different entity.

## 2026-08-18 — Queue filtered bridge transfers and select across pages

**Decision:** The RealTrack bridge treats pagination as a browsing concern, not
the selection boundary. The admin page can send the active filters with
`selectAll: true` and a maximum of 5,000 offers; the API resolves that filtered
set from Postgres and loads the full canonical media/fitment graph before
transferring. Live writes run through a single-concurrency BullMQ worker. The
client paces requests and retries HTTP 429 responses using `Retry-After` plus
bounded exponential backoff, while the admin page polls the job status.

**Why:** Selecting only visible row IDs silently omitted filtered results such
as a complete brand catalog, and keeping thousands of remote writes inside one
HTTP request would make the operation vulnerable to proxy timeouts. Serial,
rate-aware background work lets the user start a 5,000-item transfer while
preserving the existing deterministic listing payload, including all images,
compatibility JSON, and relational fitment rows.

**Revisit when:** RealTrack provides a documented bulk-write endpoint or a
published request quota that supports a faster safe concurrency level.

## 2026-08-18 — Mirror bridge media into RealTrack S3 and render compatibility rows

**Decision:** Destination media repair resolves PartsFinder article pages to
actual image URLs, uploads them through RealTrack's existing S3 mirroring
service, and updates both catalog and listing gallery references. The full
catalog detail page renders the durable `fitmentRows` payload, falling back to
`fitmentData` for older records; the inventory modal uses the same fallback.

**Why:** The migration preserved image and fitment fields, but PartsFinder URLs
were HTML article pages rather than image files, and the full detail page had no
compatibility-row section. The repair must use the established S3 path and must
not replace a gallery with a partial result when the source returns HTTP 429.

**Revisit when:** The source provides a stable image API or RealTrack exposes a
first-class catalog media import endpoint with equivalent S3 and variant
processing guarantees.

## 2026-08-10 — Product image deduplication, SVG filtering, and description HTML entity decoding

**Decision:** Three related PDP quality fixes applied across the API and buyer marketplace:

1. **Image deduplication** — `search.controller.ts:getPart`, `search-document.builder.ts`,
   `buyer-visible-offers.util.ts`, and `ImageGallery.tsx` now normalize image URLs by stripping
   query parameters (e.g. eBay `?set_id=8800005007` tracking duplicates) and canonicalising eBay
   size tokens (`s-l500` → `s-l1600`, `$_1` → `$_57`) before deduplicating. This prevents the
   same photo from appearing multiple times in the gallery.

2. **SVG filtering** — Seller-provided `imageUrls` are filtered to drop `.svg` entries at every
   layer: index time (`search-document.builder.ts`), read time (`buyer-visible-offers.util.ts`),
   PDP API (`search.controller.ts`), and defensively in the frontend (`ImageGallery.tsx`,
   `PartImage.tsx`). SVGs are not valid product photos and were leaking into listings from
   malformed scrape data.

3. **Description HTML entity decoding** — `sanitizeProductHtml` now decodes common HTML entities
   (`&lt;`, `&gt;`, `&quot;`, `&#39;`, `&nbsp;`, numeric entities) before returning. Seller
   descriptions stored with encoded tags were rendering as raw text (e.g. literal `<p>Hello</p>`)
   instead of formatted HTML.

**Why:** Production PDPs (example: part `0a4583af-44cd-44bc-a459-4cd17f2df80d`) showed raw HTML
in the description and repeated the same eBay image 6× because `$_1.JPG` and
`$_1.JPG?set_id=8800005007` were treated as distinct URLs. The old `normalizeUrl` only handled
`s-l\d+` patterns and ignored query params entirely.

**Revisit when:** never — the normalisation rules are conservative (strip query params for dedup
only, keep original URLs for display) and the SVG filter is a data-quality guard.

---

## 2026-08-07 — Checkout verification is transaction identity, not login

**Last reviewed:** 2026-08-07

Running log of non-obvious decisions, workarounds, and their reasons. Newest first. Add an entry whenever a change is driven by something that isn't obvious from the code alone (a past incident, an external constraint, a workaround for a broken dependency).

Format:
```
## YYYY-MM-DD — Short title
**Decision:** what was decided/done.
**Why:** the constraint or incident that drove it.
**Revisit when:** condition under which this should be reconsidered (optional).
```

---

## 2026-08-07 — Checkout verification is transaction identity, not login

**Decision:** Checkout resolves a dedicated `Customer` from an OTP-verified
E.164 phone and issues a cart-bound checkout token. It does not issue a normal
account token or require a password. Orders attach to the customer whether the
linked `User` account exists, is logged out, or is created after payment.

**Why:** Conflating OTP verification with login interrupted existing customers,
leaked account existence, created bare authentication rows before ownership was
proven, and made guest history unreliable. Purchase completion must take
priority while account data remains protected.

**Compatibility:** Legacy `buyerId`, `PaymentIntent`, email/password login,
shipping lead times, freight gating, fitment confirmation, and returns policy
remain intact during rollout. See [[CHECKOUT_GUEST_FIRST]].

---

## 2026-08-07 — Search outbox wired into real write paths (uploads, inventory, ingestion)
**Decision:** `merchant/uploads.service.ts`, `merchant/inventory.controller.ts`, and the three
indexing call sites in `ingestion/ingestion.processor.ts` now call `SearchOutboxService.enqueue()`
in addition to their existing synchronous `OpenSearchService.indexPart()` calls. The legacy
(buyer-facing, `/search/parts`) index is untouched — same synchronous best-effort call as before.
This only gives the v2 outbox/index (`SearchIndexerService`, not yet promoted to the buyer-facing
alias) real producers, so it stays current instead of drifting stale until the next full CLI
reindex. `uploads.service.ts` also had its old create-PENDING-then-immediately-force-DONE block
removed — that was the literal RC-7 bug the outbox was built to fix (see
`search-outbox.service.ts`'s file header): it faked completion without ever calling the real
indexer.
**Why:** `docs/SEARCH_PHASE2_RESULTS.md` (§5, 2026-08-01) had explicitly deferred this wiring until
alias promotion, on the grounds that the worker wasn't yet running the outbox runner. That's no
longer true — `SearchOutboxRunner` is built, unit-tested (14 passing tests), and runs by default in
any worker process with `RUN_INGESTION_WORKER=1` (every deployed worker container). Queuing rows
now is safe because they're actually drained, not orphaned.
**Revisit when:** the `parts_search` alias is promoted — at that point the legacy
`OpenSearchService.indexPart()` calls become dead code and should be removed from all four sites.

## 2026-08-07 — Shipping lead-time falls back to a conservative estimate, not null
**Decision:** `checkout/shipping.service.ts`'s `quoteSellerShipping` now returns
`AVERAGE_LEAD_TIME` ("08 to 14 Business Days" — the widest window on the EMX sheet) instead of
`leadTime: null` for destinations with no EMX rate-sheet row, mirroring how `amount` already falls
back to `averageRates` for the same countries.
**Why:** Looked like a `COUNTRY_ALIASES` coverage gap at first (~30 dropdown countries unmatched),
but diffing `SHIPPING_COUNTRIES` against `EMX_RATE_SHEET` showed `COUNTRY_ALIASES` already covers
every real naming mismatch (9 entries) — the remaining unmatched countries (Kosovo, Libya, Syria,
Monaco, Vatican City, etc.) simply have no row in the sheet at all, so no alias could fix them. The
actual inconsistency was that price got an average fallback but lead time silently got none, so
"Est. delivery" just vanished for those destinations even though a price was quoted.
**Revisit when:** EMX adds coverage for any of the currently-absent countries — remove them from
this reasoning, no code change needed (they'll just start matching `rowsByCountry`).

---

## 2026-08-07 — SMS OTP provider switched from Twilio to SMSGlobal
**Decision:** Checkout ([[apps/buyer-marketplace]] + [[apps/api]] `auth`/`sms` modules) sends phone OTP via the SMSGlobal REST API (`SMSGLOBAL_API_KEY`/`SMSGLOBAL_API_SECRET`/`SMSGLOBAL_SENDER_ID`) instead of Twilio Verify, and defaults back to SMS as the checkout verification channel (email remains the fallback).
**Why:** Twilio's account was stuck on a trial-only SMS restriction (see the superseded 2026-08-06 entry below). SMSGlobal is a plain send API rather than a hosted verify service, so OTP code generation/storage/expiry now lives in `AuthService.sendPhoneOtp`/`verifyPhoneOtp` (reusing the `otpCode`/`otpExpiry` `User` columns), mirroring the email OTP flow instead of delegating to the provider.
**Revisit when:** N/A unless SMSGlobal delivery becomes unreliable, in which case flip `SMS_CHANNEL_ENABLED` in `checkout/page.tsx` back to `false`.

## 2026-08-06 — Checkout defaults to email OTP, not SMS *(superseded 2026-08-07)*
**Decision:** Checkout ([[apps/buyer-marketplace]] + [[apps/api]] `auth`/`sms` modules) defaults to email OTP for verification.
**Why:** Twilio SMS delivery is currently down/unreliable.
**Revisit when:** Twilio SMS is confirmed stable again — re-enable SMS as an option rather than leaving email as the sole path.

## Local dev runs against the deployed stack, not Docker
**Decision:** Frontends are run locally against the already-deployed backend stack rather than a full local Docker Compose setup.
**Why:** Faster iteration; avoids running the full stack locally. Two gotchas that came out of this: the image proxy can't accept encoded URLs, and Turbopack has a cache gotcha that can serve stale output — see Claude's memory (`dev-workflow-no-docker.md`) for specifics before debugging "it's not updating" issues.

## Deploys must go through `update.sh`, not bare `docker compose up --build`
**Decision:** Always deploy via `update.sh`.
**Why:** A bare `docker compose up --build` skips the nginx reload step, which 404s the buyer site even though the containers look healthy.

## Long-running jobs need a standalone container, not `docker exec`
**Decision:** Run long jobs (e.g. reindex) via `docker run` on the app network, not `docker exec` into an existing container.
**Why:** `docker exec` jobs get killed if the container is recreated mid-job (e.g. by a deploy), silently losing progress.

## 2026-08-12 — PostgreSQL needs explicit shared memory for concurrent workloads
**Decision:** The Compose Postgres service uses `shm_size: 1gb`.
**Why:** The deployed container inherited Docker's 64 MiB `/dev/shm` default. Under
concurrent checkout and worker queries, PostgreSQL could not resize transient shared
memory segments and returned `No space left on device` despite the host having ample
disk space. This interrupted API requests, including payment processing.
**Revisit when:** Container resource limits or query/worker concurrency changes materially.

---

*(These four entries were backfilled from Claude's memory store and recent commit history when this log was created. Keep adding to it going forward — don't let it go stale.)*
## 2026-08-14 — Bound OpenSearch memory and restart it automatically

**Decision:** Set OpenSearch's JVM heap to 512 MiB and add `restart: unless-stopped` in the shared Compose deployment.

**Why:** On 2026-08-14 the production OpenSearch container was OOM-killed (exit 137), leaving the API container technically healthy while search requests returned Nginx 502/504 errors. The smaller heap keeps the single EC2 host within its memory budget, and the restart policy restores the search dependency after a transient process failure.

## 2026-08-18 — Use a validated server-side bundle for large RealTrack imports

**Decision:** Large filtered RealTrack imports may use a two-stage migration bundle: PartsBazar exports the selected offers and canonical DTOs, then a destination-side CLI applies each DTO through RealTrack's existing `ListingsService.create` transaction rather than through the throttled HTTP endpoint.

**Why:** The bridge's 5,000-item selection and USD pricing rules already produce the required business payload, but RealTrack's generic `/listings` route limits requests to 1,000 per hour. A raw SQL copy would bypass catalog-product upserts, revisions, triggers, and validation. The destination runner therefore validates ACTIVE status, available inventory, USD conversion, tiered pricing, images, and fitment counts before calling the existing transaction. It is dry-run by default, requires `--commit`, and records source-to-target mappings idempotently by SKU.

**Revisit when:** RealTrack provides a first-class bulk import endpoint with equivalent transactional and audit guarantees; then the migration CLI can become a compatibility fallback.

## 2026-08-28 — Temporarily bypass guest checkout OTP behind an explicit flag

**Decision:** `CHECKOUT_OTP_BYPASS` defaults to `0`. When set to `1`, the
buyer checkout hides the SMS challenge and the API permits the checkout
session to establish its normal customer identity without requiring an OTP.
The checkout token is still issued silently for post-order access.

**Why:** SMS delivery is temporarily unavailable, but checkout still needs
phone normalization, active cart/session checks, stable customer identity, and
idempotent order creation. The flag is intentionally explicit and deploy-time
configurable so restoring the phone-verification boundary is a one-variable
rollback followed by a container rebuild.

**Revisit when:** SMS delivery is operational again; reset the flag to `0` and
remove this temporary exception.

## 2026-08-29 — Accept arbitrary-country phone values during OTP bypass

**Decision:** When CHECKOUT_OTP_BYPASS=1, buyer checkout skips libphonenumber
country/length validation and sends the selected-country or full international
phone value to the API. The API only performs format-preserving compaction,
then records the value in the checkout session, customer identity, and
Order.verifiedPhone. Strict normalization remains in account authentication and
normal OTP flows.

**Why:** OTP delivery is bypassed operationally, and rejecting numbers that are
valid outside the previous default/metadata path prevents checkout from
recording usable customer contact data. Keeping the permissive formatter
checkout-only avoids weakening password login or other authentication paths.

**Revisit when:** OTP delivery is restored; reset the bypass flag and decide
whether stored non-E.164 checkout contacts should be reconciled before being
used by strict account-authentication flows.

## 2026-08-20 — Vehicle configurations get a display-identity unique index (QA-03)

**Decision:** The canonical identity of a `VehicleConfiguration` is its generation plus the five buyer-visible display fields (`trim`, `engine`, `transmission`, `drivetrain`, `fuel`), compared case-insensitively with NULL/'' normalization. `market` and `epid` are provenance, not identity. Enforced by the `VehicleConfiguration_display_identity_key` expression index; all creation goes through `resolveVehicleConfiguration` (`vehicle-config-identity.util.ts`), which turns a lost create race (P2002) into "return the winner's row".

**Why:** Three creation sites (merchant uploads, ingestion processor, MVL fitment service) each did findFirst-then-create with no unique constraint. Under the parallel MVL workers that raced: 66 generations had ≥2 all-NULL-trim configs, and fitments split across the twins — one live Corolla generation returned 52 vs 162 vs 165 parts depending on which duplicate row the picker resolved. The MVL site additionally matched only `(generationId, market)`, collapsing every trim of a generation onto one row.

**Run order matters:** (1) `node scripts/dedupe-vehicle-configs.mjs` then `APPLY=1` (dry-run default; merges each duplicate group into the config with the most fitments, re-points `UserVehicle`, re-points or evidence-merges `Fitment` rows, writes AuditEvents and SearchOutbox reindex rows), (2) `prisma migrate deploy` for the unique index — it fails while duplicates remain, (3) deploy the API/worker with the resolver. The resolver degrades gracefully pre-migration, so code-first is safe but index-last is not.

**Revisit when:** MVL ingestion starts writing trim/engine consistently — the dedupe report's `droppedEpids` entries show which provenance links were sacrificed and could be re-attached as aliases.

## 2026-10-01 — Keep admin-generated Stripe Payment Links standalone

**Decision:** The admin console creates fixed-amount Stripe Payment Links for
one completed payment, with an optional reconciliation reference in Stripe
metadata and the audit log. These links do not mutate marketplace orders.

**Why:** The existing order checkout depends on an internal `PaymentIntent`,
idempotent order creation, and webhook metadata to transition an `Order` to
`PAID`. A manually generated link creates a Stripe Checkout Session but has no
internal order or `PaymentIntent` identity to authorize that transition.
Keeping it standalone avoids treating an unrelated Stripe payment as order
fulfillment; staff reconcile it in Stripe.

**Revisit when:** A requirement needs links tied to marketplace orders; then
create them from the order's existing payment attempt and preserve its webhook,
authorization, and idempotency checks.

## 2026-12-09 — Repair Superior prices from the 2026-12-06 feed update; hide loss-making copies

**Decision:** 45,743 `SellerOffer` rows were changed on prod in one transaction:
- **Restore (27,507 Superior offers):** the 2026-12-06 update matched Superior's eBay JSON feeds (`BST.json`, `TNRU.json`, `YNTD.json`) to offers by seller SKU. SKUs are reused across items, so these offers got the price, stock, status and seller title of a different item (a fuel pump got a wheel bearing's data, a suspension arm got a Schneider Electric PLC's). They were set back to their pre-update price, stock, status and seller title from `superior_before.csv`.
- **Convert (18,150 Superior offers):** the correctly matched offers, plus the 3,215 `DIRECT-20261206` offers, held the raw eBay price in USD, EUR, GBP or AUD in an AED field. Each price was multiplied by the rate for its eBay site, read from the record's category tree (USD 3.6725, EUR 3.98, GBP 4.65, AUD 2.40). The tree tells the site apart: `eBay Motors` = US, `Auto & Motorrad`/`Auto e moto` = DE/IT, `Vehicle Parts & Accessories:Car Parts…` = UK, `…:Car & Truck Parts…` = AU.
- **Off sale (783 Superior offers):** any Superior offer whose price would still be under 5 AED was set `INACTIVE`, because those prices are below cost.
- **Off sale (3 BLK/SAL engines):** the cheaper copies of the Bentley Bentayga engine (5,876 AED against 36,644 AED for other copies) and an Audi TT 3.2 long block (5,508 AED against 12,449–17,533 AED) were set `INACTIVE`.

Each update ran only where the offer's price was still the value seen on 2026-12-09. SearchOutbox rows carry `reason = price-fix-2026-12-09`. The legacy `canonical_parts` index got the Superior-scoped upsert-only reindex. The 1,031 parts left with no active offer had their PDP caches purged through `/buyer/api/revalidate/`.

**Why:** the update undersold matched Superior stock at about a quarter of its price, and gave about 25,000 offers another item's price and stock.

**Undo:** the backup is `/home/ubuntu/backups/price-fix-20261209/offers_before.csv` on the prod host (id, tag, price, status, seller title, updatedAt, inventory quantities). The files that were applied are `price_fix_apply.csv` and `price_fix.sql` in the same folder. The build scripts are in `tmp/listing-audit-2026-12-09/price-fix/`.

**Revisit when:** someone imports a Superior feed again. Match on SKU **and** part number or title, never on SKU alone. Convert by eBay site currency. Blackline/Salvage/STX prices still mirror eBay through RealTrack, so the $93.99 placeholders and the other ~4,100 duplicate copies more than 2× apart in price must be fixed on eBay or RealTrack. A later pull sync may set the 3 hidden engine offers `ACTIVE` again if their eBay listings change.

## 2026-12-10 — Remove images, OE numbers, brands and fitment copied from the wrong item on 2026-12-06

**Decision:** on 2026-12-06 the Superior gap-fill (`enrich_gap.cjs`) filled empty fields on 32,104 parts from feed records matched by SKU only. On prod, 13,767 of those parts had the copied value emptied again, because the record that supplied it is a different item:
- `imageUrls`: 12,214 parts
- `oeNumbers`: 3,244 parts
- `brand`: 329 parts
- fitment: 1,006 parts, 5,666 `TITLE_MVL` rows created 2026-12-06, plus their evidence rows

How it was decided: the fill's own selection logic was replayed read-only with the app's helpers, to find the record that supplied each field. That record's title was then compared with the part's title, by part number, maker, pack size, foreign item (Schneider Electric, Bobcat and so on) and near-identical wording. In a 40-part sample about 38 were plainly another item. Values that came from a matching record were kept: 4,160 image sets, 2,241 OE lists and 607 fitment parts. These fields were empty before 2026-12-06, so emptying them returns each part to its prior state. The image update only ran where the part's first image was still the copied one. SearchOutbox `reason = gap-fill-mismatch-fix-2026-12-10`. The legacy `canonical_parts` index got the Superior-scoped upsert reindex, and all 13,767 PDP caches were purged.

**Why:** product pages showed another item's photo (a Touareg control arm showed a Metzger A/C pressure line), and fitment claimed vehicles the part does not fit.

**Undo:** the backups are in `/home/ubuntu/backups/image-fix-20261210/` on the prod host: `gap_parts_before.csv` (id, imageUrls, oeNumbers, brand), `gap_fitment_before.csv` and `gap_fitment_evidence_before.csv`. The applied files are `gap_fix.csv` and `gap_fix.sql`.

**Revisit when:** someone sources images or fitment for these parts again. 12,214 of them now have no photo. Fill them only from a source matched on part number, not SKU.

## 2026-12-10 — Hide listings with no photo; sync Blackline/Salvage prices to live eBay

**Decision (no photo):** at the user's request, 20,466 active offers whose part has no image (`imageUrls` empty and no `ProductMedia` image) were set `INACTIVE`. All were Superior: TNRU 8,683, YNTD 7,823, PSRC 2,233, GEN 1,301, BST 426. 19,796 parts are left with no active offer. Those parts, and the 1,031 parts hidden in the 2026-12-09 price fix, were bulk-deleted from the legacy `canonical_parts` index. The upsert-only reindex never removes documents. After that, the legacy index holds exactly the 109,911 parts that are on sale. SearchOutbox `reason = hide-no-photo-2026-12-10` (the worker deletes their `canonical_parts_v3` docs), and their PDP caches were purged. The list and backup is `/home/ubuntu/backups/hide-no-photo-20261210/no_photo_listings.csv` on the prod host, also copied to `tmp/listing-audit-2026-12-09/no_photo_listings_hidden_2026-12-10.csv`. To re-list an offer, set it `ACTIVE` once it has a photo and reindex.

**Decision (eBay prices):** BLK/SAL offers were compared, read-only, with RealTrack's live `ebay_published_listings`. Pull offers were matched on `sourceKey` = listing id, push offers on eBay item id. 54,292 of 80,777 matched; STX and 17,484 SAL offers have no RealTrack row. 9,725 active offers were set to the live eBay price. 7,855 of them were plain price drift, mostly about +5%. 1,870 were eBay Motors US listings priced in GBP, EUR or AUD that PartsBazar had labelled USD; they were converted to USD at the `currency.util` rates (GBP 1.266, EUR 1.084, AUD 0.654). Each update ran only where the price was still the value read. 33 moves larger than 2× either way were held for review in `tmp/listing-audit-2026-12-09/blk_sal_price_moves_for_review.csv`. Backup: `/home/ubuntu/backups/ebay-price-sync-20261210/mirror_offers_before.csv`. SearchOutbox `reason = ebay-price-sync-2026-12-10`.

**Findings left as they are:** the $93.99 "placeholder" is the real eBay price on 13,221 of 13,276 matched listings, so PartsBazar mirrors eBay correctly and any repricing has to happen on eBay. 2,186 of the 2,544 duplicate copies more than 2× apart in price carry the same prices on eBay. Of the 3,234 offers that are ended or out of stock on eBay US, 3,068 are the 2026-12-07 re-listings for stock on other eBay sites, and 166 are not.

**Revisit when:** the pull ingestion (`ingestion.processor.ts`) still stores `listing.price` as USD (`MARKETPLACE_CURRENCY`) whatever the listing's currency, so the 1,870 converted offers revert when their eBay listings next sync. It should convert by the listing currency, or skip non-USD listings the way the push path does (`realtrack-publish.validation.ts`).

## 2026-12-10 — RealTrack pull converts listing prices to USD by the listing's currency

**Decision:** `IngestionProcessor.processListing` now prices offers from `listingPriceUsd(listing)`, which converts `listing.price` from `listing.currency` (GBP, EUR, AUD or CAD) to USD at the `FX_TO_AED` rates. AUD 2.40 and CAD 2.65 were added to that table. A listing in a currency with no rate is skipped and its offer deactivated.

**Why:** before this change, eBay Motors US listings priced in GBP, EUR or AUD were stored as USD with the bare number. On 2026-12-10, 1,870 BLK/SAL offers carried that error, for example a £320.89 part sold as $320.89. They were corrected by a one-off sync, and this change stops the next pull from undoing it.

**Revisit when:** live FX rates are introduced. The table holds fixed approximations.

## 2026-12-27 — Restrict what the open image proxy may fetch

**Decision:** `/img-proxy/` accepts only GET and HEAD, public host names and
ports 80/443; it forwards no cookies or authorization and sandboxes responses.

**Why:** it fetched any address given, including OpenSearch (security disabled)
on the internal network. A list of allowed image hosts would be tighter, but
listings use several hundred.

**Revisit when:** all external images pass through a service that checks the
resolved address and the content type, and OpenSearch has authentication.

## 2026-12-27 — Serve every listing-photo folder of the private S3 bucket through the image proxy

**Decision:** `private-image-proxy` and nginx serve the folders of
`solarrisebackupbucket-530142863136` holding photos that live listings
reference, image files only,
and read URLs naming the former bucket `solarrisebackupbucket` from the current
one. The folder list and what it exposes are in [[apps/private-image-proxy]].
The bucket itself stays private.

**Why:** Only `mhn/catalog-images/inventory/` was routed, so covers in the other
folders were fetched anonymously and refused (403), and former-name URLs
returned 404. `mhn/temp/` stays private: the files listings name there no longer
exist. An exact list of referenced keys would be narrower still, but
every new import would have to update it before its photos appeared.

**Revisit when:** a new folder starts appearing in listing URLs, non-listing
images are put under one of these folders, or photos move to a public CDN.

## 2026-12-27 — Put Postgres, Redis and OpenSearch on their own network

**Decision:** The data services join only `data-network`; `api` and `worker`
join both. See [[DATA_NETWORK]].

**Why:** one network held everything, so the open image proxy could reach
OpenSearch, which has no password.

**Revisit when:** OpenSearch gets authentication, or another service needs the
data directly.
