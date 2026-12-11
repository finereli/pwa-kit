<!-- pwa-kit: landing/README.md v1 -->
# landing

The landing page every Fleet product shares (Pyramid, WhatsApp MCP, Mesh, Slow Reader...): one structure and one look, so the products read as a family, with each app supplying only its words, its accent and its picture. From Pyramid (Dec 2026).

The words come from the `copywriting` skill, and what the products share (structure, look, the rules for keeping them together) is in the `fleet` skill. This item is the code that makes following them cheap.

## Files

| Kit file | Goes to | What |
|---|---|---|
| `functions/page.ts` | next to the app's server code | `renderLanding(content)` returns the page's HTML, `renderArticle(article)` an article in the same look; `landingResponse(html)` wraps either for GET |
| `functions/fleet.ts` | beside it | `FLEET`, every product's headline and subhead as its own page states them (for the "one more thing" cards), and the Claude and OpenAI marks |

Plain TypeScript, no dependencies, no build step: a Worker renders the page once at startup and serves the string.

## Using it

Write the app's `landing.ts` as a `LandingContent` object and serve `renderLanding(CONTENT)`. Pyramid's `src/landing.ts` is the reference. What the app supplies:

- `name`, `icon` (an inline SVG, sized by the page) and `theme` (the accent, light and dark, and the tinted band behind the hero).
- The first screen: `headline`, `subhead` (a string, or paragraphs for a short second line), `install` (the first step as tabs; Claude, Claude Code and ChatGPT tabs get their logos by name) and `picture`: either `{ kind: 'claude', q, a, connector }`, a chat in Claude played once with the app as a connector chip, or `{ kind: 'html', html }` for the app's own picture (a phone with the app on it).
- Optional for the first screen: `action` (a button under the subhead, when the first step is a page of its own, as on WhatsApp MCP, with an optional quieter `second` beside it, such as GitHub), `notice` (trusted HTML above it, such as a waitlist when full) and `head` (the app's icons, social card or extra CSS). Tabs named Grok and Gemini get their logos too.
- The persuasion: `before`, `after`, `bridge` (steps can carry extra trusted HTML), `worth` (the rest of the benefits and open objections), `closing`.
- `explain` (optional): an idea the reader needs to see why this product is different, after the steps, with an optional link to read more (Pyramid: memory versus a database, linking its article).
- `more`: the other Fleet products to show, by name, each with why it goes with this one.
- `nav` (optional): top bar links before `topLink`, such as an article.

`renderArticle(article)` puts a longer piece in the same look (top bar, type, accent, one readable column, an optional close back to the start). The body is trusted HTML. Serve it with `landingResponse(html)` on its own path.

## The chat in the picture

The chat is a short film of the product working, and it should feel like watching someone use the real app:

- Write the scene as one realistic exchange: a question a real person would type, and an answer that shows what only this product makes possible. Keep the answer to a few sentences, so it fits the window on a phone.
- Play it once, when it's on screen, and stop on the finished conversation. With reduced motion, show the finished conversation at once.
- Type the question at a human pace, into an input that grows with it, so the whole question stays readable.
- Keep the newest line in view: when the answer runs past the bottom of the window, scroll up with it, the way the app would.
- Show the product as a connector in the assistant's own look (Claude's colours, serif replies, its mark), never as a chatbot of its own.

## Changing it

- A product's headline or subhead changed on its own page: update `fleet.ts`, bump the item, copy it into the other apps.
- A change to the shared look or structure: make it here, bump, and copy into every app. Don't fork the page in one app; if one product needs something the others don't, add an option to `LandingContent`.

## Verify

Render the page, and screenshot it at phone width (390) and laptop width (1280), light and dark. No sideways scroll at either width; the phone's first screen shows the headline, subhead, first step and the start of the picture.
