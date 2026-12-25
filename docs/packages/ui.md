# @repo/ui

**Last reviewed:** 2026-12-25

Shared React component library used by all four Next.js apps ([[../apps/buyer-marketplace]], [[../apps/seller-portal]], [[../apps/admin-portal]], [[../apps/workshop-portal]]).

See [[../DESIGN_SYSTEM]] for the visual direction this library implements.

## Blog links

`@repo/ui/blog-links` shares the inline link syntax and destination checks
between the admin blog editor and the storefront renderer.

## EmptyState heading

`EmptyState` takes `heading` (`h2` or `h3`, default `h3`). Use `h2` when it sits directly under the
page heading.

## AppShell brand
`AppShell` (`src/app-shell.tsx`) takes `brand` and `brandAccent` as text and an optional `logo` node. When `logo` is set it replaces the text in the rail and the drawer; the text stays as the fallback. Admin, seller and workshop pass the horizontal lockup from their own `public/brand/` folder, with their base path (`/admin/`, `/seller/`, `/workshop/`). The workshop rail is `tone="dark"`, so it uses the reversed lockup.

## Right-to-left

The buyer storefront can render in Arabic, so shared components use logical spacing
(`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`): the `Select` chevron, the required mark on a
field and the `Sheet` close button were moved to it on 2026-12-25. A `Sheet`'s title id comes
from `useId`, not from the title, and its close button is named in Arabic when the page's
`lang` is `ar`. `side="left"` and `side="right"` stay physical: the caller picks the side.

## Open questions / TODO
- Inventory the actual components once you're working in here (this note is a stub).
- Note which components are shared as-is vs. themed per-app.
