/**
 * Buying guides that ship with the storefront.
 *
 * Each answers one question a buyer asks before ordering and links to the
 * parts it talks about. They use the blog's own line format ("## " headings,
 * "- " lists, "[label](/path)" links), so they render with the same component
 * as a post written in the admin console.
 *
 * A post published in the admin console under the same address replaces the
 * guide here, so staff can rewrite any of them without a deploy.
 *
 * What a guide may say: how our listings work, what our pages show, and what
 * is true of car parts in general. It never promises that a part fits,
 * quotes a delivery time or price, or names a fault a model is "known" for.
 * The policy pages hold the terms; a guide links to them.
 */

import type { BlogPost } from "@/lib/content";

type Guide = Pick<BlogPost, "slug" | "title" | "excerpt" | "content"> & {
  /** Category groups whose pages point to this guide. */
  groups?: string[];
};

const GUIDES: Guide[] = [
  {
    slug: "new-used-or-aftermarket-parts",
    title: "New, used or aftermarket: which part to buy",
    excerpt: "What each kind of part is, how we label it, and when each one makes sense.",
    content: `Every listing says which kind of part it is, on the card and beside the price. There are three kinds.

## Used genuine parts
A used genuine part was made for the vehicle maker and has been taken off a vehicle. Most of our range is this kind. The photos show the actual part, or the vehicle it came from, so look at them closely.

Used is the usual choice for parts that do not wear out in normal use: trim, panels, glass, switches, modules, lamps, seats and brackets. It is often the only way to find a part the maker no longer supplies.

[See used parts](/search?condition=USED)

## New aftermarket parts
A new aftermarket part is made by a parts brand, such as FEBEST, FEBI BILSTEIN or LEMFORDER, to replace the original. It has not been fitted before.

New is the usual choice for parts that wear: brake pads and discs, filters, bushings, links, mounts and belts. A used wear part has already spent part of its life.

[See new aftermarket parts](/search?condition=NEW&partType=AFTERMARKET)

## New genuine parts
A new genuine part is sold under the vehicle maker's own brand and has not been fitted. We hold fewer of these.

[See new genuine parts](/search?condition=NEW&partType=GENUINE_OEM)

## How to choose
- For a part that wears, start with new.
- For trim, body, interior and electronics, used genuine is usually the closest match to what the car left the factory with.
- Compare the part number on the listing with the number on your old part, whichever kind you choose. [How to read a part number](/blog/how-to-read-a-part-number)
- The All, New and Used choice at the top of the site keeps your preference as you browse.

Returns are the same for all three kinds. [Returns policy](/return-policy)`,
  },
  {
    slug: "how-to-check-a-part-fits",
    title: "How to check that a part fits your car",
    excerpt: "Three checks, in order of how much they prove, and what to send us if you are unsure.",
    groups: ["Body", "Interior", "Electrical", "Lighting"],
    content: `A part can look right and still be wrong: makers change parts within a model, between engines and between left-hand and right-hand drive. These checks are listed with the strongest first.

## 1. Match the part number
The number on your old part is the best evidence there is. Find it on the part, then search for it. You do not need to type the spaces or dashes.

If the number on a listing is the same as the number on your part, it is the same part. If the last letters differ, the maker may have revised it. Ask us before you order.

[How to read a part number](/blog/how-to-read-a-part-number)

## 2. Compare the photos
For a used part the photos show the part you will receive. Compare the shape, the mounting points and above all the connectors: count the pins and look at the key of the plug. A module with a different plug will not connect.

## 3. Use your vehicle as a filter
Save your car in [your garage](/garage) and you can narrow any list to parts listed for it. Treat this as a way to shorten the list. The listed vehicles come from the seller's records and they are not a promise that the part fits your exact car, so still check the number.

## If you are unsure
Send us the part number, or a photo of the old part, with your chassis number (VIN). We check it against the listing and reply before you pay. Every part page has a link to send your chassis number on WhatsApp.

[Ask about fit](/support?category=FITMENT)

If a part turns out not to be what you needed, see the [returns policy](/return-policy).`,
  },
  {
    slug: "how-to-read-a-part-number",
    title: "How to read a part number",
    excerpt: "Where the number is, which number matters, and how to search with it.",
    content: `Searching by part number is the fastest and safest way to find a part. This is how to do it.

## Where to find it
Most parts carry their number on a printed label, a stamp in the metal or raised letters in the plastic. Look on the back and the underside, near the maker's logo. On a module it is on the label with the hardware and software versions.

## Which number matters
A part often carries several numbers.
- The vehicle maker's part number identifies the part. On an Audi or Volkswagen part it looks like 8K0 941 003; on a BMW part it is eleven digits, such as 63 11 7 182 518; on a Mercedes-Benz part it starts with A, such as A 204 820 01 59.
- A supplier's number belongs to the company that made the part for the vehicle maker, such as Bosch or Hella. It is useful as a second check.
- Casting numbers, date stamps and mould numbers describe how the piece was made. They do not identify the part.

## How we show it
A listing shows the part's number beside its name. Other numbers the part is known by, such as the vehicle maker's numbers a replacement part matches, are listed as reference numbers.

## How to search
Type the number into the search field as it appears on the part. You do not need the spaces or dashes. If nothing is found, try without the last letter or two: makers add them when a part is revised, and an earlier or later version may be listed.

[Search by part number](/search)

## When the number is worn off
Send us a photo of the part and your chassis number (VIN) and we will identify it.

[Ask us](/support?category=FITMENT)`,
  },
  {
    slug: "what-to-check-on-a-used-part",
    title: "What to check before you buy a used part",
    excerpt: "How to read the photos and the listing, and what a used part cannot tell you.",
    groups: ["Engine", "Transmission", "Wheels"],
    content: `Most of what we sell is used and genuine: made for the vehicle maker and taken off a vehicle. A used part is one item, so what you see is what there is.

## Read the photos first
The photos show the actual part, or the vehicle it was taken from. Look for:
- cracks, bent brackets and broken tabs, especially at the mounting points;
- the connectors: pins straight and clean, housing whole;
- wear on surfaces that move or seal;
- on trim and interior parts, marks, fading and the exact colour and material.

When the photo shows the vehicle and not the part, ask us for a photo of the part before you order.

## Read the name
The name says which side and which end of the car the part is for. Left and right are as you sit in the car facing forward. [Left, right, front and rear](/blog/left-right-front-rear)

## Match the number
The same part can have several versions. Compare the part number on the listing with your old part. [How to check that a part fits](/blog/how-to-check-a-part-fits)

## What a used part cannot tell you
A photo does not show how long a part will last. For parts that wear, such as brake pads, filters and bushings, a new part is the usual choice. [New, used or aftermarket](/blog/new-used-or-aftermarket-parts)

## One unit means one unit
Most used parts are single items. If the one you wanted has sold, you can ask on its page to be told when another is listed.

Returns are explained in the [returns policy](/return-policy).`,
  },
  {
    slug: "left-right-front-rear",
    title: "Left, right, front and rear: how parts are named",
    excerpt: "Which side is left, what upper and lower mean, and the short forms sellers use.",
    groups: ["Suspension", "Steering", "Brakes"],
    content: `Many parts come in mirrored pairs. Ordering the wrong side is the most common mistake with suspension, lamps, mirrors and doors.

## Left and right
Left and right are as you sit in the car facing forward. That does not change with the country or the side the steering wheel is on. In the Gulf, where cars are left-hand drive, the left side is the driver's side.

A listing written for another market may say "driver side" or "passenger side". Those words depend on the country the seller wrote for, so go by left and right, and ask us if a listing gives only one of the other words.

## Front and rear
Front is the end with the engine bay on most cars. A front control arm and a rear control arm are different parts and do not swap.

## Upper, lower, inner, outer
- Upper and lower: the higher and the lower of two arms or joints on the same wheel.
- Inner and outer: nearer the middle of the car, or nearer the wheel. A tie rod has an inner part and an outer end.

## Short forms
- LH, RH: left hand, right hand.
- FR, RR: front, rear. "FR LH" is front left.
- LHD, RHD: for left-hand-drive or right-hand-drive cars. A dashboard, steering rack or wiper system is one or the other.
- W/ and W/O: with and without, as in "w/ sensor".

## Parts that are the same on both sides
Some parts fit either side: many sway bar links, brake discs and pads are sold for an axle and not for a side. If a listing gives no side, check the part number.

[Suspension parts](/parts/system/suspension) · [Brake parts](/parts/system/brakes) · [Ask about fit](/support?category=FITMENT)`,
  },
  {
    slug: "parts-for-a-job",
    title: "Buying the parts for one job together",
    excerpt: "Why parts that are replaced together are worth ordering together, and how our job lists work.",
    groups: ["Suspension", "Brakes", "Cooling"],
    content: `Some repairs use several parts that come off at the same time. Ordering them together means the car is on the lift once.

## Jobs we list
- [Front suspension refresh](/kits/front-suspension-refresh): arms, ball joints, links, tie rod ends, mounts and shock absorbers.
- [Rear suspension refresh](/kits/rear-suspension-refresh): arms and bushings, links, springs and shock absorbers.
- [Brake service](/kits/brake-service): pads, discs, wear sensors and hoses.
- [Engine service](/kits/engine-service): oil, air, cabin and fuel filters, and spark plugs.
- [Cooling refresh](/kits/cooling-refresh): water pump, thermostat, hoses and expansion tank.
- [Drive belt](/kits/drive-belt): belt, tensioner and pulleys.

[All job lists](/kits)

## How a job list works
Choose your make and model and the list shows the new parts we have in stock for each part of the job. Where we have more than one, you choose: different brands, different sides, different versions.

The list is a way to find the parts. It is not a packaged kit with one price, and it does not confirm that each part fits your car. Check each part number, or send us your chassis number and we will check the whole list before you pay.

## Why new parts
These are wear parts. A used one has already spent part of its life, so the lists show new parts only. [New, used or aftermarket](/blog/new-used-or-aftermarket-parts)

## For a workshop
Send the whole list with quantities and we will reply with stock and price. [Send a parts list](/support/parts-list)`,
  },
];

/** The day these guides were written; shown as their date. */
const WRITTEN = "2026-12-25T00:00:00.000Z";

export const BUILT_IN_GUIDES: BlogPost[] = GUIDES.map((guide) => ({
  id: `guide:${guide.slug}`,
  title: guide.title,
  slug: guide.slug,
  excerpt: guide.excerpt,
  content: guide.content,
  coverImageUrl: null,
  seoTitle: null,
  seoDescription: guide.excerpt,
  publishedAt: WRITTEN,
  updatedAt: WRITTEN,
}));

export function builtInGuide(slug: string): BlogPost | null {
  return BUILT_IN_GUIDES.find((guide) => guide.slug === slug) ?? null;
}

/**
 * The built-in guides, then the published posts. A published post wins over
 * a guide with the same address.
 */
export function withBuiltInGuides<T extends { slug: string }>(posts: T[]): Array<T | BlogPost> {
  const taken = new Set(posts.map((post) => post.slug));
  return [...BUILT_IN_GUIDES.filter((guide) => !taken.has(guide.slug)), ...posts];
}

/** The guides a category group's pages point to. */
export function guidesForGroup(group: string | null | undefined): Array<{ slug: string; title: string }> {
  const wanted = (group ?? "").trim().toLowerCase();
  if (!wanted) return [];
  return GUIDES.filter((guide) => guide.groups?.some((name) => name.toLowerCase() === wanted)).map(
    ({ slug, title }) => ({ slug, title }),
  );
}

/** Every internal address a built-in guide links to, for the link test. */
export function guideLinks(): string[] {
  const found = new Set<string>();
  for (const guide of GUIDES) {
    for (const match of guide.content.matchAll(/\]\((\/[^()\s]*)\)/g)) found.add(match[1]!);
  }
  return [...found].sort();
}

/**
 * A link inside a guide, as an address within the storefront. Authors write
 * "/search" or the full "/buyer/search"; both must land on the same page, and
 * the storefront's own link adds the "/buyer" prefix once. A plain anchor to
 * "/blog/..." left the storefront and found nothing.
 */
export function storefrontPath(href: string): string {
  return href.replace(/^\/buyer(?=[/?#]|$)/, "") || "/";
}
