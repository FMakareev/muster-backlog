package app_test

import (
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/FMakareev/muster-backlog/internal/app"
	"github.com/FMakareev/muster-backlog/internal/testcli"
)

func TestStorePastedFileLandsUnderTheProjectsAssets(t *testing.T) {
	one := newProject(t, "one", nil)
	s := startService(t, withRegistry(t, one))

	got := s.StorePastedFile(one, app.PastedFile{
		Name: "image.png",
		Data: base64.StdEncoding.EncodeToString([]byte("PNG")),
	})
	if !got.OK {
		t.Fatalf("StorePastedFile: %+v", got.Problem)
	}
	if !strings.HasPrefix(got.Ref, "assets/images/") || got.Kind != "image" || got.Name != "image.png" {
		t.Errorf("result = %+v", got)
	}
	body, err := os.ReadFile(filepath.Join(one, "backlog", filepath.FromSlash(got.Ref)))
	if err != nil || string(body) != "PNG" {
		t.Errorf("stored body = %q, %v", body, err)
	}
}

func TestStorePastedFileRefusesWhatItCannotUse(t *testing.T) {
	one := newProject(t, "one", nil)
	s := startService(t, withRegistry(t, one))

	if got := s.StorePastedFile(one, app.PastedFile{Name: "a.png", Data: "%%not base64%%"}); got.OK {
		t.Error("undecodable data was accepted")
	}
	if got := s.StorePastedFile(one, app.PastedFile{Name: "a.png", Data: ""}); got.OK {
		t.Error("an empty file was accepted")
	}
	got := s.StorePastedFile("/nowhere", app.PastedFile{
		Name: "a.png", Data: base64.StdEncoding.EncodeToString([]byte("x")),
	})
	if got.OK || got.Problem == nil || got.Problem.Kind != app.ProblemRegistry {
		t.Errorf("an unregistered project answered %+v", got)
	}
}

func TestStoreFileCopiesFromDisk(t *testing.T) {
	one := newProject(t, "one", nil)
	s := startService(t, withRegistry(t, one))
	source := filepath.Join(t.TempDir(), "take one.webm")
	if err := os.WriteFile(source, []byte("WEBM"), 0o644); err != nil {
		t.Fatal(err)
	}

	got := s.StoreFile(one, source)
	if !got.OK {
		t.Fatalf("StoreFile: %+v", got.Problem)
	}
	if !strings.HasPrefix(got.Ref, "assets/videos/") || got.Kind != "video" || got.Name != "take one.webm" {
		t.Errorf("result = %+v", got)
	}
	if got := s.StoreFile(one, filepath.Join(t.TempDir(), "missing.webm")); got.OK {
		t.Error("a missing source was accepted")
	} else if got.Problem == nil || !strings.Contains(got.Problem.Title, "could not be attached") {
		t.Errorf("problem = %+v", got.Problem)
	}
}

func TestServeAssetReadsOnlyARegisteredProjectsFolder(t *testing.T) {
	one := newProject(t, "one", nil)
	other := newProject(t, "other", nil)
	s := startService(t, withRegistry(t, one))
	for _, root := range []string{one, other} {
		dir := filepath.Join(root, "backlog", "assets", "images")
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "shot.png"), []byte("PNG "+root), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	handler := app.AssetMiddleware(s)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("frontend"))
	}))
	get := func(project, file string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		target := app.AssetRoute + "?" + url.Values{"project": {project}, "file": {file}}.Encode()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, target, nil))
		return w
	}

	if got := get(one, "assets/images/shot.png"); got.Code != http.StatusOK ||
		got.Body.String() != "PNG "+one || got.Header().Get("Content-Type") != "image/png" {
		t.Errorf("registered project: %d %q %q", got.Code, got.Body.String(), got.Header().Get("Content-Type"))
	}
	// The doc form resolves too, since a document writes ../assets/.
	if got := get(one, "../assets/images/shot.png"); got.Code != http.StatusOK {
		t.Errorf("doc form: %d", got.Code)
	}
	// A project that exists on disk but is not registered is not served:
	// the registry is the whole list of what this window may read.
	if got := get(other, "assets/images/shot.png"); got.Code != http.StatusNotFound {
		t.Errorf("unregistered project: %d", got.Code)
	}
	if got := get(one, "assets/../config.yml"); got.Code != http.StatusNotFound {
		t.Errorf("traversal: %d", got.Code)
	}
	if got := get(one, "assets/images/none.png"); got.Code != http.StatusNotFound {
		t.Errorf("missing: %d", got.Code)
	}

	// Everything else still reaches the frontend.
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/index.html", nil))
	if w.Body.String() != "frontend" {
		t.Errorf("the frontend was not served: %q", w.Body.String())
	}
}

func TestCaptureNoteKeepsTheFilesItWasGiven(t *testing.T) {
	testcli.Require(t)
	one := newProject(t, "one", nil)
	s := startService(t, withRegistry(t, one))

	result := s.CaptureNote(one, app.DraftEdit{
		Title:       "The board after a drop",
		Description: "![shot](assets/images/2026-09-26-shot-1a2b.png)",
		References:  []string{"assets/images/2026-09-26-shot-1a2b.png", "assets/videos/take.webm"},
	})
	if !result.OK {
		t.Fatalf("CaptureNote: %+v", result.Problem)
	}
	got := s.Drafts()
	if len(got) != 1 {
		t.Fatalf("got %d drafts", len(got))
	}
	if refs := strings.Join(got[0].Entity.References, ","); refs !=
		"assets/images/2026-09-26-shot-1a2b.png,assets/videos/take.webm" {
		t.Errorf("references = %q", refs)
	}

	// Rewriting the note carries them across, since the rewrite is a new
	// capture and a file lost on the way would be a file lost silently.
	revised := s.ReviseDraft(one, got[0].ID, app.DraftEdit{
		Title:      "The board after a drop, reworded",
		References: got[0].Entity.References,
	})
	if !revised.OK {
		t.Fatalf("ReviseDraft: %+v", revised.Problem)
	}
	got = s.Drafts()
	if len(got) != 1 || len(got[0].Entity.References) != 2 {
		t.Errorf("after rewrite: %d drafts, references %v", len(got), got[0].Entity.References)
	}
}

func TestCreateTaskKeepsTheFilesItWasGiven(t *testing.T) {
	testcli.Require(t)
	one := newProject(t, "one", nil)
	s := startService(t, withRegistry(t, one))

	result := s.CreateTask(app.NewTaskInput{
		Project:    one,
		Title:      "Fix the drop",
		References: []string{"assets/images/shot.png"},
	})
	if !result.OK {
		t.Fatalf("CreateTask: %+v", result.Problem)
	}
	tasks := s.Tasks(app.QueryInput{})
	if len(tasks) != 1 || strings.Join(tasks[0].Entity.References, ",") != "assets/images/shot.png" {
		t.Errorf("tasks = %+v", tasks)
	}
}
