<!-- pwa-kit: shell/ui/Drawer.svelte v21 -->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'
  // Slide-in navigation drawer that becomes a permanent sidebar on desktop
  // (>= 768px, matched by the .shell margin in App.svelte). Slides from the
  // start edge in either direction. Escape closes it; the host closes it on
  // any navigation (router.onChange) so the back button works too.
  //
  // On desktop it is never `open`, it is just there: `shown` is either. While
  // not shown it is `inert` (out of the tab order and the accessibility tree,
  // footer included), so neither the entries nor the host's footer controls
  // juggle tabindex. Keyed on `open` alone, the permanent sidebar was
  // aria-hidden with tabindex -1 on every desktop, and Tab never reached it.
  //
  // Props: open, onclose, entries [{ label, hash, current, count? }] for a
  // flat list, or groups [{ title?, entries }] for titled sections (an admin
  // with פרסום / תוכן / אנשים); `count` draws a small badge, `note` a small line under the label (when it was last opened: "yesterday"), and `done` a check at the end (done for today). An
  // entry's `menu` ([{ label, run }]) opens with a long press on a phone, a
  // right-click or the dots that show on hover on a computer. Nobody finds a
  // long press by themselves, so keep whatever it offers somewhere else too.
  // `run` replaces going to the entry's hash. A group with `fold` starts
  // closed under its title (hidden or archived things). brand snippet
  // (logo + name), footer snippet: one row, the same height as the brand band -
  // AccountMenu (avatar + name, opens Sign out and friends) on the start side,
  // icon buttons on the end (ResetButton, light/dark, settings). Seams:
  // closeLabel, moreLabel, width.
  export interface DrawerEntry { label: string; hash: string; current?: boolean; count?: number; note?: string; done?: boolean; run?: () => void; menu?: { label: string; run: () => void }[] }
  export interface DrawerGroup { title?: string; fold?: boolean; entries: DrawerEntry[] }
  // `list` replaces the generated entries, for a list that needs its own rows
  // (labels with actions, per-row menus).
  let { open = false, onclose, entries = [], groups, brand, list, footer, closeLabel = 'Close menu', moreLabel = 'More' }: {
    open?: boolean; onclose?: () => void; entries?: DrawerEntry[]; groups?: DrawerGroup[]
    brand?: Snippet; list?: Snippet; footer?: Snippet; closeLabel?: string; moreLabel?: string
  } = $props()
  const sections = $derived(groups ?? [{ entries }])
  // Same breakpoint as the @media rule below and the .shell margin in App.svelte.
  const permanent = new MediaQuery('min-width: 768px')
  const shown = $derived(open || permanent.current)

  function go(hash: string) {
    location.hash = hash
    onclose?.()
  }

  let unfolded = $state<Record<string, boolean>>({})

  // The open row menu. It sits in the nav, not the list, which would clip it.
  let nav = $state<HTMLElement>()
  let menu = $state<{ items: { label: string; run: () => void }[]; style: string; row: HTMLElement } | null>(null)
  function openMenu(e: DrawerEntry, li: HTMLElement) {
    if (!e.menu?.length || !nav) return
    const row = li.getBoundingClientRect()
    const box = nav.getBoundingClientRect()
    const below = box.bottom - row.bottom > e.menu.length * 46 + 90
    menu = { items: e.menu, row: li, style: below ? `top: ${row.bottom - box.top - 4}px` : `bottom: ${box.bottom - row.top - 4}px` }
  }
  $effect(() => {
    if (!shown) menu = null
  })

  // iOS sends no contextmenu for a long press, so time it ourselves. Android
  // sends one as well, which finds the menu open. The click that follows the
  // finger lifting must not open the entry.
  let timer: ReturnType<typeof setTimeout> | undefined
  let from = { x: 0, y: 0 }
  let held = false
  function press(ev: PointerEvent, e: DrawerEntry) {
    held = false
    clearTimeout(timer)
    if (ev.pointerType === 'mouse' || !e.menu?.length) return
    from = { x: ev.clientX, y: ev.clientY }
    const li = (ev.currentTarget as HTMLElement).parentElement!
    timer = setTimeout(() => {
      held = true
      openMenu(e, li)
    }, 450)
  }
  const lift = () => clearTimeout(timer)
  const drag = (ev: PointerEvent) => Math.hypot(ev.clientX - from.x, ev.clientY - from.y) > 10 && lift()
  function context(ev: MouseEvent, e: DrawerEntry) {
    if (!e.menu?.length) return
    ev.preventDefault()
    if (timer) held = (ev as PointerEvent).pointerType === 'touch'
    lift()
    openMenu(e, (ev.currentTarget as HTMLElement).parentElement!)
  }
  function pick(e: DrawerEntry) {
    if (held) return void (held = false)
    if (e.run) e.run()
    else go(e.hash)
  }
  function outside(ev: PointerEvent) {
    if (menu && !(ev.target as Element).closest?.('.row-menu, .dots')) menu = null
  }
  function escape(ev: KeyboardEvent) {
    if (ev.key !== 'Escape') return
    if (menu) {
      const row = menu.row
      menu = null
      row.querySelector('button')?.focus()
    } else if (open) onclose?.()
  }
</script>

<svelte:window onkeydown={escape} onpointerdown={outside} />

<button class="scrim" class:open aria-label={closeLabel} tabindex={open ? 0 : -1} onclick={() => onclose?.()}></button>

<nav class="drawer" class:open bind:this={nav} inert={!shown}>
  {#if brand}
    <div class="brand">{@render brand()}</div>
  {/if}

  {#if list}
    <div class="list">{@render list()}</div>
  {:else}
    <ul onscroll={() => (menu = null)}>
      {#each sections as g, i}
        {#if i > 0}<li class="separator"></li>{/if}
        {@const closed = !!g.fold && !unfolded[g.title ?? '']}
        {#if g.fold}
          <li>
            <button class="fold" aria-expanded={!closed} onclick={() => (unfolded[g.title ?? ''] = closed)}>
              {g.title}
              <svg class:closed viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
            </button>
          </li>
        {:else if g.title}<li class="section-label">{g.title}</li>{/if}
        {#each closed ? [] : g.entries as e}
          <li class:has-menu={!!e.menu?.length} class:menu-open={!!menu && menu.items === e.menu}>
            <button class:current={e.current} class:noted={!!e.note} onclick={() => pick(e)} onpointerdown={(ev) => press(ev, e)} onpointerup={lift} onpointercancel={lift} onpointermove={drag} oncontextmenu={(ev) => context(ev, e)}>
              {#if e.note}<span class="entry"><span>{e.label}</span><span class="note">{e.note}</span></span>{:else}{e.label}{/if}
              {#if e.count}<span class="count">{e.count}</span>{/if}
              {#if e.done}<svg class="done" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-label="Done today"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{/if}
            </button>
            {#if e.menu?.length}
              <button class="dots" aria-label="{moreLabel}: {e.label}" aria-haspopup="menu" onclick={(ev) => (menu ? (menu = null) : openMenu(e, ev.currentTarget.parentElement!))}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
              </button>
            {/if}
          </li>
        {/each}
      {/each}
    </ul>
  {/if}

  {#if footer}
    <div class="footer">{@render footer()}</div>
  {/if}

  {#if menu}
    <div class="row-menu" role="menu" style={menu.style}>
      {#each menu.items as it}
        <button role="menuitem" onclick={() => { menu = null; it.run() }}>{it.label}</button>
      {/each}
    </div>
  {/if}
</nav>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: block;
    width: 100%;
    background: rgba(0, 0, 0, 0.45);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.25s ease;
  }
  .scrim.open { opacity: 1; pointer-events: auto; }

  .drawer {
    position: fixed;
    z-index: 41;
    inset-block: 0;
    inset-inline-start: 0;
    width: min(78vw, 300px);
    background: var(--bg-surface);
    display: flex;
    flex-direction: column;
    /* No bottom padding: the footer carries the safe area, so it can match the
       brand band's height. */
    padding: 0;
    /* Hidden off the start edge. transform isn't direction-aware, so branch
       on the document direction. */
    transform: translateX(-100%);
    transition: transform 0.28s cubic-bezier(0.32, 0.72, 0, 1), box-shadow 0.28s;
  }
  :global([dir='rtl']) .drawer { transform: translateX(100%); }
  /* The shadow only while open: translated off-screen, a 40px blur still
     reaches past the drawer's edge and shades the page's start edge. */
  .drawer.open, :global([dir='rtl']) .drawer.open {
    transform: translateX(0);
    box-shadow: 0 0 40px rgba(0, 0, 0, 0.18);
  }

  @media (min-width: 768px) {
    .scrim { display: none; }
    .drawer, .drawer.open, :global([dir='rtl']) .drawer, :global([dir='rtl']) .drawer.open {
      transform: translateX(0);
      box-shadow: none;
      border-inline-end: 1px solid var(--border);
    }
  }

  .brand {
    height: calc(var(--safe-top) + var(--topbar-h));
    display: flex;
    align-items: center;
    padding: var(--safe-top) var(--gutter) 0;
    border-bottom: 1px solid var(--border);
  }
  .drawer { --gutter: 22px; }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 14px 0;
  }

  /* The nav list is the scroll region: a drawer taller than the screen
     scrolls here while brand and footer stay pinned. */
  ul {
    list-style: none;
    padding: 14px 12px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }
  .section-label {
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--accent-text);
    letter-spacing: 0.05em;
    padding: 4px 14px 2px;
  }
  .separator {
    height: 1px;
    background: var(--border);
    margin: 10px 14px;
  }
  ul button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    text-align: start;
    padding: 13px 14px;
    border-radius: 12px;
    font-size: 0.95rem;
    color: var(--text-secondary);
    transition: background 0.15s;
  }
  @media (hover: hover) { ul button:hover { background: var(--bg-hover); } }
  ul button.current {
    background: var(--bg-hover);
    color: var(--accent-text);
    font-weight: 500;
  }
  li { position: relative; }
  /* A long press opens the menu, not the phone's text selection. */
  .has-menu > button { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .menu-open > button:first-child { background: var(--bg-hover); }
  ul button.fold { justify-content: flex-start; gap: 6px; padding-block: 9px; font-size: 0.85rem; }
  .fold svg { transition: transform 0.15s; }
  .fold svg.closed { transform: rotate(-90deg); }
  :global([dir='rtl']) .fold svg.closed { transform: rotate(90deg); }
  /* The dots are for a mouse or a keyboard; a finger has the long press. They
     take the place of the check, upright and at the very edge, so a long
     label doesn't run into them. */
  ul button.dots { display: none; }
  @media (hover: hover) {
    ul button.dots {
      position: absolute;
      inset-block: 0;
      inset-inline-end: 1px;
      margin-block: auto;
      display: grid;
      place-items: center;
      width: 20px;
      height: 36px;
      padding: 0;
      opacity: 0;
    }
    li:hover > button.dots, button.dots:focus-visible, .menu-open > button.dots { opacity: 1; }
    .has-menu:hover .done, .has-menu:has(.dots:focus-visible) .done, .menu-open .done,
    .has-menu:hover .count, .has-menu:has(.dots:focus-visible) .count, .menu-open .count { visibility: hidden; }
  }
  .row-menu {
    position: absolute;
    z-index: 1;
    inset-inline-end: 18px;
    min-width: 150px;
    padding: 5px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--bg-surface);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.22);
  }
  .row-menu button { display: block; width: 100%; padding: 11px 13px; border-radius: 10px; text-align: start; font-size: 0.95rem; color: var(--text-primary); }
  @media (hover: hover) { .row-menu button:hover { background: var(--bg-hover); } }
  /* A second, quieter line under the label; the row keeps its height. */
  ul button.noted { padding-block: 8px; }
  .entry { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .note { font-size: 0.75rem; font-weight: 400; color: var(--text-secondary); }
  .done { flex: none; color: var(--ok, #16a34a); }
  .count {
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--accent-text);
    background: var(--accent-soft, var(--bg-hover));
    padding: 1px 7px;
    border-radius: 99px;
    min-width: 22px;
    text-align: center;
  }

  /* The same height as the brand band (and the top bar), so the sidebar's top
     and bottom edges balance. One row: the account button and icon buttons. */
  .footer {
    margin-top: auto;
    flex-shrink: 0;
    height: calc(var(--topbar-h) + var(--safe-bottom));
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 0 var(--gutter) var(--safe-bottom);
    border-top: 1px solid var(--border);
  }
</style>
