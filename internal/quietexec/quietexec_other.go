//go:build !windows

// Package quietexec runs console programs without a console window, which is
// a thing that only happens on Windows.
package quietexec

import "os/exec"

// Quiet does nothing where starting a program opens no window.
func Quiet(*exec.Cmd) {}
