# Heloisa Romao — Portfolio

Senior Product Designer portfolio. Static HTML/CSS/vanilla JS, no build step.

## Design direction

Warm paper background, ink text, one clay/rust accent used like a design
token. The site reads as a spec document: mono labels, numbered case
study fields, a "spec sheet" header on every project (role, company,
tools, status). Real cover photography on the homepage and at the top
of each case study, with restrained motion: scroll-reveal on section
entry, a hover image-peek on the homepage work list, a subtle parallax
drift on case study hero banners, and a nav that hides on scroll-down.

## Structure

```
index.html           Homepage — hero, work list with hover previews, footer
about/                About
contact/              Contact
case-*/               Case studies
popeyes/              Public Popeyes hub. Project pages live underneath it.
css/
  tokens.css          Colors, type, nav, buttons, footer, motion primitives
  home.css            Homepage hero + work list + hover preview + strip
  case.css            Case study template (hero banner, spec sheet, metrics)
  about.css           About page styles
  contact.css          Contact page styles
js/
  motion.js           Scroll reveals, hero load-in, nav hide, parallax
images/
  covers/             Cover photography for homepage previews + case hero banners
  README.txt          Notes on remaining Wix-hosted images in case study bodies
```

## Local preview

The password gate runs in Vercel Routing Middleware, so a plain static
server does not enforce it. From this directory:

```
npm install
node preview-server.mjs
```

Set `SITE_PASSWORD` in the environment before starting the server if you
want a case study to open. Leave it unset to confirm those pages stay
locked. Do not commit the password. `python3 -m http.server` will not
ask for one.

## Deploying

Hosted on Vercel. Case study pages are gated by `middleware.js`. In the
Vercel project, add an environment variable named `SITE_PASSWORD` for
Production and Preview (and Development, if you use `vercel dev`), then
redeploy. If that variable is missing, case studies stay locked. The
homepage, About, Contact, the Popeyes hub, and shared CSS, JS, and public
images stay open. Old Popeyes URLs (`/case-popeyes/` and
`/case-popeyes-turkeys/`) redirect to the project pages.

## Adding a Popeyes project

Anything under `/popeyes/<slug>/` is password-protected on its own. The
hub at `/popeyes/` stays public. You do not edit `middleware.js`.

1. Add `popeyes/<slug>/index.html`. Copy an existing Popeyes project. Keep a link back to `/popeyes/` and a link to `/#work` for all work.
2. Add a card to the list in `popeyes/index.html`. Point it at `/popeyes/<slug>/`. Use a cover from `images/covers/` — those stay public. Update the "2 projects" counts on the hub and the homepage card when the number changes.
3. Put the case images in `images/popeyes/<slug>/`. Every file under `images/popeyes/` is protected. Do not put case images in `images/covers/`.

## Notes

- Respects `prefers-reduced-motion` — disables reveals, parallax, and
  load animations for users with that OS setting on.
- Hover image previews on the homepage work list are hidden below
  900px width (mobile/tablet), since hover doesn't apply on touch.
- The images inside each case study body (process diagrams, UI flows)
  still link to the old Wix-hosted site. See `images/README.txt` for
  migration steps before retiring the old site. The cover/hero images
  are already local (`images/covers/`) and don't depend on Wix.
