//go:build windows

// Package quietexec runs console programs without a console window.
//
// Muster is a windowed program on Windows, so it has no console of its own,
// and Windows opens one for every console program it starts. The backlog CLI
// is such a program and every write starts it: without this, moving a card
// flashes a black window over the board.
package quietexec

import (
	"os/exec"
	"syscall"
)

// createNoWindow is CREATE_NO_WINDOW, which syscall does not name.
const createNoWindow = 0x08000000

// Quiet keeps a command from opening a console window.
func Quiet(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
	cmd.SysProcAttr.CreationFlags |= createNoWindow
}
