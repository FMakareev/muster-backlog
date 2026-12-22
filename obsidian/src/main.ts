import {
  FileSystemAdapter,
  Plugin,
  PluginSettingTab,
  Setting,
  type App,
} from "obsidian";
import { BOARD_VIEW, BoardView, report } from "./board";
import {
  DEFAULT_LOCAL,
  DEFAULT_SETTINGS,
  Store,
  type Local,
  type Settings,
} from "./store";
import { NewTaskModal, UpgradeModal } from "./task";

const LOCAL_KEY = "muster-backlog";

export default class MusterBacklog extends Plugin {
  store!: Store;

  async onload(): Promise<void> {
    const { adapter } = this.app.vault;
    if (!(adapter instanceof FileSystemAdapter)) return;

    const saved = (await this.loadData()) as Partial<Settings> | null;
    const settings: Settings = {
      ...structuredClone(DEFAULT_SETTINGS),
      ...saved,
    };
    const kept = this.app.loadLocalStorage(LOCAL_KEY) as Partial<Local> | null;
    const local: Local = { ...structuredClone(DEFAULT_LOCAL), ...kept };
    this.store = new Store(
      adapter.getBasePath(),
      settings,
      local,
      () => this.saveData(settings),
      () => this.app.saveLocalStorage(LOCAL_KEY, local),
      (project, version) =>
        new Promise((answer) =>
          new UpgradeModal(this.app, project, version, answer).open(),
        ),
    );

    this.registerView(BOARD_VIEW, (leaf) => new BoardView(leaf, this.store));
    this.addRibbonIcon("square-kanban", "Open the backlog board", () =>
      this.openBoard(),
    );
    this.addCommand({
      id: "open-board",
      name: "Open the board",
      callback: () => this.openBoard(),
    });
    this.addCommand({
      id: "new-task",
      name: "New task",
      checkCallback: (checking) => {
        const project = this.store.selected;
        if (!project) return false;
        if (!checking) new NewTaskModal(this.app, this.store, project).open();
        return true;
      },
    });
    this.addSettingTab(new SettingsTab(this.app, this));
    this.app.workspace.onLayoutReady(
      () => void this.store.open().catch(report),
    );
  }

  onunload(): void {
    this.store?.close();
  }

  private openBoard(): void {
    const { workspace } = this.app;
    const open = workspace.getLeavesOfType(BOARD_VIEW)[0];
    if (open) {
      void workspace.revealLeaf(open);
      return;
    }
    void workspace
      .getLeaf("tab")
      .setViewState({ type: BOARD_VIEW, active: true });
  }
}

class SettingsTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: MusterBacklog,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    const { store } = this.plugin;
    const { settings } = store;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Other project folders")
      .setDesc(
        "One on each line, besides this vault: the folder that holds backlog/. Absolute, from ~, or relative to the vault, such as ../",
      )
      .addTextArea((area) => {
        area.setValue(settings.folders.join("\n"));
        area.inputEl.rows = 4;
        // On leaving the field, not on each letter of an unfinished path.
        area.inputEl.addEventListener("change", () => {
          settings.folders = area
            .getValue()
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
          store.settingsChanged().then(() => this.display(), report);
        });
      });
    for (const { folder, reason } of store.problems) {
      containerEl.createDiv({
        cls: "mod-warning",
        text: `${folder}: ${reason}`,
      });
    }

    const cli = new Setting(containerEl)
      .setName("Path of the backlog command")
      .setDesc(
        "Leave empty to look for it. It is needed to change tasks, not to see them.",
      )
      .addText((input) => {
        input.setPlaceholder("Found automatically").setValue(settings.cliPath);
        input.inputEl.addEventListener("change", () => {
          settings.cliPath = input.getValue().trim();
          store.settingsChanged().catch(report);
        });
      });
    cli.addButton((button) =>
      button.setButtonText("Check").onClick(async () => {
        try {
          cli.setDesc(`Found Backlog.md ${await store.cliVersion()}.`);
        } catch (error) {
          cli.setDesc(error instanceof Error ? error.message : String(error));
        }
      }),
    );
  }
}
