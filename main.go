// Command muster is a local-first desktop task manager over Backlog.md projects.
package main

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/FMakareev/muster-backlog/internal/app"
	"github.com/FMakareev/muster-backlog/internal/buildinfo"
	"github.com/FMakareev/muster-backlog/internal/mcpserver"
	"github.com/FMakareev/muster-backlog/internal/registry"
)

// The built frontend is embedded into the binary, so a release is a single file.
//
//go:embed all:frontend/dist
var assets embed.FS

// The application's own icon, carried in the binary.
//
// The same mark the packaging uses, from the same vector, at the size the
// desktop actually draws it: a tray at about twenty-two pixels, a window
// switcher at forty-eight. Embedding the 1024px sheet would mean resampling
// it hard on every draw for nothing.
//
//go:embed build/appicon-256.png
var mark []byte

func main() {
	// One binary, two ways in. `muster mcp` speaks the Model Context Protocol
	// over stdio and never constructs the application, which is what lets an
	// agent use Muster whether or not the window is open - and what an MCP
	// client expects: a process it spawns and talks to over a pipe.
	// Asked before anything is built, because a person checking which version
	// they are running should not have to start a window to find out - and
	// because it is the first line of any bug report.
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "--version", "-version", "-v", "version":
			fmt.Println(buildinfo.Line())
			return
		}
	}

	if len(os.Args) > 1 && os.Args[1] == "mcp" {
		if err := serveMCP(); err != nil && !errors.Is(err, context.Canceled) {
			log.Fatalf("muster mcp: %v", err)
		}
		return
	}

	// The tray builds its icon from this, so it has to be set before anything
	// can create one.
	app.SetMark(mark)

	board := app.NewBoardService()

	a := application.New(application.Options{
		Name:        "Muster",
		Description: "A local-first desktop task manager over all your Backlog.md projects at once",
		Icon:        mark,
		Services: []application.Service{
			application.NewService(app.NewService()),
			application.NewService(board),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
			// The one route that reads the disk: a registered project's
			// assets folder, for the images a task body points at.
			Middleware: app.AssetMiddleware(board),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	window := a.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:  app.MainWindowName,
		Title: "Muster",
		// The window icon is per-platform. Linux is the only platform this
		// release claims, and LinuxWindow is a value rather than a pointer, so
		// setting it here changes nothing else: the GPU policy stays at the
		// same zero value it already had.
		Linux:  application.LinuxWindow{Icon: mark},
		Width:  1280,
		Height: 800,
		// A board over several projects needs room; below this it stops being readable.
		MinWidth:         960,
		MinHeight:        600,
		BackgroundColour: application.NewRGB(15, 17, 21),
		URL:              "/",
		// Files dragged in from the desktop arrive as paths, so a recording
		// is copied on disk rather than read through the window.
		EnableFileDrop: true,
	})

	// A drop names the element it landed on; the field that owns that
	// element takes the files from the event the service publishes.
	window.OnWindowEvent(events.Common.WindowFilesDropped, func(event *application.WindowEvent) {
		target := ""
		if details := event.Context().DropTargetDetails(); details != nil {
			target = details.ElementID
		}
		app.PublishDrop(event.Context().DroppedFiles(), target)
	})

	// Closing the window leaves the application resident when the tray
	// preference is on. The handler reads the preference each time, so
	// changing it in the interface takes effect without a restart.
	app.InstallCloseBehaviour(window)

	if err := a.Run(); err != nil {
		log.Fatal(err)
	}
}

// serveMCP runs the Model Context Protocol server until the client goes away.
//
// Nothing is drawn and no window exists; the registry is read from the same
// place the application reads it, so an agent sees exactly the projects the
// person registered and no others.
func serveMCP() error {
	server, err := mcpserver.New(registry.DefaultPath())
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(),
		syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	return server.Run(ctx)
}
