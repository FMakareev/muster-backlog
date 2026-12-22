package store

import (
	"regexp"
	"strings"
)

// idShape is a query that looks like an id: an optional #, an optional
// prefix with its hyphen, and a number with an optional dotted subtask part.
// `42`, `#42`, `task-42`, `TASK-42.1`, `doc-4` and `m-2` all match; the
// needle is already lowercased when it gets here.
var idShape = regexp.MustCompile(`^#?(?:([a-z][a-z0-9]*)-)?(\d+(?:\.\d+)*)$`)

// idQuery is what a person typed when they typed a number.
type idQuery struct {
	// prefix is the kind they named, empty when they typed the number alone.
	prefix string
	// number is the numeric part with leading zeros dropped per segment, so
	// that 42 finds a project that zero-pads to TASK-042.
	number string
}

// parseIDQuery recognises an id-shaped query.
func parseIDQuery(needle string) (idQuery, bool) {
	m := idShape.FindStringSubmatch(needle)
	if m == nil {
		return idQuery{}, false
	}
	return idQuery{prefix: m[1], number: trimZeros(m[2])}, true
}

// splitID takes an entity id apart the same way: TASK-042 is task and 42.
func splitID(id string) (prefix, number string, ok bool) {
	lower := strings.ToLower(strings.TrimSpace(id))
	at := strings.LastIndex(lower, "-")
	if at <= 0 || at == len(lower)-1 {
		return "", "", false
	}
	number = lower[at+1:]
	for _, r := range number {
		if (r < '0' || r > '9') && r != '.' {
			return "", "", false
		}
	}
	return lower[:at], trimZeros(number), true
}

// trimZeros drops leading zeros from every dotted segment: 042.01 is 42.1.
func trimZeros(number string) string {
	segments := strings.Split(number, ".")
	for i, s := range segments {
		t := strings.TrimLeft(s, "0")
		if t == "" {
			t = "0"
		}
		segments[i] = t
	}
	return strings.Join(segments, ".")
}

// idRank says how well an entity's id answers an id-shaped query: 0 when it
// is that id, 1 when its number begins with the typed one - so typing 4
// offers TASK-4 first and TASK-40 after it - and -1 when it does not match.
// A prefix in the query has to be the entity's; a number alone matches any
// kind, since a person who types 4 may be reaching for a task or a document.
func idRank(q idQuery, id string) int {
	prefix, number, ok := splitID(id)
	if !ok || (q.prefix != "" && q.prefix != prefix) {
		return -1
	}
	switch {
	case number == q.number:
		return 0
	case strings.HasPrefix(number, q.number):
		return 1
	default:
		return -1
	}
}
