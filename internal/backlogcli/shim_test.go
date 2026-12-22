package backlogcli

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// The two batch files as npm and pnpm write them, cut to what matters.
const (
	npmShim = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\n" +
		"SETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST \"%dp0%\\node.exe\" (\r\n" +
		"  SET \"_prog=%dp0%\\node.exe\"\r\n) ELSE (\r\n  SET \"_prog=node\"\r\n)\r\n\r\n" +
		"endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & " +
		"\"%_prog%\"  \"%dp0%\\node_modules\\backlog.md\\cli.js\" %*\r\n"
	pnpmShim = "@SETLOCAL\r\n@IF EXIST \"%~dp0\\node.exe\" (\r\n" +
		"  \"%~dp0\\node.exe\"  \"%~dp0\\global\\v11\\node_modules\\backlog.md\\cli.js\" %*\r\n" +
		") ELSE (\r\n  node  \"%~dp0\\global\\v11\\node_modules\\backlog.md\\cli.js\" %*\r\n)\r\n"
)

func place(t *testing.T, path, content string) string {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o755); err != nil {
		t.Fatal(err)
	}
	return path
}

// A batch file is read again by cmd.exe, which cuts an argument at a line
// break. What it wraps is started instead.
func TestABatchFileIsReplacedByWhatItStarts(t *testing.T) {
	for name, c := range map[string]struct{ shim, script string }{
		"npm":  {npmShim, "node_modules/backlog.md/cli.js"},
		"pnpm": {pnpmShim, "global/v11/node_modules/backlog.md/cli.js"},
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			shim := place(t, filepath.Join(dir, "backlog.cmd"), c.shim)
			script := place(t, filepath.Join(dir, filepath.FromSlash(c.script)), "//")

			program, before, err := throughShim(shim)
			if err != nil {
				t.Fatal(err)
			}
			if program != "node" || len(before) != 1 || before[0] != script {
				t.Errorf("runs %q %q, want node %q", program, before, script)
			}

			// A node beside the shim is the one the shim itself would use.
			node := place(t, filepath.Join(dir, "node.exe"), "")
			if program, _, _ := throughShim(shim); program != node {
				t.Errorf("runs %q, want the node beside it", program)
			}
		})
	}
}

// Running it anyway would damage what a person wrote without saying so.
func TestABatchFileThatCannotBeReadIsRefused(t *testing.T) {
	shim := place(t, filepath.Join(t.TempDir(), "backlog.cmd"), "@echo off\r\nsomething %*\r\n")
	_, err := NewAt(shim)
	if err == nil || !strings.Contains(err.Error(), "Preferences") {
		t.Errorf("err = %v, want a refusal that says what to do", err)
	}
}

// Two PATH variables would leave the CLI with only the second.
func TestThePathIsExtendedRatherThanDuplicated(t *testing.T) {
	paths := 0
	for _, entry := range Environment() {
		key, value, _ := strings.Cut(entry, "=")
		if key != "PATH" && (runtime.GOOS != "windows" || !strings.EqualFold(key, "PATH")) {
			continue
		}
		paths++
		if !strings.HasPrefix(value, os.Getenv("PATH")) {
			t.Error("the owner's own PATH is not first")
		}
	}
	if paths != 1 {
		t.Errorf("%d PATH variables, want one", paths)
	}
}
