package store_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/FMakareev/muster-backlog/internal/registry"
	"github.com/FMakareev/muster-backlog/internal/store"
)

// searchFixture is two projects whose ids are chosen to collide with text:
// a 42 that is a task in both, a 420 that begins with it, a project that
// zero-pads, a document and a milestone numbered 4, and bodies and titles
// that mention the numbers without being them.
func searchFixture(t *testing.T) *store.Store {
	t.Helper()
	root := t.TempDir()

	alpha := filepath.Join(root, "alpha", "backlog")
	for _, sub := range []string{"tasks", "drafts", "docs", "milestones"} {
		if err := os.MkdirAll(filepath.Join(alpha, sub), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	write(t, filepath.Join(alpha, "config.yml"), "project_name: Alpha\nstatuses: [\"To Do\", \"Done\"]\n")
	write(t, filepath.Join(alpha, "tasks", "task-4 - a.md"),
		"---\nid: TASK-4\ntitle: Four\nstatus: To Do\n---\n")
	write(t, filepath.Join(alpha, "tasks", "task-42 - b.md"),
		"---\nid: TASK-42\ntitle: The answer\nstatus: To Do\n---\n")
	write(t, filepath.Join(alpha, "tasks", "task-420 - c.md"),
		"---\nid: TASK-420\ntitle: Four hundred and twenty\nstatus: To Do\n---\n")
	write(t, filepath.Join(alpha, "tasks", "task-7 - d.md"),
		"---\nid: TASK-7\ntitle: Mentions 42 in the title\nstatus: To Do\n---\n")
	write(t, filepath.Join(alpha, "tasks", "task-8 - e.md"),
		"---\nid: TASK-8\ntitle: Depends on it\nstatus: To Do\n---\n\n"+
			"## Description\n\nBlocked by TASK-42, the answer, until then.\n")
	write(t, filepath.Join(alpha, "drafts", "draft-4 - f.md"),
		"---\nid: DRAFT-4\ntitle: A thought\nstatus: Draft\n---\n")
	write(t, filepath.Join(alpha, "docs", "doc-4 - g.md"),
		"---\nid: doc-4\ntitle: Guide\ntype: guide\n---\n")
	write(t, filepath.Join(alpha, "milestones", "m-4 - h.md"),
		"---\nid: m-4\ntitle: Fourth\n---\n")

	beta := filepath.Join(root, "beta", "backlog")
	if err := os.MkdirAll(filepath.Join(beta, "tasks"), 0o755); err != nil {
		t.Fatal(err)
	}
	write(t, filepath.Join(beta, "config.yml"),
		"project_name: Beta\nstatuses: [\"To Do\", \"Done\"]\nzero_padded_ids: 3\n")
	write(t, filepath.Join(beta, "tasks", "task-042 - a.md"),
		"---\nid: TASK-042\ntitle: Padded answer\nstatus: To Do\n---\n")
	write(t, filepath.Join(beta, "tasks", "task-042.1 - b.md"),
		"---\nid: TASK-042.1\ntitle: Padded subtask\nstatus: To Do\nparent_task_id: TASK-042\n---\n")

	regPath := filepath.Join(root, registry.FileName)
	write(t, regPath, "projects:\n  - path: "+filepath.Dir(alpha)+"\n    name: Alpha\n"+
		"  - path: "+filepath.Dir(beta)+"\n    name: Beta\n")
	reg, err := registry.LoadFrom(regPath)
	if err != nil {
		t.Fatalf("LoadFrom: %v", err)
	}
	s := store.New()
	s.Load(reg)
	return s
}

func ids(hits []store.Hit) []string {
	out := make([]string, 0, len(hits))
	for _, h := range hits {
		out = append(out, h.Item.ProjectName+":"+h.Item.Entity.ID)
	}
	return out
}

func TestSearchByNumberFindsTheTaskFirstInEveryProject(t *testing.T) {
	s := searchFixture(t)
	got := ids(s.Search("42", 20))
	want := []string{
		"Alpha:TASK-42", "Beta:TASK-042", // the id itself, padded or not
		"Alpha:TASK-420", "Beta:TASK-042.1", // ids that begin with it
		"Alpha:TASK-7", // a title containing the digits
		"Alpha:TASK-8", // a body mentioning the task
	}
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("Search(42) =\n  %v\nwant\n  %v", got, want)
	}
	for _, h := range s.Search("42", 2) {
		if h.Field != "id" {
			t.Errorf("%s matched by %s, want id", h.Item.Entity.ID, h.Field)
		}
	}
}

func TestSearchByIDAcceptsTheWaysAnIDIsWritten(t *testing.T) {
	s := searchFixture(t)
	for _, q := range []string{"task-42", "TASK-42", "#42", " 42 ", "042"} {
		got := ids(s.Search(q, 20))
		if len(got) < 2 || got[0] != "Alpha:TASK-42" || got[1] != "Beta:TASK-042" {
			t.Errorf("Search(%q) = %v, want TASK-42 then TASK-042 first", q, got)
		}
	}
	// A prefix names the kind, so a prefixed query does not bring up the
	// other kinds that share the number.
	if got := ids(s.Search("task-4", 20)); len(got) == 0 || got[0] != "Alpha:TASK-4" ||
		strings.Contains(strings.Join(got, " "), "doc-4") {
		t.Errorf("Search(task-4) = %v", got)
	}
	if got := ids(s.Search("doc-4", 20)); strings.Join(got, " ") != "Alpha:doc-4" {
		t.Errorf("Search(doc-4) = %v", got)
	}
	if got := ids(s.Search("m-4", 20)); strings.Join(got, " ") != "Alpha:m-4" {
		t.Errorf("Search(m-4) = %v", got)
	}
	if got := ids(s.Search("42.1", 20)); len(got) == 0 || got[0] != "Beta:TASK-042.1" {
		t.Errorf("Search(42.1) = %v", got)
	}
}

func TestSearchByBareNumberReachesEveryKindWithThatNumber(t *testing.T) {
	s := searchFixture(t)
	got := ids(s.Search("4", 20))
	exact := strings.Join(got[:4], " ")
	for _, id := range []string{"Alpha:TASK-4", "Alpha:DRAFT-4", "Alpha:doc-4", "Alpha:m-4"} {
		if !strings.Contains(exact, id) {
			t.Errorf("%s is not among the exact hits %v", id, got[:4])
		}
	}
	// Then what begins with 4, in both projects; a 7 whose title says
	// "Four" is text, and comes after all of them.
	rest := strings.Join(got[4:], " ")
	for _, id := range []string{"Alpha:TASK-42", "Alpha:TASK-420", "Beta:TASK-042"} {
		if !strings.Contains(rest, id) {
			t.Errorf("%s is missing from %v", id, got)
		}
	}
}

func TestSearchWordsStillRankTitlesThenIDsThenBodies(t *testing.T) {
	s := searchFixture(t)
	got := s.Search("answer", 20)
	fields := map[string]string{}
	for _, h := range got {
		fields[h.Item.Entity.ID] = h.Field
	}
	// Two titles say "answer" and one body does; the body comes last.
	if len(got) != 3 || fields["TASK-42"] != "title" || fields["TASK-042"] != "title" ||
		fields["TASK-8"] != "body" || got[2].Item.Entity.ID != "TASK-8" {
		t.Errorf("Search(answer) = %v / %v", ids(got), fields)
	}

	// "task" is in every id, and in one title ("Padded subtask"): the title
	// first, then every id, since the query is not id-shaped. Nothing is
	// left to bodies, because an entity appears once.
	got = s.Search("task", 20)
	if len(got) != 7 || got[0].Item.Entity.ID != "TASK-042.1" || got[0].Field != "title" {
		t.Fatalf("Search(task) = %v", ids(got))
	}
	for _, h := range got[1:] {
		if h.Field != "id" {
			t.Errorf("%s matched by %s, want id", h.Item.Entity.ID, h.Field)
		}
	}
}
