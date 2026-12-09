// Pages added once, the first time the Inspire tab has nothing yet.
// Fixed ids and an old updatedAt: every device creates the same item, and
// any edit or delete made on any device is newer, so it always wins.

const SEEDED_AT = '2026-01-01T00:00:00.000Z';

export const SEED_PAGES = [
  {
    id: 'inspiration-7-habits',
    title: 'The 7 Habits of Highly Effective People',
    body: `*Stephen R. Covey, 1989. Summarised in my own words.*

Effectiveness grows from the inside out: first master yourself, then work well with others, then keep renewing.

## Private victory — mastering yourself

1. **Be proactive.** I choose my response. Between what happens and what I do there is a space, and that space is mine. Put energy into what I can influence, not what I can't.
2. **Begin with the end in mind.** Know what matters before starting. Picture the person I want to be and let that steer today's choices.
3. **Put first things first.** Spend time on what is important but not urgent: planning, relationships, health, learning. Say no to the rest without guilt.

## Public victory — working with others

4. **Think win-win.** Look for the outcome where everyone gains. If there isn't one yet, keep looking or agree not to deal.
5. **Seek first to understand, then to be understood.** Listen to understand, not to reply. People open up when they feel heard.
6. **Synergize.** Different strengths combined make something better than either alone. Value the differences.

## Renewal

7. **Sharpen the saw.** Look after the whole self — body, mind, heart and spirit — a little, often. A tired saw cuts nothing.

---

> Small daily choices, made on purpose, add up to a life.`,
  },
  {
    id: 'inspiration-gtd',
    title: 'Getting Things Done (GTD)',
    body: `*David Allen, 2001. Summarised in my own words.*

My head is for having ideas, not for holding them. Get everything out of my head into a trusted system, decide what each thing means, and the mind goes quiet.

## The five steps

1. **Capture.** Collect everything that has my attention — tasks, ideas, worries, promises — in one inbox, the moment it shows up.
2. **Clarify.** Go through the inbox one item at a time and ask: *what is it, and is there something to do?*
3. **Organise.** Put each result where it belongs: a list, the calendar, reference, or the bin.
4. **Reflect.** Look over the lists often enough to trust them. Once a week, do a proper review.
5. **Engage.** Choose what to do now with confidence, based on where I am, the time and energy I have, and what matters most.

## Clarifying an item

- **Not actionable?** Bin it, keep it as reference, or put it on *Someday/Maybe*.
- **Takes under two minutes?** Do it now.
- **Someone else's job?** Hand it over and note it under *Waiting for*.
- **Has to happen on a certain day?** Put it on the calendar.
- **Otherwise:** write down the **very next physical action** — "call Sam about the quote", not "sort out the car".
- **Needs more than one step?** It's a **project**. Name the outcome, and always keep one next action for it.

## The weekly review

Empty every inbox. Go through the projects, next actions, waiting-for and someday lists. Look at last week and next week on the calendar. Add anything new that comes to mind.

## In this app

- **Capture:** Type, Speak, Photo, Draw.
- **Clarify:** the Inbox — Task, Note, Inspire or Discard.
- **Next actions:** Later and Now; the *smallest first step* is the next action.
- **Engage:** Now, or *Pick one for me*.

---

> Mind like water: calm, and ready to respond to whatever comes.`,
  },
  {
    id: 'inspiration-atomic-habits',
    title: 'Atomic Habits',
    body: `*James Clear, 2018. Summarised in my own words.*

Tiny changes, repeated, compound. Getting 1% better each day is invisible at first and huge after a year. Fix the system, not the goal: I don't rise to my goals, I fall to my systems.

## Start with who I want to be

Every action is a vote for the kind of person I am becoming. Instead of "I want to run a marathon", think "I am a runner" — and ask *what would a runner do today?*

## The four laws of building a habit

1. **Make it obvious.** Decide exactly when and where: "after I pour my coffee, I will write three lines." Leave cues in plain sight.
2. **Make it attractive.** Pair it with something I enjoy. Spend time with people for whom it's normal.
3. **Make it easy.** Shrink it until it takes two minutes: "read one page", "put on running shoes". Remove the friction; prepare the space the night before.
4. **Make it satisfying.** Give an instant reward. Tick it off — a visible streak feels good.

## To break a bad habit, flip them

- Make it **invisible** — remove the cue.
- Make it **unattractive** — remember what it really costs.
- Make it **difficult** — add steps between me and it.
- Make it **unsatisfying** — tell someone, or make it cost something.

## Good to remember

- **Habit stacking:** after [a current habit], I will [the new habit].
- **Never miss twice.** One slip is an accident; two is the start of a new habit.
- **Showing up beats being perfect.** A small rep still counts as a vote.
- **The plateau is normal.** Results lag behind effort — keep going until it breaks through.

---

> Be the kind of person who doesn't miss — then make it so small I can't fail.`,
  },
  {
    id: 'inspiration-be-kind',
    title: 'Be Kind',
    card: 'kind', // shown as an animated card above the words
    body: `Kindness costs nothing and is never wasted.

- **To others.** A warm word, a little patience, the benefit of the doubt. Everyone is carrying something I can't see.
- **To myself.** Talk to myself the way I'd talk to a good friend. Mistakes are how I learn, not who I am.
- **In small ways, often.** Hold the door. Say thank you and mean it. Listen without fixing.

> When in doubt, choose kind.`,
  },
  {
    id: 'inspiration-my-day',
    title: 'My Day',
    card: 'routine', // drawn as a picture: one scene per ## section
    // Rewritten after first release; copies nobody has edited move to this.
    revisedAt: '2026-12-09T12:00:00.000Z',
    body: `## Morning
- 🧠 Glance at Second Brain before breakfast
- 📵 No brain-rot scrolling. No videos.

## Getting into work
- ☕ Drink, sit down, breathe
- 🎯 Pick the one thing that matters most today
- 📅 Check the calendar for meetings
- 📬 Email and Teams: 15 minutes, then close them
- 🚀 Start the one thing

## Finishing work
- ✅ Tick the finished tasks, log any wins
- 📥 Capture unfinished work
- 🗑️ Empty my head: write it all down
- ⭐ One thing for tomorrow`,
  },
];

export function seedPages(existing, now, makePage) {
  const have = new Set(existing.map((i) => i.id));
  const byId = new Map(existing.map((i) => [i.id, i]));
  // A seed page rewritten since: update copies still exactly as seeded.
  const revised = SEED_PAGES
    .filter((p) => p.revisedAt && byId.get(p.id)?.updatedAt === SEEDED_AT)
    .map((p) => ({ ...byId.get(p.id), text: p.title, body: p.body, updatedAt: p.revisedAt }));
  const base = Date.parse(SEEDED_AT);
  return SEED_PAGES
    .map((p, i) => ({ p, createdAt: new Date(base + i * 60_000).toISOString() })) // keeps their order
    .filter(({ p }) => !have.has(p.id))
    .map(({ p, createdAt }) => ({
      ...makePage({ title: p.title, body: p.body }, now, p.id),
      ...(p.card ? { card: p.card } : {}),
      createdAt,
      updatedAt: p.revisedAt ?? SEEDED_AT,
    }))
    .concat(revised);
}
