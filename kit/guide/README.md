# guide

The app's own guide, for its embedded agent. When someone asks the agent how the app works ("how do I start over?", "does this cost money?"), the agent calls a tool, reads the guide, and answers from it. From Mundo, Dec 2026, after its tutor told a learner to use "the ... menu" a day after the button had become a +: the prompt still described the old one.

It's becoming standard for an agent inside an app to know the app it's in. Putting the whole guide in every prompt costs tokens on every turn and goes stale in a way nobody notices; reading it on demand costs only when asked, and the guide is one file to keep current.

## Files

| Kit file | Goes to | What |
|---|---|---|
| `functions/guide.ts` | next to the app's server code | `guideTool(guide, app)`: the tool in OpenAI's shape and what it returns. `guideNote(app)`: the paragraph for the agent's instructions. `usedLine(tools)` and `stripUsed(text)`: the note that records a lookup in the saved reply, and the regex the app hides it with |
| `guide.example.md` | `docs/app-guide.md` | The guide's shape: the screen, the main activity, settings, installing, cost. Written for the agent, in the words of what the user sees |

## Using it

1. Write `docs/app-guide.md` from the template: what the user sees and can do, screen by screen, naming each control the way it looks. Import it as text (a wrangler `rules` entry for `**/*.md`, or a build step).
2. Give the agent the tool and the note:
   ```ts
   import appGuide from '../docs/app-guide.md'
   import { guideTool, guideNote, usedLine } from './guide'
   const GUIDE = guideTool(appGuide, 'Mundo')
   const system = `${prompt}\n\n${guideNote('Mundo')}`
   const r = await stream(key, { model, messages }, onPiece, [GUIDE])
   const saved = usedLine(r.used) + r.text
   ```
3. Where the app draws the agent's messages, hide the note: `text = stripUsed(text)`.
4. Add a rule to the app's CLAUDE.md: a change to what users see changes the guide in the same commit.

The model call has to run tool calls. Mundo's `worker/model.ts` (`stream`) does it for OpenRouter's streaming chat completions: it gathers `delta.tool_calls` by index, runs each tool when the stream ends with tool calls, sends the assistant's tool_calls and the results back, and keeps streaming into the same reply, a few rounds at most. It returns the names of the tools it ran, for `usedLine`.

## Decisions baked in

- **On demand, not in every prompt.** The guide grows with the app; questions about the app are rare.
- **Written for the agent, in the user's words.** "The + button under the box", not component names: the agent repeats what it reads.
- **The agent can't act, only tell.** The note says so, so it never claims to have changed a setting. Acting in the app (tools that do things, each confirmed by the user) is the next step, not this item.
- **The saved reply records the lookup.** A conversation's history keeps only the agent's words. Without the `<used .../>` line, the next turn it couldn't tell a looked-up answer from a guess: in Mundo's test it reread the guide and "corrected" a right answer.

## Verify

Ask the agent how to do something only the guide says (where a rare setting lives). The answer should match the guide, and the saved message should start with `<used tool="app_guide"/>`, hidden in the app. Ask an ordinary question next: the agent should carry on, not reread the guide.
