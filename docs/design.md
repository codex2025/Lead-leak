# Design brief (2026-12-16)

The owner asked for a landing page in the spirit of Ubersuggest, a richer look than the plain report
style, and Google sign-in before the checker opens. Gradients and cards are now allowed (owner's choice).

## What we took from reference sites (patterns, not copies)

| Site | Pattern we use |
|---|---|
| Ubersuggest | Big centred headline, one large search box with a bright button, tabs that switch a product preview right under the hero, feature groups, a dark band |
| Semrush | Soft tinted hero, oversized type, rounded input with the button inside, framed product panels |
| Ahrefs | Confident brand-colour band, strong headline type |

SEOptimer was also looked at but blocks automated visits.

## Rules

- No made-up customers, reviews, logos or usage numbers. Only true facts (27 checks, up to 5
  competitors, nothing goes live without approval). Example dashboards say they are examples.
- Plain English, short sentences.
- Colours (in `public/landing.css` and `public/style.css`): navy `#0a1630` and `#13285a`, teal
  `#08806f` for actions (white text 4.7:1), amber `#ffb547` for highlights, coral `#e5484d` for leaks.
- Pages: `/` landing (public), `/app` the checker (needs Google sign-in when Firebase is set up).
