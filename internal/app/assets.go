package app

import (
	"encoding/base64"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/FMakareev/muster-backlog/internal/assets"
)

// AssetRoute is where the window fetches a project's files from.
//
// Backlog.md's own server answers `/assets/<path>` for the one project it
// runs in. This window shows every registered project, so the project has to
// be named as well: `?project=<registered path>&file=assets/<path>`.
const AssetRoute = "/project-assets"

// EventFilesDropped is published when files are dropped on the window, with
// the element they landed on, so the field that owns that element can take
// them. The drop arrives from the desktop as paths, which is the point: a
// screen recording is copied on disk rather than carried through the bridge.
const EventFilesDropped = "muster:files:dropped"

// FilesDropped is the payload of EventFilesDropped.
type FilesDropped struct {
	// Files are absolute paths on this machine.
	Files []string `json:"files"`
	// Target is the id of the element the files were dropped on, empty when
	// they landed nowhere in particular.
	Target string `json:"target"`
}

func init() {
	// Registered like the other events, so the runtime checks the payload's
	// type instead of warning about an unknown event on every drop.
	application.RegisterEvent[FilesDropped](EventFilesDropped)
}

// PastedFile is a file the window received from the clipboard.
//
// Bytes do not cross the bridge as bytes, so the content is base64. That is
// fine for a screenshot, which is what a paste is; a recording comes in as a
// path through StoreFile instead.
type PastedFile struct {
	Name string `json:"name"`
	Data string `json:"data"`
}

// AssetResult is what storing a file answers with.
type AssetResult struct {
	OK bool `json:"ok"`
	// Ref is how the file is referred to from now on: `assets/...`.
	Ref string `json:"ref"`
	// Name is the file's original name, for the link text.
	Name string `json:"name"`
	// Kind is image, video or file.
	Kind    string   `json:"kind"`
	Problem *Problem `json:"problem"`
}

// StorePastedFile writes clipboard content under a project's assets folder.
func (s *BoardService) StorePastedFile(projectPath string, file PastedFile) AssetResult {
	dataDir, problem := s.assetsHome(projectPath)
	if problem != nil {
		return AssetResult{Problem: problem}
	}
	content, err := base64.StdEncoding.DecodeString(file.Data)
	if err != nil {
		return assetFailed(file.Name, projectPath, fmt.Errorf("the pasted data could not be decoded: %w", err))
	}
	if len(content) == 0 {
		return assetFailed(file.Name, projectPath, fmt.Errorf("the clipboard held an empty file"))
	}
	name := strings.TrimSpace(file.Name)
	if name == "" {
		name = "pasted"
	}
	stored, err := assets.Write(dataDir, name, strings.NewReader(string(content)), time.Now())
	if err != nil {
		return assetFailed(name, projectPath, err)
	}
	return assetStored(stored)
}

// StoreFile copies a file from anywhere on disk under a project's assets
// folder, as a drop or a file dialog hands it over.
func (s *BoardService) StoreFile(projectPath, sourcePath string) AssetResult {
	dataDir, problem := s.assetsHome(projectPath)
	if problem != nil {
		return AssetResult{Problem: problem}
	}
	stored, err := assets.Copy(dataDir, strings.TrimSpace(sourcePath), time.Now())
	if err != nil {
		return assetFailed(sourcePath, projectPath, err)
	}
	return assetStored(stored)
}

// OpenAsset hands a file to whatever the desktop opens it with.
//
// A video or a PDF is not shown in the window; the link opens the file
// where the person already watches or reads such things.
func (s *BoardService) OpenAsset(projectPath, ref string) WriteResult {
	dataDir, problem := s.assetsHome(projectPath)
	if problem != nil {
		return WriteResult{Problem: problem}
	}
	full, err := assets.Resolve(dataDir, ref)
	if err != nil {
		return WriteResult{Problem: &Problem{
			Kind: ProblemFile, Title: "Not a file of this project",
			Detail: fmt.Sprintf("%q does not point into the project's assets folder.", ref),
			Path:   projectPath,
		}}
	}
	app := application.Get()
	if app == nil {
		return WriteResult{Problem: &Problem{
			Kind: ProblemFile, Title: "The file cannot be opened here",
			Detail: "There is no desktop to hand it to.", Path: full,
		}}
	}
	if err := app.Browser.OpenFile(full); err != nil {
		return WriteResult{Problem: &Problem{
			Kind: ProblemFile, Title: "The file could not be opened",
			Detail: err.Error(), Path: full,
		}}
	}
	return writeOK()
}

// AssetMiddleware serves a service's project files to the window.
//
// Everything else the window fetches is the built frontend, embedded in the
// binary; this is the one route that reads the disk, and it reads only a
// registered project's assets folder. A function rather than a method,
// because every exported method of the service is bound into the window and
// the bindings generator would then try to model net/http.
func AssetMiddleware(s *BoardService) application.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != AssetRoute {
				next.ServeHTTP(w, r)
				return
			}
			s.serveAsset(w, r)
		})
	}
}

// serveAsset answers one request on AssetRoute.
func (s *BoardService) serveAsset(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	dataDir, problem := s.assetsHome(query.Get("project"))
	if problem != nil {
		http.NotFound(w, r)
		return
	}
	assets.Serve(w, r, dataDir, query.Get("file"))
}

// PublishDrop publishes a desktop drop to the window.
func PublishDrop(files []string, target string) {
	if len(files) == 0 {
		return
	}
	emit(EventFilesDropped, FilesDropped{Files: files, Target: target})
}

// assetsHome is the data directory of a registered, loaded project.
func (s *BoardService) assetsHome(projectPath string) (string, *Problem) {
	for _, p := range s.store.Projects() {
		if p.Registry.Path == projectPath && p.OK() {
			return p.Registry.Location.DataDir, nil
		}
	}
	return "", &Problem{
		Kind: ProblemRegistry, Title: "No such project",
		Detail: "That project is not registered, or could not be loaded.",
		Path:   projectPath,
	}
}

func assetFailed(name, projectPath string, err error) AssetResult {
	return AssetResult{Problem: &Problem{
		Kind:   ProblemFile,
		Title:  fmt.Sprintf("%s could not be attached", strings.TrimSpace(name)),
		Detail: err.Error(),
		Path:   projectPath,
	}}
}

func assetStored(stored assets.Stored) AssetResult {
	return AssetResult{OK: true, Ref: stored.Ref, Name: stored.Name, Kind: string(stored.Kind)}
}
