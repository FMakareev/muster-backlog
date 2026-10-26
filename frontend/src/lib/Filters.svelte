<script lang="ts">
  import { dismissable } from "./overlay";
  import {
    milestoneKey,
    milestoneLabel,
    milestones,
    projects,
    tasks,
  } from "./board";
  import {
    clearFilters,
    filters,
    filtersActive,
    focusedProject,
    showFilters,
    toggleFilter,
    visibleTasks,
    type Filters,
  } from "./ui";

  /**
   * Board filters.
   *
   * The choices are the values actually in use rather than everything the
   * projects configure: a filter for a priority nothing carries is a filter
   * that can only ever return nothing.
   */

  /**
   * One offered choice: what the filter carries, and what a person reads.
   *
   * The two are the same string everywhere except milestones, where what
   * identifies one and what it is called are different things.
   */
  interface Choice {
    value: string;
    label: string;
  }

  function distinct(pick: (t: (typeof $tasks)[number]) => string[]): Choice[] {
    // A plain array rather than a Set: this is derived once per render from
    // the task list and never mutated afterwards, so reactive collection
    // semantics would buy nothing.
    const seen: string[] = [];
    for (const task of $tasks) {
      for (const raw of pick(task)) {
        const value = raw?.trim();
        if (value && !seen.includes(value)) seen.push(value);
      }
    }
    return seen
      .sort((a, b) => a.localeCompare(b))
      .map((value) => ({ value, label: value }));
  }

  const statuses = $derived(distinct((t) => [t.entity.Status]));
  const priorities = $derived(distinct((t) => [t.entity.Priority]));
  const types = $derived(distinct((t) => [t.entity.Type]));
  const labels = $derived(distinct((t) => t.entity.Labels ?? []));

  /** A milestone the panel might offer, before it is decided how it reads. */
  interface Offer {
    key: string;
    title: string;
    project: string;
    /** Tasks in it that are not finished, and how many there are in total. */
    open: number;
    total: number;
  }

  /**
   * Milestones, one choice per milestone rather than one per id.
   *
   * A bare id is not an identity here: every project numbers from m-0, so
   * gathering the raw values offered the m-0 of six projects as a single chip
   * under whichever title happened to be found first.
   *
   * The list comes from the milestones rather than from the milestone field of
   * the loaded tasks, so a milestone made to plan work nobody has written yet
   * is still somewhere you can filter by. The task values are unioned in
   * anyway: `task edit -m` accepts an id the project does not have, and a task
   * pointing at a milestone that does not exist is precisely the one worth
   * finding.
   */
  const milestoneChoices: Choice[] = $derived.by(() => {
    // Which projects the panel speaks for. Hidden ones are off the board, so
    // their milestones are not offered either - they are in the store because
    // the Projects screen is where a hidden project's milestones are managed.
    const onBoard = $projects.filter((p) => p.ok && !p.hidden);
    const inScope = (project: string) =>
      $focusedProject
        ? project === $focusedProject
        : onBoard.some((p) => p.path === project);

    // Plain arrays for the same reason distinct uses one: this is built from
    // the stores on each render and never mutated afterwards.
    const offers: Offer[] = [];
    const add = (offer: Offer) => {
      if (!offers.some((o) => o.key === offer.key)) offers.push(offer);
    };

    for (const m of $milestones) {
      if (!inScope(m.project)) continue;
      add({
        key: milestoneKey(m.project, m.id, $milestones),
        title: m.title,
        project: m.projectName,
        open: m.total - m.done,
        total: m.total,
      });
    }

    for (const task of $tasks) {
      const raw = task.entity.Milestone?.trim();
      if (!raw || !inScope(task.project)) continue;
      add({
        key: milestoneKey(task.project, raw, $milestones),
        title: milestoneLabel(task.project, raw, $milestones),
        project: task.projectName,
        // Only a value the store does not know reaches here as new, and a
        // task naming it is what put it here, so there is work in it.
        open: 1,
        total: 1,
      });
    }

    // A choice made before the list narrowed would otherwise disappear while
    // still filtering, leaving an empty board with no visible cause and
    // nothing to press to undo it. It stays, and stays pressed.
    for (const m of $milestones) {
      const key = milestoneKey(m.project, m.id, $milestones);
      if (!$filters.milestones.includes(key)) continue;
      add({
        key,
        title: m.title,
        project: m.projectName,
        open: m.total - m.done,
        total: m.total,
      });
    }

    // What is left to do comes first. Empty is not finished: a milestone with
    // no tasks is somewhere work is going, so it sits above the ones where
    // everything is already done rather than below them.
    const rank = (o: Offer) => (o.open > 0 ? 0 : o.total === 0 ? 1 : 2);

    // A title identifies a milestone only while it is the only one saying
    // those words. Where two projects have chosen the same ones, the project
    // is what tells them apart - added there rather than on all of them,
    // because a qualifier on every chip is a qualifier nobody reads.
    const ambiguous = (title: string) =>
      offers.filter((o) => o.title === title).length > 1;

    return offers
      .slice()
      .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title))
      .map((o) => ({
        value: o.key,
        label: ambiguous(o.title) ? `${o.title} \u2014 ${o.project}` : o.title,
      }));
  });

  let field: HTMLInputElement | undefined = $state();

  // Opening a filter panel and then having to reach for the mouse to type in
  // it defeats the point of a keyboard shortcut.
  $effect(() => {
    if ($showFilters) field?.focus();
  });

  const groups: [keyof Filters, string, () => Choice[]][] = [
    ["statuses", "Status", () => statuses],
    ["priorities", "Priority", () => priorities],
    ["types", "Type", () => types],
    ["milestones", "Milestone", () => milestoneChoices],
    ["labels", "Label", () => labels],
  ];

  function chosen(field: keyof Filters, value: string): boolean {
    const list = $filters[field];
    return Array.isArray(list) && list.includes(value);
  }
</script>

{#if $showFilters}
  <!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
  <aside
    role="dialog"
    aria-label="Filters"
    tabindex="-1"
    class="flex max-h-64 shrink-0 flex-col gap-2 overflow-y-auto border-b border-rule
           bg-ink-sunken px-3 py-2"
    use:dismissable={() => showFilters.set(false)}
  >
    <div class="sticky top-0 flex items-baseline gap-3 bg-ink-sunken pb-1">
      <input
        bind:this={field}
        class="w-64"
        placeholder="Filter by title or id"
        value={$filters.text}
        aria-label="Filter by title"
        oninput={(e) =>
          filters.set({ ...$filters, text: e.currentTarget.value })}
      />
      <span class="font-mono text-data text-chalk-faint tabular-nums">
        {$visibleTasks.length} of {$tasks.length}
      </span>
      {#if $filtersActive}
        <button
          type="button"
          class="font-mono text-data text-chalk-dim hover:text-chalk"
          onclick={clearFilters}
        >
          clear all
        </button>
      {/if}
      <button
        type="button"
        class="ml-auto font-mono text-data text-chalk-faint hover:text-chalk"
        onclick={() => showFilters.set(false)}
      >
        close esc
      </button>
    </div>

    {#each groups as [field, heading, values] (field)}
      {@const list = values()}
      {#if list.length > 0}
        <div class="flex flex-wrap items-baseline gap-1.5 gap-y-2">
          <span
            class="w-16 shrink-0 text-micro font-medium tracking-[0.14em] text-chalk-faint uppercase"
          >
            {heading}
          </span>
          {#each list as choice (choice.value)}
            <button
              type="button"
              class="min-h-6 rounded-[2px] border px-2 py-0.5 text-micro
                     {chosen(field, choice.value)
                ? 'border-chalk bg-ink text-chalk'
                : 'border-rule text-chalk-dim hover:text-chalk'}"
              aria-pressed={chosen(field, choice.value)}
              onclick={() => toggleFilter(field, choice.value)}
            >
              {choice.label}
            </button>
          {/each}
        </div>
      {/if}
    {/each}
  </aside>
{/if}
