<script lang="ts">
  import { BoardService } from "../../bindings/github.com/FMakareev/muster-backlog/internal/app";
  import {
    hasMermaid,
    highlightCode,
    renderMarkdown,
    renderMermaid,
  } from "./markdown";
  import { notify } from "./notices";

  interface Props {
    /** The markdown to render. */
    source: string;
    /** The project this body belongs to; task references resolve inside it. */
    project?: string;
    /** Called when a task reference is clicked. */
    onTaskRef?: (id: string, project: string) => void;
  }
  let { source, project = "", onTaskRef }: Props = $props();

  let host: HTMLDivElement | undefined = $state();

  const html = $derived(renderMarkdown(source, { project }));

  // Highlighting and diagrams happen after the HTML is in the DOM, because
  // both work on real elements rather than on a string.
  $effect(() => {
    if (!host) return;
    // Re-run whenever the rendered html changes.
    void html;

    highlightCode(host);
    if (hasMermaid(host)) {
      void renderMermaid(host, true);
    }
  });

  function onClick(event: MouseEvent): void {
    const target = event.target as Element | null;

    // A file in the project's assets folder that is not a picture: a
    // recording, a document. Opened outside the window, since the window
    // has nothing to play or read it with.
    const asset = target?.closest("[data-asset]");
    if (asset) {
      event.preventDefault();
      void openAsset(
        asset.getAttribute("data-project") ?? project,
        asset.getAttribute("data-asset") ?? "",
      );
      return;
    }

    const link = target?.closest("[data-task-ref]");
    if (!link) return;
    event.preventDefault();
    onTaskRef?.(
      link.getAttribute("data-task-ref") ?? "",
      link.getAttribute("data-project") ?? project,
    );
  }

  async function openAsset(where: string, ref: string): Promise<void> {
    const result = await BoardService.OpenAsset(where, ref);
    if (!result.ok) {
      notify(
        result.problem
          ? `${result.problem.title}: ${result.problem.detail}`
          : `${ref} could not be opened.`,
      );
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div bind:this={host} class="prose-muster" onclick={onClick}>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html html}
</div>
