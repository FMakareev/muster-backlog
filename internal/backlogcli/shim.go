package backlogcli

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// What npm and pnpm install on Windows is not a program.
//
// It is backlog.cmd, a batch file that starts node with the CLI's script, and
// a batch file is run by cmd.exe, which reads the arguments again by its own
// rules. A line break ends the command there, so a description of two
// paragraphs would arrive as its first line; a percent sign expands a
// variable; a quote changes where an argument ends. Every write Muster makes
// passes text a person typed, so none of that is acceptable.
//
// So the batch file is read for what it starts, and that is started directly.

// shimTarget is the quoted path a shim runs, relative to its own folder:
// "%dp0%\node_modules\backlog.md\cli.js" from npm, "%~dp0\..." from pnpm.
var shimTarget = regexp.MustCompile(`(?i)"%~?dp0%?\\?([^"%]+\.(?:js|cjs|mjs|exe))"`)

// isShim reports whether a path is a batch file rather than a program.
func isShim(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".cmd", ".bat":
		return true
	}
	return false
}

// throughShim turns a batch file into the command it wraps.
//
// The answer is a program and the arguments that go before the CLI's own. A
// shim this cannot read is an error rather than something to run anyway: the
// damage it does is to the text of a task, and it does it silently.
func throughShim(path string) (string, []string, error) {
	content, err := os.ReadFile(path)
	if err != nil {
		return "", nil, fmt.Errorf("reading %s: %w", path, err)
	}
	dir := filepath.Dir(path)
	for _, match := range shimTarget.FindAllStringSubmatch(string(content), -1) {
		target := filepath.Join(dir, filepath.FromSlash(strings.ReplaceAll(match[1], `\`, "/")))
		// Both shims mention "%dp0%\node.exe", a node beside themselves that
		// is usually not there. It is the interpreter, not the CLI.
		if strings.EqualFold(filepath.Base(target), "node.exe") {
			continue
		}
		if info, err := os.Stat(target); err != nil || info.IsDir() {
			continue
		}
		if strings.EqualFold(filepath.Ext(target), ".exe") {
			return target, nil, nil
		}
		return nodeFor(dir), []string{target}, nil
	}
	return "", nil, fmt.Errorf("%s is a batch file, and what it starts could not be worked out; "+
		"set the path to backlog.exe in Preferences", path)
}

// nodeFor prefers a node beside the shim, as the shim itself does.
func nodeFor(dir string) string {
	beside := filepath.Join(dir, "node.exe")
	if info, err := os.Stat(beside); err == nil && !info.IsDir() {
		return beside
	}
	return "node"
}
