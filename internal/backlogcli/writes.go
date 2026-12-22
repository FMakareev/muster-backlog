package backlogcli

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
)

// The write surface Muster uses.
//
// Each of these maps onto exactly one CLI command. Nothing here builds a task
// file, renumbers an ordinal or invents an id: those belong to Backlog.md, and
// the whole point of this package is that they stay there.

// SetStatus moves a task to another status.
func (r *Runner) SetStatus(ctx context.Context, dir, taskID, status string) error {
	return r.edit(ctx, dir, taskID, "-s", status)
}

// SetPriority sets a task's priority.
func (r *Runner) SetPriority(ctx context.Context, dir, taskID, priority string) error {
	return r.edit(ctx, dir, taskID, "--priority", priority)
}

// SetAssignee replaces a task's assignee.
//
// From 2.0 the CLI refuses to replace somebody who is already there until the
// command is repeated with a revision it prints. That refusal comes back from
// here as it is: a caller that has not shown anybody the current holder has no
// business overriding it. One that has uses Reassign.
func (r *Runner) SetAssignee(ctx context.Context, dir, taskID, assignee string) error {
	return r.edit(ctx, dir, taskID, r.assigneeArgs(assignee)...)
}

// Reassign replaces a task's assignee on behalf of a person who can see who
// holds it now.
//
// The confirmation 2.0 asks for is "look at the holder, then say so again",
// and someone typing over a name in a field has done both. The revision is the
// CLI's own, so a task that changes hands between the two calls is still
// refused.
func (r *Runner) Reassign(ctx context.Context, dir, taskID, assignee string) error {
	args := r.assigneeArgs(assignee)
	err := r.edit(ctx, dir, taskID, args...)
	var refused *CommandError
	if !errors.As(err, &refused) {
		return err
	}
	match := takeOver.FindStringSubmatch(refused.Stderr + refused.Stdout)
	if match == nil {
		return err
	}
	return r.edit(ctx, dir, taskID, append(args, "--take-over", match[1])...)
}

var takeOver = regexp.MustCompile(`--take-over ([0-9a-f]+)`)

// assigneeArgs says "nobody" the way this CLI understands it: 2.0 rejects an
// empty value and has a flag for it, 1.x has only the empty value.
func (r *Runner) assigneeArgs(assignee string) []string {
	if strings.TrimSpace(assignee) == "" && r.AtLeast(versionTwo) {
		return []string{"--clear-assignees"}
	}
	return []string{"-a", assignee}
}

// SetMilestone assigns a task to a milestone.
func (r *Runner) SetMilestone(ctx context.Context, dir, taskID, milestone string) error {
	if strings.TrimSpace(milestone) == "" {
		return r.edit(ctx, dir, taskID, "--clear-milestone")
	}
	return r.edit(ctx, dir, taskID, "-m", milestone)
}

// AddLabel adds a label without touching the others.
func (r *Runner) AddLabel(ctx context.Context, dir, taskID, label string) error {
	return r.edit(ctx, dir, taskID, "--add-label", label)
}

// RemoveLabel removes one label without touching the others.
func (r *Runner) RemoveLabel(ctx context.Context, dir, taskID, label string) error {
	return r.edit(ctx, dir, taskID, "--remove-label", label)
}

// CheckAcceptanceCriterion ticks a criterion by its 1-based index.
//
// That index is the CLI's own handle and is renumbered whenever criteria are
// inserted or removed, so it is only valid for the revision of the file the
// caller just read.
func (r *Runner) CheckAcceptanceCriterion(ctx context.Context, dir, taskID string, index int) error {
	return r.edit(ctx, dir, taskID, "--check-ac", fmt.Sprint(index))
}

// UncheckAcceptanceCriterion unticks a criterion by its 1-based index.
func (r *Runner) UncheckAcceptanceCriterion(ctx context.Context, dir, taskID string, index int) error {
	return r.edit(ctx, dir, taskID, "--uncheck-ac", fmt.Sprint(index))
}

// CreateDraft captures a note into a project's drafts.
//
// Drafts stay off the board by design, which is what makes capture cheap.
//
// It goes through `task create --draft` rather than `draft create`, because
// the two commands do not take the same fields: `draft create` knows title,
// body, labels and assignee, while `task create --draft` also takes priority,
// type, milestone, acceptance criteria, a parent and dependencies, and writes
// the same file. Using one path means a draft can hold everything the format
// allows it to.
func (r *Runner) CreateDraft(ctx context.Context, dir string, draft NewTask) (string, error) {
	draft.Draft = true
	return r.CreateTask(ctx, dir, draft)
}

// PromoteDraft turns a draft into a task: the file moves into tasks/, the id
// changes from DRAFT-n to the next task id, and the status becomes the
// project's first. The capture date is kept.
func (r *Runner) PromoteDraft(ctx context.Context, dir, draftID string) error {
	_, err := r.Exec(ctx, dir, "draft", "promote", draftID)
	return err
}

// AddMilestone creates a milestone and returns its id.
func (r *Runner) AddMilestone(ctx context.Context, dir, name, description string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", fmt.Errorf("a milestone needs a name")
	}
	args := []string{"milestone", "add", name}
	args = appendIf(args, "-d", description)

	out, err := r.Exec(ctx, dir, args...)
	if err != nil {
		return "", err
	}
	return milestoneID.FindString(out), nil
}

var milestoneID = regexp.MustCompile(`(?i)\bm-[0-9]+`)

// RenameMilestone renames a milestone, keeping its id.
//
// The tasks that point at it are updated by default, and that is left on: a
// milestone renamed while its tasks still name the old one is a rename that
// only half happened.
func (r *Runner) RenameMilestone(ctx context.Context, dir, from, to string) error {
	_, err := r.Exec(ctx, dir, "milestone", "rename", from, to)
	return err
}

// ArchiveMilestone moves a milestone into archive/milestones and leaves the
// tasks pointing at it exactly as they are.
func (r *Runner) ArchiveMilestone(ctx context.Context, dir, name string) error {
	_, err := r.Exec(ctx, dir, "milestone", "archive", name)
	return err
}

// TaskHandling is what becomes of the tasks when a milestone is removed.
type TaskHandling string

// The three the CLI offers.
const (
	// HandlingClear empties the milestone field on every task that named it.
	HandlingClear TaskHandling = "clear"
	// HandlingKeep leaves the tasks pointing at a milestone that is no longer
	// in the active list.
	HandlingKeep TaskHandling = "keep"
	// HandlingReassign moves them to another milestone.
	HandlingReassign TaskHandling = "reassign"
)

// RemoveMilestone removes a milestone and decides what happens to its tasks.
//
// It archives the file exactly as ArchiveMilestone does - measured, not
// assumed: both end up in archive/milestones. The difference between them is
// entirely in what they do to the tasks, which is why the choice has to be
// made explicitly rather than hidden behind a word.
func (r *Runner) RemoveMilestone(
	ctx context.Context, dir, name string, handling TaskHandling, reassignTo string,
) error {
	if handling == HandlingReassign && strings.TrimSpace(reassignTo) == "" {
		return fmt.Errorf("reassigning needs a milestone to reassign to")
	}
	args := []string{"milestone", "remove", name, "--task-handling", string(handling)}
	if handling == HandlingReassign {
		args = append(args, "--reassign-to", reassignTo)
	}
	_, err := r.Exec(ctx, dir, args...)
	return err
}

// NewDocument is what `backlog doc create` accepts.
//
// No content: the command does not take any. A document is created empty and
// filled by a second call, which is why CreateDocument returns the id.
type NewDocument struct {
	Title string
	// Type is readme, guide, specification or other. Empty lets the CLI
	// choose its own default rather than Muster inventing one.
	Type string
	// Path is a docs-relative sub-path. Absolute paths and .. are rejected by
	// the CLI itself.
	Path string
}

// CreateDocument creates an empty document and returns its id.
func (r *Runner) CreateDocument(ctx context.Context, dir string, doc NewDocument) (string, error) {
	title := strings.TrimSpace(doc.Title)
	if title == "" {
		return "", fmt.Errorf("a document needs a title")
	}
	args := []string{"doc", "create", title, "--plain"}
	if r.HasDocumentTypes() {
		args = appendIf(args, "-t", doc.Type)
	}
	args = appendIf(args, "-p", doc.Path)

	out, err := r.Exec(ctx, dir, args...)
	if err != nil {
		return "", err
	}
	return documentIDFrom(out), nil
}

// documentID finds a doc id in the CLI's own output.
var documentID = regexp.MustCompile(`(?i)\bdoc-[0-9]+`)

func documentIDFrom(out string) string {
	return documentID.FindString(out)
}

// DocumentEdit is what `backlog doc update` changes. Empty fields are left
// alone; Content replaces the whole body, which is the only form the command
// takes.
type DocumentEdit struct {
	Title   string
	Type    string
	Tags    []string
	Content string
	// SetContent distinguishes "leave the body alone" from "make it empty".
	SetContent bool
}

// HasDocumentTypes reports whether documents have a type at all. 2.0 removed
// the field along with the flag that set it, and rejects the flag.
func (r *Runner) HasDocumentTypes() bool { return !r.AtLeast(versionTwo) }

// UpdateDocument changes a document.
//
// The command is `doc update` in 1.x and `doc edit` in 2.0, with no version
// that accepts both.
func (r *Runner) UpdateDocument(ctx context.Context, dir, docID string, edit DocumentEdit) error {
	if strings.TrimSpace(docID) == "" {
		return fmt.Errorf("no document id given")
	}
	two := r.AtLeast(versionTwo)
	verb, tagsFlag := "update", "--tags"
	if two {
		verb, tagsFlag = "edit", "--label"
	}
	args := []string{"doc", verb, docID}
	args = appendIf(args, "--title", edit.Title)
	if r.HasDocumentTypes() {
		args = appendIf(args, "-t", edit.Type)
	}
	if tags := joinValues(edit.Tags); tags != "" {
		args = append(args, tagsFlag, tags)
	}
	switch {
	case edit.SetContent && two && strings.TrimSpace(edit.Content) == "":
		// 2.0 refuses blank content and has a flag for meaning it.
		args = append(args, "--clear-content")
	case edit.SetContent:
		args = append(args, "--content", edit.Content)
	}
	if len(args) == 3 {
		return fmt.Errorf("nothing to change")
	}
	_, err := r.Exec(ctx, dir, args...)
	return err
}

// CreateDecision creates a decision and returns its id.
//
// The status is free-form and defaults to proposed. The body cannot be set:
// the CLI writes a skeleton with Context, Decision and Consequences headings
// and offers no command to fill them - there is no `decision update`.
func (r *Runner) CreateDecision(ctx context.Context, dir, title, status string) (string, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return "", fmt.Errorf("a decision needs a title")
	}
	args := []string{"decision", "create", title, "--plain"}
	args = appendIf(args, "-s", status)

	out, err := r.Exec(ctx, dir, args...)
	if err != nil {
		return "", err
	}
	return decisionID.FindString(out), nil
}

var decisionID = regexp.MustCompile(`(?i)\bdecision-[0-9]+`)

// joinValues renders a list the way the CLI takes one.
func joinValues(values []string) string { return strings.Join(trimmed(values), ",") }

// AddComment appends a comment to a task.
//
// The author is optional and omitted when empty, which is what the CLI does
// with it: the file gets no author line at all rather than a placeholder. An
// unsigned comment is a real state, not a failure to record one.
func (r *Runner) AddComment(ctx context.Context, dir, taskID, text, author string) error {
	if strings.TrimSpace(text) == "" {
		return fmt.Errorf("a comment needs something in it")
	}
	args := []string{"--comment", text}
	if who := strings.TrimSpace(author); who != "" {
		args = append(args, "--comment-author", who)
	}
	return r.edit(ctx, dir, taskID, args...)
}

// SetDependencies replaces a task's dependency list.
//
// The CLI checks that each id exists in the project and refuses the whole
// edit naming the ones it could not find, so nothing partial is written.
func (r *Runner) SetDependencies(ctx context.Context, dir, taskID string, ids []string) error {
	if len(trimmed(ids)) == 0 {
		return r.edit(ctx, dir, taskID, "--clear-deps")
	}
	return r.edit(ctx, dir, taskID, "--dep", strings.Join(trimmed(ids), ","))
}

// SetReferences replaces a task's references. Empty clears them.
func (r *Runner) SetReferences(ctx context.Context, dir, taskID string, refs []string) error {
	if len(trimmed(refs)) == 0 {
		return r.edit(ctx, dir, taskID, "--clear-refs")
	}
	args := []string{}
	for _, ref := range trimmed(refs) {
		args = append(args, "--ref", ref)
	}
	return r.edit(ctx, dir, taskID, args...)
}

// SetDocumentation replaces a task's documentation links. Empty clears them.
func (r *Runner) SetDocumentation(ctx context.Context, dir, taskID string, docs []string) error {
	if len(trimmed(docs)) == 0 {
		return r.edit(ctx, dir, taskID, "--clear-docs")
	}
	args := []string{}
	for _, doc := range trimmed(docs) {
		args = append(args, "--doc", doc)
	}
	return r.edit(ctx, dir, taskID, args...)
}

// ErrCannotClear reports a field the CLI can set but not empty.
var ErrCannotClear = errors.New("this field cannot be cleared")

// SetModifiedFiles replaces a task's modified-file list.
//
// It cannot empty one. Measured on 1.50.1: there is no --clear-modified-files,
// and --modified-file "" exits 0 having changed nothing - a silent no-op, the
// worst of the three possible answers. Refusing here is what keeps the
// interface from offering a control that does nothing.
func (r *Runner) SetModifiedFiles(ctx context.Context, dir, taskID string, files []string) error {
	kept := trimmed(files)
	if len(kept) == 0 {
		return fmt.Errorf("%w: modified_files", ErrCannotClear)
	}
	args := []string{}
	for _, file := range kept {
		args = append(args, "--modified-file", file)
	}
	return r.edit(ctx, dir, taskID, args...)
}

// SetOrdinal sets a task's manual ordering value.
func (r *Runner) SetOrdinal(ctx context.Context, dir, taskID string, ordinal int) error {
	return r.edit(ctx, dir, taskID, "--ordinal", fmt.Sprint(ordinal))
}

// NonEmpty drops blanks, so an interface that renders an empty row does not
// write one. Exported because a caller has to know whether a list is empty
// before deciding whether the CLI can express what it wants.
func NonEmpty(values []string) []string { return trimmed(values) }

// trimmed drops blanks, so an interface that renders an empty row does not
// write one.
func trimmed(values []string) []string {
	var kept []string
	for _, value := range values {
		if v := strings.TrimSpace(value); v != "" {
			kept = append(kept, v)
		}
	}
	return kept
}

// CompleteTask takes a finished task off the board.
//
// Until 1.54.0 that was a command of its own, which moved the file into
// completed/ and refused anything short of the project's own last declared
// status - not the literal word "Done". 1.54.0 removed it: `task archive` is
// the one way off the board now, and it takes a task in any status. So the
// refusal is no longer the CLI's to make, and a caller that means "finished"
// has to check that itself.
func (r *Runner) CompleteTask(ctx context.Context, dir, taskID string) error {
	if r.AtLeast(completeRemoved) {
		return r.ArchiveTask(ctx, dir, taskID)
	}
	_, err := r.Exec(ctx, dir, "task", "complete", taskID)
	return err
}

// ArchiveTask moves a task into archive/tasks.
//
// Archiving is Backlog.md's soft delete: the file stays, the board stops
// showing it, and the id becomes free for reuse - which is why archived ids
// collide with live ones and identity is never the id alone.
func (r *Runner) ArchiveTask(ctx context.Context, dir, taskID string) error {
	_, err := r.Exec(ctx, dir, "task", "archive", taskID)
	return err
}

// DemoteTask sends a task back to drafts.
//
// The only way back: `task edit -s Draft` is refused, because Draft is not one
// of a project's configured statuses. This is a separate command precisely
// because it moves the file.
func (r *Runner) DemoteTask(ctx context.Context, dir, taskID string) error {
	_, err := r.Exec(ctx, dir, "task", "demote", taskID)
	return err
}

// ArchiveDraft moves a draft into archive/drafts.
//
// This is what discarding is: Backlog.md has no delete, and inventing one by
// removing the file would be Muster writing to a project behind the CLI's
// back. The note stays recoverable, which is the right default for something
// captured in a hurry.
func (r *Runner) ArchiveDraft(ctx context.Context, dir, draftID string) error {
	_, err := r.Exec(ctx, dir, "draft", "archive", draftID)
	return err
}

// InitOptions configures `backlog init`.
//
// Every prompt that command asks has a corresponding flag, which is what lets
// the interface put a form over it rather than emulate a dialogue.
type InitOptions struct {
	// Name defaults to the folder name when empty.
	Name string
	// BacklogDir is "backlog", ".backlog" or a project-relative path.
	BacklogDir string
	// ConfigLocation is "folder" or "root".
	ConfigLocation string
	// TaskPrefix defaults to "task".
	TaskPrefix string
	// ZeroPaddedIDs is the number of digits, 0 to disable.
	ZeroPaddedIDs int
	// NoGit initialises without git integration, for folders that are not
	// repositories.
	NoGit bool
	// AgentInstructions is the comma-separated list, or "none".
	AgentInstructions string
	// IntegrationMode is "cli", "mcp" or "none".
	IntegrationMode string
}

// ErrConflictingInitOptions reports a combination the CLI refuses.
var ErrConflictingInitOptions = errors.New("conflicting init options")

// Init runs `backlog init` in a folder.
//
// The combination checked below is a real constraint of the CLI rather than a
// preference: 1.48.0 rejects agent instructions when AI integration is turned
// off. Catching it here means the UI can prevent the combination instead of
// showing the user a failure after the fact.
func (r *Runner) Init(ctx context.Context, dir string, opts InitOptions) error {
	if opts.IntegrationMode == "none" && opts.AgentInstructions != "" {
		return fmt.Errorf(
			"%w: agent instructions cannot be chosen when AI integration is none",
			ErrConflictingInitOptions)
	}

	args := []string{"init"}
	if strings.TrimSpace(opts.Name) != "" {
		args = append(args, opts.Name)
	}
	// --defaults answers every prompt this call does not set explicitly, which
	// is what keeps init non-interactive.
	args = append(args, "--defaults")

	if opts.BacklogDir != "" {
		args = append(args, "--backlog-dir", opts.BacklogDir)
	}
	if opts.ConfigLocation != "" {
		args = append(args, "--config-location", opts.ConfigLocation)
	}
	if opts.TaskPrefix != "" {
		args = append(args, "--task-prefix", opts.TaskPrefix)
	}
	if opts.ZeroPaddedIDs > 0 {
		args = append(args, "--zero-padded-ids", fmt.Sprint(opts.ZeroPaddedIDs))
	}
	if opts.NoGit {
		args = append(args, "--no-git")
	}
	args = append(args, r.integrationArgs(opts)...)

	_, err := r.Exec(ctx, dir, args...)
	return err
}

// integrationArgs says what to do about agents in this CLI's own words.
//
// 2.0 removed the MCP server and the choice of files, and with them both
// flags: what is left is whether AGENTS.md gets a section or not.
func (r *Runner) integrationArgs(opts InitOptions) []string {
	if r.AtLeast(versionTwo) {
		if opts.IntegrationMode == "none" || opts.AgentInstructions == "none" {
			return []string{"--no-agent-instructions"}
		}
		return nil
	}
	args := appendIf(nil, "--agent-instructions", opts.AgentInstructions)
	return appendIf(args, "--integration-mode", opts.IntegrationMode)
}

// edit is the shared shape of every task mutation.
func (r *Runner) edit(ctx context.Context, dir, taskID string, args ...string) error {
	if strings.TrimSpace(taskID) == "" {
		return fmt.Errorf("no task id given")
	}
	full := append([]string{"task", "edit", taskID}, args...)
	_, err := r.Exec(ctx, dir, full...)
	return err
}

// NewTask is everything the create form can set.
//
// Only Title is required; the CLI applies each project's own defaults for the
// rest, which is why nothing here carries a default of its own.
type NewTask struct {
	Title       string
	Description string
	Status      string
	Priority    string
	Type        string
	Milestone   string
	Assignee    string
	Labels      []string
	// AcceptanceCriteria are added as individual items, in order.
	AcceptanceCriteria []string
	// Parent makes this a subtask of an existing task.
	Parent string
	// DependsOn are task ids in the same project.
	DependsOn []string
	// References are links or file paths the task points at, including the
	// files stored under the project's assets folder.
	References []string
	// Draft writes the file into drafts/ instead of tasks/, with a DRAFT id
	// and status Draft.
	//
	// `task create --draft` takes the whole field surface below, which
	// `draft create` does not: that command knows only title, body, labels
	// and assignee. Everything a draft is allowed to carry is therefore
	// created through here.
	Draft bool
}

// CreateTask creates a task and returns the id the CLI assigned.
//
// The id comes back from the CLI rather than being predicted: generation
// handles collisions and zero-padding per project, and guessing it would be
// the first step towards owning the format.
func (r *Runner) CreateTask(ctx context.Context, dir string, task NewTask) (string, error) {
	if strings.TrimSpace(task.Title) == "" {
		return "", fmt.Errorf("a task needs a title")
	}

	args := []string{"task", "create", task.Title, "--plain"}
	if task.Draft {
		args = append(args, "--draft")
	}
	args = appendIf(args, "-d", task.Description)
	// A draft's status is Draft and the CLI rejects any other, so it is not
	// passed for one at all.
	if !task.Draft {
		args = appendIf(args, "-s", task.Status)
	}
	args = appendIf(args, "--priority", task.Priority)
	args = appendIf(args, "--type", task.Type)
	args = appendIf(args, "-m", task.Milestone)
	args = appendIf(args, "-a", task.Assignee)
	args = appendIf(args, "-p", task.Parent)
	if len(task.Labels) > 0 {
		args = append(args, "-l", strings.Join(task.Labels, ","))
	}
	if len(task.DependsOn) > 0 {
		args = append(args, "--dep", strings.Join(task.DependsOn, ","))
	}
	for _, criterion := range task.AcceptanceCriteria {
		if strings.TrimSpace(criterion) != "" {
			args = append(args, "--ac", criterion)
		}
	}
	for _, ref := range trimmed(task.References) {
		args = append(args, "--ref", ref)
	}

	out, err := r.Exec(ctx, dir, args...)
	if err != nil {
		return "", err
	}
	return taskIDFrom(out), nil
}

// SetTitle renames a task.
func (r *Runner) SetTitle(ctx context.Context, dir, taskID, title string) error {
	if strings.TrimSpace(title) == "" {
		return fmt.Errorf("a task needs a title")
	}
	return r.edit(ctx, dir, taskID, "-t", title)
}

// SetDescription replaces a task's description.
func (r *Runner) SetDescription(ctx context.Context, dir, taskID, text string) error {
	return r.edit(ctx, dir, taskID, "-d", text)
}

// SetPlan replaces a task's implementation plan.
func (r *Runner) SetPlan(ctx context.Context, dir, taskID, text string) error {
	return r.edit(ctx, dir, taskID, "--plan", text)
}

// SetNotes replaces a task's implementation notes.
func (r *Runner) SetNotes(ctx context.Context, dir, taskID, text string) error {
	return r.edit(ctx, dir, taskID, "--notes", text)
}

// SetAcceptanceCriteria replaces the whole acceptance-criteria list.
//
// Replacing wholesale rather than patching item by item is what makes adding,
// removing and reordering one operation, and it keeps the per-item indexes -
// which the CLI renumbers on every insertion - out of the interface entirely.
func (r *Runner) SetAcceptanceCriteria(ctx context.Context, dir, taskID string, items []string) error {
	args := []string{"task", "edit", taskID}
	kept := 0
	for _, item := range items {
		if strings.TrimSpace(item) == "" {
			continue
		}
		args = append(args, "--acceptance-criteria", item)
		kept++
	}
	if kept == 0 {
		args = append(args, "--clear-ac")
	}
	_, err := r.Exec(ctx, dir, args...)
	return err
}

// appendIf adds a flag only when its value is set, so an untouched field in a
// form does not become an instruction to clear anything.
func appendIf(args []string, flag, value string) []string {
	if strings.TrimSpace(value) == "" {
		return args
	}
	return append(args, flag, value)
}

// idPattern matches a Backlog.md id. The prefix is per-project configuration,
// so it is matched as any word rather than assumed to be TASK.
var idPattern = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9]*-\d+(?:\.\d+)*$`)

// taskIDFrom picks the created id out of the CLI's plain output.
func taskIDFrom(out string) string {
	for _, field := range strings.Fields(out) {
		candidate := strings.Trim(field, ":,.")
		if idPattern.MatchString(candidate) {
			return strings.ToUpper(candidate)
		}
	}
	return ""
}

// TaskChange is a set of fields to change on one task in a single command.
//
// A pointer means "the caller said something about this field"; nil means
// leave it alone. That distinction only matters for the milestone, where a set
// empty string is a real instruction - clear it - rather than the absence of
// one, but status and priority follow the same shape so the struct reads the
// same way throughout.
//
// The point of the type is that `task edit` takes all of these at once and
// validates them all before writing anything: an edit carrying a good status
// and a bad priority exits 1 and leaves the file untouched. So one change to
// one task is one command, and it either lands whole or not at all.
type TaskChange struct {
	Status    *string
	Priority  *string
	Milestone *string
	// AddLabels and RemoveLabels combine in one command, and neither
	// disturbs the labels it does not name.
	AddLabels    []string
	RemoveLabels []string
}

// Empty reports whether the change asks for nothing.
func (c TaskChange) Empty() bool {
	return c.Status == nil && c.Priority == nil && c.Milestone == nil &&
		len(c.AddLabels) == 0 && len(c.RemoveLabels) == 0
}

// EditTask applies a whole change to one task in one command.
//
// It refuses an empty change rather than running one: an edit that asks for
// nothing still rewrites the file's updated_date, which would make a mistaken
// bulk run look like work.
func (r *Runner) EditTask(ctx context.Context, dir, taskID string, change TaskChange) error {
	if change.Empty() {
		return fmt.Errorf("nothing to change")
	}

	var args []string
	if change.Status != nil {
		args = append(args, "-s", *change.Status)
	}
	if change.Priority != nil {
		args = append(args, "--priority", *change.Priority)
	}
	if change.Milestone != nil {
		if strings.TrimSpace(*change.Milestone) == "" {
			args = append(args, "--clear-milestone")
		} else {
			args = append(args, "-m", *change.Milestone)
		}
	}
	for _, label := range change.AddLabels {
		args = appendIf(args, "--add-label", label)
	}
	for _, label := range change.RemoveLabels {
		args = appendIf(args, "--remove-label", label)
	}

	return r.edit(ctx, dir, taskID, args...)
}
