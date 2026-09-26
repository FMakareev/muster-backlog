package assets_test

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/FMakareev/muster-backlog/internal/assets"
)

var day = time.Date(2026, 9, 26, 12, 0, 0, 0, time.UTC)

func TestWriteStoresUnderTheKindsFolderWithAReadableName(t *testing.T) {
	dataDir := t.TempDir()

	got, err := assets.Write(dataDir, "Board after drop.PNG", strings.NewReader("png"), day)
	if err != nil {
		t.Fatalf("Write: %v", err)
	}
	// The reference is what goes into markdown: the folder Backlog.md names,
	// a date, the name as a slug, a tail, and the extension lowered.
	pattern := regexp.MustCompile(`^assets/images/2026-09-26-board-after-drop-[0-9a-f]{4}\.png$`)
	if !pattern.MatchString(got.Ref) {
		t.Errorf("ref = %q", got.Ref)
	}
	if got.Kind != assets.KindImage || got.Name != "Board after drop.PNG" {
		t.Errorf("kind/name = %q/%q", got.Kind, got.Name)
	}
	body, err := os.ReadFile(filepath.Join(dataDir, filepath.FromSlash(got.Ref)))
	if err != nil || string(body) != "png" {
		t.Errorf("stored body = %q, %v", body, err)
	}
}

func TestWriteSortsVideosAndOtherFilesIntoTheirOwnFolders(t *testing.T) {
	dataDir := t.TempDir()
	cases := map[string]string{
		"clip.webm":  "assets/videos/",
		"notes.pdf":  "assets/files/",
		"archive.7z": "assets/files/",
	}
	for name, prefix := range cases {
		got, err := assets.Write(dataDir, name, strings.NewReader("x"), day)
		if err != nil {
			t.Fatalf("Write %s: %v", name, err)
		}
		if !strings.HasPrefix(got.Ref, prefix) {
			t.Errorf("%s stored at %q, want under %s", name, got.Ref, prefix)
		}
	}
}

func TestWriteNeverReusesAName(t *testing.T) {
	dataDir := t.TempDir()
	seen := map[string]bool{}
	// Every pasted screenshot arrives as image.png, on the same day.
	for range 20 {
		got, err := assets.Write(dataDir, "image.png", strings.NewReader("x"), day)
		if err != nil {
			t.Fatalf("Write: %v", err)
		}
		if seen[got.Ref] {
			t.Fatalf("%q was handed out twice", got.Ref)
		}
		seen[got.Ref] = true
	}
}

func TestWriteMakesSomethingOfAHostileName(t *testing.T) {
	dataDir := t.TempDir()
	got, err := assets.Write(dataDir, "../../etc/passwd", strings.NewReader("x"), day)
	if err != nil {
		t.Fatalf("Write: %v", err)
	}
	if !strings.HasPrefix(got.Ref, "assets/files/2026-09-26-passwd-") {
		t.Errorf("ref = %q", got.Ref)
	}
	if _, err := os.Stat(filepath.Join(dataDir, "..", "..", "etc")); err == nil {
		t.Error("something was written outside the data directory")
	}
	if got, err := assets.Write(dataDir, "", strings.NewReader("x"), day); err != nil ||
		!strings.HasPrefix(got.Ref, "assets/files/2026-09-26-file-") {
		t.Errorf("empty name: ref = %q, err = %v", got.Ref, err)
	}
}

func TestCopyTakesAFileFromDiskUnderItsOwnName(t *testing.T) {
	dataDir := t.TempDir()
	source := filepath.Join(t.TempDir(), "recording.mp4")
	if err := os.WriteFile(source, []byte("mp4"), 0o644); err != nil {
		t.Fatal(err)
	}

	got, err := assets.Copy(dataDir, source, day)
	if err != nil {
		t.Fatalf("Copy: %v", err)
	}
	if !strings.HasPrefix(got.Ref, "assets/videos/2026-09-26-recording-") || got.Kind != assets.KindVideo {
		t.Errorf("ref/kind = %q/%q", got.Ref, got.Kind)
	}
	if _, err := os.Stat(source); err != nil {
		t.Error("the source was moved rather than copied")
	}

	if _, err := assets.Copy(dataDir, t.TempDir(), day); err == nil {
		t.Error("a folder was accepted")
	}
	if _, err := assets.Copy(dataDir, filepath.Join(dataDir, "missing.png"), day); err == nil {
		t.Error("a missing file was accepted")
	}
}

func TestNormaliseAcceptsBothWrittenFormsAndNothingElse(t *testing.T) {
	good := map[string]string{
		"assets/images/a.png":    "assets/images/a.png",
		"../assets/images/a.png": "assets/images/a.png",
		"./assets/a.png":         "assets/a.png",
		" assets/uml/d.svg ":     "assets/uml/d.svg",
	}
	for in, want := range good {
		got, err := assets.Normalise(in)
		if err != nil || got != want {
			t.Errorf("Normalise(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	bad := []string{
		"", "assets", "assets/", "/assets/a.png", "../../assets/a.png",
		"assets/../config.yml", "assets/images/../../tasks/x.md",
		"https://example.com/assets/a.png", "docs/a.png", "assets\\a.png",
		"tasks/assets/a.png", "assetsx/a.png",
	}
	for _, in := range bad {
		if got, err := assets.Normalise(in); err == nil {
			t.Errorf("Normalise(%q) = %q, want a refusal", in, got)
		}
	}
}

func TestResolveStaysInsideTheAssetsFolder(t *testing.T) {
	dataDir := t.TempDir()
	got, err := assets.Resolve(dataDir, "assets/images/a.png")
	if err != nil || got != filepath.Join(dataDir, "assets", "images", "a.png") {
		t.Errorf("Resolve = %q, %v", got, err)
	}
	for _, ref := range []string{"assets/../config.yml", "../../assets/a.png", "/etc/passwd"} {
		if got, err := assets.Resolve(dataDir, ref); err == nil {
			t.Errorf("Resolve(%q) = %q, want a refusal", ref, got)
		}
	}
}

func TestServeAnswersWithTheFileAndItsType(t *testing.T) {
	dataDir := t.TempDir()
	dir := filepath.Join(dataDir, "assets", "images")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "shot.png"), []byte("PNG"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dataDir, "config.yml"), []byte("secret"), 0o644); err != nil {
		t.Fatal(err)
	}

	serve := func(ref string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		assets.Serve(w, httptest.NewRequest(http.MethodGet, "/", nil), dataDir, ref)
		return w
	}

	ok := serve("assets/images/shot.png")
	if ok.Code != http.StatusOK || ok.Body.String() != "PNG" {
		t.Errorf("status %d, body %q", ok.Code, ok.Body.String())
	}
	if got := ok.Header().Get("Content-Type"); got != "image/png" {
		t.Errorf("content type %q", got)
	}

	// Missing, a folder, and every way out of the folder look the same from
	// outside: the answer must not say which.
	for _, ref := range []string{
		"assets/images/other.png", "assets/images", "assets/../config.yml",
		"../../config.yml", "config.yml",
	} {
		if got := serve(ref); got.Code != http.StatusNotFound {
			t.Errorf("Serve(%q) = %d, want 404", ref, got.Code)
		} else if strings.Contains(got.Body.String(), "secret") {
			t.Errorf("Serve(%q) leaked the file", ref)
		}
	}
}

func TestKindAndContentTypeByExtension(t *testing.T) {
	cases := map[string]struct {
		kind assets.Kind
		typ  string
	}{
		"a.PNG":  {assets.KindImage, "image/png"},
		"a.webp": {assets.KindImage, "image/webp"},
		"a.webm": {assets.KindVideo, "video/webm"},
		"a.MOV":  {assets.KindVideo, "video/quicktime"},
		"a.pdf":  {assets.KindFile, "application/pdf"},
		"a.bin":  {assets.KindFile, "application/octet-stream"},
		"a":      {assets.KindFile, "application/octet-stream"},
	}
	for name, want := range cases {
		if got := assets.KindOf(name); got != want.kind {
			t.Errorf("KindOf(%q) = %q, want %q", name, got, want.kind)
		}
		if got := assets.ContentType(name); got != want.typ {
			t.Errorf("ContentType(%q) = %q, want %q", name, got, want.typ)
		}
	}
}
