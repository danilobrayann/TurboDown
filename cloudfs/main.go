//go:build windows

// cloudfs — monta a Nuvem 1 do TurboDown como unidade do Windows via WinFsp.
// Uso: cloudfs.exe <porta> <letra:>   (ex.: cloudfs.exe 47831 T:)
// O FS é somente-leitura: navega pastas e abre arquivos sob demanda,
// cada leitura vai pro servidor local do app (Range requests).
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/signal"
	"path"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/winfsp/go-winfsp"
	"github.com/winfsp/go-winfsp/gofs"
)

type entry struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Folder string `json:"folder"`
	Size   int64  `json:"size"`
	Date   int64  `json:"date"`
}

type index struct {
	Dirs  []string `json:"dirs"`
	Files []entry  `json:"files"`
}

var (
	baseURL string
	mu      sync.Mutex
	idx     *index
	idxAt   time.Time
)

func refreshIndex() {
	resp, err := http.Get(baseURL + "/dav-index")
	if err != nil {
		return
	}
	defer resp.Body.Close()
	var ix index
	if json.NewDecoder(resp.Body).Decode(&ix) == nil {
		mu.Lock()
		idx = &ix
		idxAt = time.Now()
		mu.Unlock()
	}
}

func getIndex() *index {
	mu.Lock()
	stale := idx == nil || time.Since(idxAt) > 60*time.Second
	cur := idx
	mu.Unlock()
	if stale {
		go refreshIndex() // atualiza em background; usa o cache atual
		if cur == nil {
			// primeira vez: tenta síncrono
			refreshIndex()
			mu.Lock()
			cur = idx
			mu.Unlock()
		}
	}
	return cur
}

func normName(name string) string {
	name = strings.ReplaceAll(name, "\\", "/")
	name = strings.Trim(name, "/")
	return name
}

// children de um dirPath ('' = raiz): subpastas + arquivos diretos
func childrenOf(ix *index, dirPath string) (dirs []string, files []entry) {
	prefix := dirPath
	if prefix != "" {
		prefix += "/"
	}
	dset := map[string]bool{}
	for _, d := range ix.Dirs {
		if dirPath == "" {
			if i := strings.Index(d, "/"); i > 0 {
				dset[d[:i]] = true
			} else {
				dset[d] = true
			}
		} else if strings.HasPrefix(d, prefix) {
			rest := d[len(prefix):]
			if i := strings.Index(rest, "/"); i > 0 {
				dset[prefix+d[:i]] = true
			} else {
				dset[d] = true
			}
		}
	}
	for d := range dset {
		dirs = append(dirs, d)
	}
	sort.Strings(dirs)
	for _, f := range ix.Files {
		if f.Folder == dirPath {
			files = append(files, f)
		}
	}
	return
}

type fi struct {
	name  string
	size  int64
	isDir bool
	mod   time.Time
}

func (f fi) Name() string       { return f.name }
func (f fi) Size() int64        { return f.size }
func (f fi) Mode() os.FileMode {
	if f.isDir {
		return os.ModeDir | 0755
	}
	return 0444
}
func (f fi) ModTime() time.Time { return f.mod }
func (f fi) IsDir() bool        { return f.isDir }
func (f fi) Sys() any           { return nil }

type cloudFS struct{}

func (cloudFS) OpenFile(name string, flag int, perm os.FileMode) (gofs.File, error) {
	if flag&(os.O_WRONLY|os.O_RDWR|os.O_CREATE|os.O_TRUNC|os.O_APPEND) != 0 {
		return nil, errors.New("filesystem is read-only")
	}
	p := normName(name)
	ix := getIndex()
	if ix == nil {
		return nil, errors.New("cloud index unavailable")
	}
	if p == "" || p == "." {
		return &dirHandle{path: "", ix: ix}, nil
	}
	// é arquivo?
	for _, f := range ix.Files {
		fp := f.Folder
		full := f.Name
		if fp != "" {
			full = fp + "/" + f.Name
		}
		if full == p {
			return &fileHandle{entry: f, base: baseURL, offset: 0}, nil
		}
	}
	// é pasta?
	for _, d := range ix.Dirs {
		if d == p {
			return &dirHandle{path: p, ix: ix}, nil
		}
	}
	return nil, os.ErrNotExist
}

func (cloudFS) Mkdir(name string, perm os.FileMode) error { return errors.New("read-only") }
func (cloudFS) Rename(a, b string) error                 { return errors.New("read-only") }
func (cloudFS) Remove(name string) error                 { return errors.New("read-only") }

func (cloudFS) Stat(name string) (os.FileInfo, error) {
	p := normName(name)
	ix := getIndex()
	if ix == nil {
		return nil, errors.New("cloud index unavailable")
	}
	if p == "" || p == "." {
		return fi{name: "Nuvem", isDir: true, mod: time.Now()}, nil
	}
	for _, f := range ix.Files {
		full := f.Name
		if f.Folder != "" {
			full = f.Folder + "/" + f.Name
		}
		if full == p {
			return fi{name: f.Name, size: f.Size, mod: time.UnixMilli(f.Date)}, nil
		}
	}
	for _, d := range ix.Dirs {
		if d == p {
			return fi{name: path.Base(d), isDir: true, mod: time.Now()}, nil
		}
	}
	return nil, os.ErrNotExist
}

// ── Handle de arquivo: ReadAt via Range GET no servidor local ────────────────
type fileHandle struct {
	entry  entry
	base   string
	offset int64
	closed bool
}

func (h *fileHandle) ReadAt(p []byte, off int64) (int, error) {
	if h.closed {
		return 0, os.ErrClosed
	}
	if off >= h.entry.Size {
		return 0, io.EOF
	}
	end := off + int64(len(p)) - 1
	if end >= h.entry.Size {
		end = h.entry.Size - 1
	}
	req, err := http.NewRequest("GET", fmt.Sprintf("%s/f/%s", h.base, h.entry.ID), nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", off, end))
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 && resp.StatusCode != 206 {
		return 0, fmt.Errorf("http %d", resp.StatusCode)
	}
	n, err := io.ReadFull(resp.Body, p[:end-off+1])
	if err != nil && err != io.ErrUnexpectedEOF && err != io.EOF {
		return n, err
	}
	return n, nil
}

func (h *fileHandle) Read(p []byte) (int, error) {
	n, err := h.ReadAt(p, h.offset)
	h.offset += int64(n)
	return n, err
}

func (h *fileHandle) Write(p []byte) (int, error)         { return 0, errors.New("read-only") }
func (h *fileHandle) WriteAt(p []byte, off int64) (int, error) { return 0, errors.New("read-only") }
func (h *fileHandle) Seek(off int64, whence int) (int64, error) {
	var base int64
	switch whence {
	case io.SeekStart:
		base = 0
	case io.SeekCurrent:
		base = h.offset
	case io.SeekEnd:
		base = h.entry.Size
	}
	h.offset = base + off
	if h.offset < 0 {
		h.offset = 0
	}
	return h.offset, nil
}
func (h *fileHandle) Close() error {
	h.closed = true
	return nil
}
func (h *fileHandle) Readdir(count int) ([]os.FileInfo, error) { return nil, errors.New("not a directory") }
func (h *fileHandle) Stat() (os.FileInfo, error) {
	return fi{name: h.entry.Name, size: h.entry.Size, mod: time.UnixMilli(h.entry.Date)}, nil
}
func (h *fileHandle) Sync() error     { return nil }
func (h *fileHandle) Truncate(s int64) error { return errors.New("read-only") }

// ── Handle de diretório ──────────────────────────────────────────────────────
type dirHandle struct {
	path string
	ix   *index
	pos  int
	kids []os.FileInfo
}

func (d *dirHandle) kidsList() []os.FileInfo {
	if d.kids != nil {
		return d.kids
	}
	dirs, files := childrenOf(d.ix, d.path)
	var out []os.FileInfo
	for _, dd := range dirs {
		out = append(out, fi{name: path.Base(dd), isDir: true, mod: time.Now()})
	}
	for _, f := range files {
		out = append(out, fi{name: f.Name, size: f.Size, mod: time.UnixMilli(f.Date)})
	}
	d.kids = out
	return out
}

func (d *dirHandle) ReadAt(p []byte, off int64) (int, error) { return 0, errors.New("is a directory") }
func (d *dirHandle) Read(p []byte) (int, error)             { return 0, errors.New("is a directory") }
func (d *dirHandle) Write(p []byte) (int, error)            { return 0, errors.New("read-only") }
func (d *dirHandle) WriteAt(p []byte, off int64) (int, error) { return 0, errors.New("read-only") }
func (d *dirHandle) Seek(off int64, whence int) (int64, error) { return 0, nil }
func (d *dirHandle) Close() error                           { return nil }
func (d *dirHandle) Sync() error                            { return nil }
func (d *dirHandle) Truncate(s int64) error                 { return errors.New("read-only") }
func (d *dirHandle) Stat() (os.FileInfo, error) {
	return fi{name: path.Base(d.path), isDir: true, mod: time.Now()}, nil
}
func (d *dirHandle) Readdir(count int) ([]os.FileInfo, error) {
	kids := d.kidsList()
	if d.pos >= len(kids) {
		return nil, io.EOF
	}
	if count <= 0 {
		out := kids[d.pos:]
		d.pos = len(kids)
		return out, nil
	}
	end := d.pos + count
	if end > len(kids) {
		end = len(kids)
	}
	out := kids[d.pos:end]
	d.pos = end
	return out, nil
}

func main() {
	if len(os.Args) < 3 {
		fmt.Fprintln(os.Stderr, "uso: cloudfs.exe <porta> <letra:>")
		os.Exit(1)
	}
	port, letter := os.Args[1], os.Args[2]
	baseURL = "http://127.0.0.1:" + port
	mount := letter
	// Letra simples ("T" ou "T:") vira drive; caminho com \ ou / é mountpoint de pasta
	if !strings.ContainsAny(mount, "\\/") && !strings.HasSuffix(mount, ":") {
		mount += ":"
	}
	refreshIndex()
	behaviour, err := gofs.NewOptions(cloudFS{}, gofs.WithCaseInsensitive(true))
	if err != nil {
		fmt.Fprintln(os.Stderr, "gofs:", err)
		os.Exit(1)
	}
	fs, err := winfsp.Mount(behaviour, mount)
	if err != nil {
		fmt.Fprintln(os.Stderr, "mount falhou:", err)
		os.Exit(1)
	}
	defer fs.Unmount()
	fmt.Printf("Nuvem montada em %s\n", mount)
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt)
	<-sig // fica montado até Ctrl+C / kill
}
