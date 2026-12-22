// Package assets stores and serves the files a task points at.
//
// Backlog.md keeps them under `backlog/assets`, anywhere below it, and a task
// refers to one as `assets/<relative path>` - the form its own guidelines
// document and its browser serves. There is no CLI command for the file
// itself: the documented workflow is to copy it into the folder and then
// reference it through the CLI. So the copy here is a direct write, the one
// kind the format has no writer for, and the reference still goes through
// the CLI like every other change.
package assets

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// Dir is the folder under the data directory, and the first segment of every
// reference.
const Dir = "assets"

// Kind is what a file is for the interface: an image is shown inline, a
// video and anything else are linked.
type Kind string

// The kinds a stored file can be.
const (
	KindImage Kind = "image"
	KindVideo Kind = "video"
	KindFile  Kind = "file"
)

// The types Backlog.md's own server knows, plus the video formats a
// screen recorder produces. Anything else is served as bytes.
var contentTypes = map[string]string{
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".gif":  "image/gif",
	".svg":  "image/svg+xml",
	".webp": "image/webp",
	".avif": "image/avif",
	".webm": "video/webm",
	".mp4":  "video/mp4",
	".mov":  "video/quicktime",
	".mkv":  "video/x-matroska",
	".pdf":  "application/pdf",
	".txt":  "text/plain; charset=utf-8",
	".md":   "text/markdown; charset=utf-8",
	".json": "application/json",
}

// KindOf classifies a file by its extension.
func KindOf(name string) Kind {
	switch strings.SplitN(ContentType(name), "/", 2)[0] {
	case "image":
		return KindImage
	case "video":
		return KindVideo
	default:
		return KindFile
	}
}

// ContentType is the media type a file is served with.
func ContentType(name string) string {
	if t, ok := contentTypes[strings.ToLower(filepath.Ext(name))]; ok {
		return t
	}
	return "application/octet-stream"
}

// folder is the subfolder a kind is stored in. Backlog.md's own example is
// `assets/images/`; the other two follow the same shape.
func folder(kind Kind) string {
	switch kind {
	case KindImage:
		return "images"
	case KindVideo:
		return "videos"
	default:
		return "files"
	}
}

// Stored describes a file after it has been written.
type Stored struct {
	// Ref is the reference to write into markdown and `references`:
	// `assets/images/2026-09-26-shot-1a2b.png`.
	Ref string `json:"ref"`
	// Name is the file's name as it was given, for the link text.
	Name string `json:"name"`
	// Kind says how the interface should show it.
	Kind Kind `json:"kind"`
}

// Write stores content under the data directory and says how to refer to it.
//
// The file is named from the date, the name it came with and a short random
// tail, so two screenshots called `image.png` pasted the same day do not
// collide and a name can never be guessed into overwriting another: the file
// is created exclusively, and a clash is retried with a new tail.
func Write(dataDir, name string, content io.Reader, now time.Time) (Stored, error) {
	kind := KindOf(name)
	dir := filepath.Join(dataDir, Dir, folder(kind))
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return Stored{}, err
	}

	base := slug(name)
	ext := strings.ToLower(filepath.Ext(name))
	for range 8 {
		file := now.Format("2006-01-02") + "-" + base + "-" + tail() + ext
		target := filepath.Join(dir, file)
		out, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return Stored{}, err
		}
		if _, err := io.Copy(out, content); err != nil {
			_ = out.Close()
			_ = os.Remove(target)
			return Stored{}, err
		}
		if err := out.Close(); err != nil {
			_ = os.Remove(target)
			return Stored{}, err
		}
		return Stored{
			Ref:  path.Join(Dir, folder(kind), file),
			Name: strings.TrimSpace(filepath.Base(name)),
			Kind: kind,
		}, nil
	}
	return Stored{}, fmt.Errorf("could not find a free name for %q", name)
}

// Copy stores a file that already exists on disk, under its own name.
func Copy(dataDir, source string, now time.Time) (Stored, error) {
	info, err := os.Stat(source)
	if err != nil {
		return Stored{}, err
	}
	if info.IsDir() {
		return Stored{}, fmt.Errorf("%s is a folder, not a file", source)
	}
	in, err := os.Open(source)
	if err != nil {
		return Stored{}, err
	}
	defer func() { _ = in.Close() }()
	return Write(dataDir, filepath.Base(source), in, now)
}

var unsafeRunes = regexp.MustCompile(`[^a-z0-9]+`)

// slug turns a file name into the part of the stored name a person reads.
func slug(name string) string {
	base := strings.TrimSuffix(filepath.Base(name), filepath.Ext(name))
	base = unsafeRunes.ReplaceAllString(strings.ToLower(base), "-")
	base = strings.Trim(base, "-")
	if len(base) > 40 {
		base = strings.TrimRight(base[:40], "-")
	}
	if base == "" {
		return "file"
	}
	return base
}

// tail is four hex characters of randomness: enough to keep same-named
// files apart, short enough to leave the name readable.
func tail() string {
	var b [2]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("%04x", time.Now().UnixNano()&0xffff)
	}
	return hex.EncodeToString(b[:])
}

// ErrNotAnAsset says a reference does not point inside the assets folder.
var ErrNotAnAsset = errors.New("not a reference into the assets folder")

// Normalise turns the forms a reference is written in into the canonical
// `assets/<relative path>`, or reports that it is something else.
//
// Tasks write `assets/...`, relative to the data directory; a document in
// `docs/` writes `../assets/...`, relative to itself, which is the form
// Backlog.md's own repository uses. Both mean the same file. Anything with a
// `..` segment past that, an absolute path or a scheme is refused: this is
// the one place a task body names a file on disk, and it may name nothing
// outside the folder.
func Normalise(ref string) (string, error) {
	ref = strings.TrimSpace(ref)
	ref = strings.TrimPrefix(ref, "./")
	ref = strings.TrimPrefix(ref, "../")
	if strings.ContainsAny(ref, "\\:") || strings.HasPrefix(ref, "/") {
		return "", ErrNotAnAsset
	}
	clean := path.Clean(ref)
	if clean != ref || clean == Dir || !strings.HasPrefix(clean, Dir+"/") {
		return "", ErrNotAnAsset
	}
	if slices.Contains(strings.Split(clean, "/"), "..") {
		return "", ErrNotAnAsset
	}
	return clean, nil
}

// Resolve turns a reference into the path of the file it names, refusing
// anything that would leave the assets folder.
func Resolve(dataDir, ref string) (string, error) {
	clean, err := Normalise(ref)
	if err != nil {
		return "", err
	}
	root := filepath.Join(dataDir, Dir)
	full := filepath.Join(dataDir, filepath.FromSlash(clean))
	rel, err := filepath.Rel(root, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", ErrNotAnAsset
	}
	return full, nil
}

// Serve writes one asset to an HTTP response.
//
// A reference that resolves to nothing, to a folder, or to somewhere outside
// the assets folder is a 404 in every case, which is what Backlog.md's own
// server answers: the response must not say which of those it was.
func Serve(w http.ResponseWriter, r *http.Request, dataDir, ref string) {
	full, err := Resolve(dataDir, ref)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	file, err := os.Open(full)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer func() { _ = file.Close() }()
	info, err := file.Stat()
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", ContentType(full))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeContent(w, r, "", info.ModTime(), file)
}
