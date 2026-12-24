// What js/posix.tn needs of C: files by descriptor, child processes, datagram sockets, and descriptors a task can
// wait on for a process's end or a change to a file. Calls give what the system gives, or minus its reason.
// What a call leaves behind (bytes, names) is in a buffer of the thread's own until its next call.
#include <errno.h>
#include <pthread.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>

// (Tern may compile a program in several parts that each include this: what they share is weak, not static.)
#define JS_KEPT __attribute__((weak)) _Thread_local
JS_KEPT char *js_buf;
JS_KEPT int64_t js_len_, js_cap;
static void js_room(int64_t n) { if (js_cap < n) { js_cap = n < 512 ? 512 : n; js_buf = realloc(js_buf, (size_t)js_cap); if (!js_buf) abort(); } }
static void js_add(const void *p, int64_t n) { if (js_len_ + n > js_cap) { int64_t c = js_cap < 512 ? 512 : js_cap; while (c < js_len_ + n) c *= 2; js_cap = c; js_buf = realloc(js_buf, (size_t)c); if (!js_buf) abort(); } memcpy(js_buf + js_len_, p, (size_t)n); js_len_ += n; }
static void *js_data(void) { js_room(1); return js_buf; }
static int64_t js_data_len(void) { return js_len_; }
static void js_copy_in(uint8_t *to, int64_t at, const char *from, int64_t n) { memcpy(to + at, from, (size_t)n); }
static void js_done(void) { js_len_ = 0; if (js_cap > 1 << 18) { free(js_buf); js_buf = NULL; js_cap = 0; } }   // (not kept after a large one)

static void *js_errname(int64_t e) {             // 16 bytes with zeros after the name
#define E(x) { x, #x }
    static const struct { int e; char name[16]; } all[] = { E(EPERM), E(ENOENT), E(ESRCH), E(EINTR), E(EIO), E(ENXIO), E(E2BIG), E(ENOEXEC), E(EBADF), E(ECHILD), E(EAGAIN), E(ENOMEM), E(EACCES), E(EFAULT), E(EBUSY), E(EEXIST), E(EXDEV), E(ENODEV), E(ENOTDIR), E(EISDIR), E(EINVAL), E(ENFILE), E(EMFILE), E(ENOTTY), E(ETXTBSY), E(EFBIG), E(ENOSPC), E(ESPIPE), E(EROFS), E(EMLINK), E(EPIPE), E(ENAMETOOLONG), E(ENOTEMPTY), E(ELOOP),
#ifndef _WIN32
        E(EADDRINUSE), E(EADDRNOTAVAIL), E(EAFNOSUPPORT), E(ECONNREFUSED), E(ECONNRESET), E(EDESTADDRREQ), E(EHOSTUNREACH), E(EISCONN), E(EMSGSIZE), E(ENETDOWN), E(ENETUNREACH), E(ENOBUFS), E(ENOPROTOOPT), E(ENOTCONN), E(ENOTSOCK), E(EOPNOTSUPP), E(ENOTSUP), E(ETIMEDOUT), E(EOVERFLOW), E(ENOSYS), E(EDQUOT),
#endif
        { 0, "UNKNOWN" } };
#undef E
    int i = 0;
    while (all[i].e != 0 && all[i].e != (int)e) i++;
    return (void *)all[i].name;
}

#if !defined(_WIN32) && !defined(__wasm__)
#include <dirent.h>
#include <poll.h>
#include <signal.h>
#include <spawn.h>
#include <time.h>
#include <unistd.h>
#include <sys/ioctl.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <net/if.h>
#ifdef __APPLE__
#include <copyfile.h>
#include <sys/mount.h>
#include <sys/event.h>
#else
#include <sys/epoll.h>
#include <sys/eventfd.h>
#include <sys/inotify.h>
#include <sys/vfs.h>
#include <sys/syscall.h>
#endif

// ---------------------------------------------------------------- files
enum { F_open_, F_close_, F_read_, F_write_, F_stat_, F_fstat_, F_readdir_, F_mkdir_, F_rmdir_, F_unlink_, F_rm_, F_rename_, F_link_, F_symlink_, F_readlink_, F_realpath_, F_access_, F_chmod_, F_fchmod_, F_chown_, F_fchown_, F_utimes_, F_futimes_, F_truncate_, F_ftruncate_, F_fsync_, F_fdatasync_, F_copyfile_, F_mkdtemp_, F_readfile_, F_writefile_, F_statfs_ };

#define OK(call) ((call) < 0 ? -(int64_t)errno : 0)

static void js_put_stat(const struct stat *s) {
    double d[18];
    d[0] = (double)s->st_dev; d[1] = (double)s->st_mode; d[2] = (double)s->st_nlink; d[3] = (double)s->st_uid; d[4] = (double)s->st_gid;
    d[5] = (double)s->st_rdev; d[6] = (double)s->st_blksize; d[7] = (double)s->st_ino; d[8] = (double)s->st_size; d[9] = (double)s->st_blocks;
#ifdef __APPLE__
    struct timespec t[4] = { s->st_atimespec, s->st_mtimespec, s->st_ctimespec, s->st_birthtimespec };
#else
    struct timespec t[4] = { s->st_atim, s->st_mtim, s->st_ctim, s->st_ctim };
#endif
    for (int i = 0; i < 4; i++) { d[10 + 2 * i] = (double)t[i].tv_sec; d[11 + 2 * i] = (double)t[i].tv_nsec; }
    js_add(d, sizeof d);
}

static char *js_join(const char *a, const char *b) {
    size_t n = strlen(a), m = strlen(b);
    char *p = malloc(n + m + 2);
    if (!p) abort();
    memcpy(p, a, n);
    if (n && m && a[n - 1] != '/') p[n++] = '/';
    memcpy(p + n, b, m + 1);
    return p;
}

static int js_by_name(const void *a, const void *b) { return strcmp(*(const char *const *)a + 1, *(const char *const *)b + 1); }
// a directory's entries, sorted, each with its kind before it. -> how many, or minus the reason
static int64_t js_scan(const char *path, char ***out) {
    DIR *d = opendir(path);
    if (!d) return -(int64_t)errno;
    char **l = NULL; int64_t n = 0, cap = 0;
    struct dirent *e;
    while ((e = readdir(d))) {
        if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
        int k = e->d_type == DT_REG ? 1 : e->d_type == DT_DIR ? 2 : e->d_type == DT_LNK ? 3 : e->d_type == DT_FIFO ? 4 : e->d_type == DT_SOCK ? 5 : e->d_type == DT_CHR ? 6 : e->d_type == DT_BLK ? 7 : 0;
        if (e->d_type == DT_UNKNOWN) {
            struct stat s; char *p = js_join(path, e->d_name);
            if (lstat(p, &s) == 0) k = S_ISREG(s.st_mode) ? 1 : S_ISDIR(s.st_mode) ? 2 : S_ISLNK(s.st_mode) ? 3 : S_ISFIFO(s.st_mode) ? 4 : S_ISSOCK(s.st_mode) ? 5 : S_ISCHR(s.st_mode) ? 6 : 7;
            free(p);
        }
        size_t len = strlen(e->d_name);
        char *x = malloc(len + 2);
        if (!x) abort();
        x[0] = (char)('0' + k); memcpy(x + 1, e->d_name, len + 1);
        if (n == cap) { cap = cap ? cap * 2 : 64; l = realloc(l, (size_t)cap * sizeof *l); if (!l) abort(); }
        l[n++] = x;
    }
    closedir(d);
    if (n) qsort(l, (size_t)n, sizeof *l, js_by_name);
    *out = l;
    return n;
}

// Entries as "K name" one after another, each ended by a zero; with `deep`, those below too, breadth first.
static int64_t js_list(const char *root, int deep) {
    char **queue = malloc(sizeof *queue); int64_t at = 0, n = 1, cap = 1;
    queue[0] = strdup("");
    int64_t why = 0;
    while (at < n) {
        char *rel = queue[at++], *full = *rel ? js_join(root, rel) : strdup(root), **l = NULL;
        int64_t k = js_scan(full, &l);
        if (k < 0 && at == 1) why = k;
        for (int64_t i = 0; i < k; i++) {
            char *name = js_join(rel, l[i] + 1);
            js_add(l[i], 1); js_add(name, (int64_t)strlen(name) + 1);
            if (deep && l[i][0] == '2') {
                if (n == cap) { cap *= 2; queue = realloc(queue, (size_t)cap * sizeof *queue); if (!queue) abort(); }
                queue[n++] = name;
            } else free(name);
            free(l[i]);
        }
        free(l); free(full); free(rel);
    }
    free(queue);
    return why;
}

// -> 0, or minus the reason and the path it was about in the buffer
static int64_t js_rm(const char *path, int deep) {
    struct stat s;
    if (lstat(path, &s) != 0) { int e = errno; js_len_ = 0; js_add(path, (int64_t)strlen(path)); return -e; }
    if (!S_ISDIR(s.st_mode)) { if (unlink(path) == 0) return 0; }
    else {
        if (!deep) return -EISDIR;
        DIR *d = opendir(path);
        if (d) {
            struct dirent *e; int64_t r = 0;
            while (r == 0 && (e = readdir(d))) {
                if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
                char *p = js_join(path, e->d_name);
                r = js_rm(p, 1);
                if (r == -ENOENT) r = 0;
                free(p);
            }
            closedir(d);
            if (r) return r;
            if (rmdir(path) == 0) return 0;
        }
    }
    int e = errno; js_len_ = 0; js_add(path, (int64_t)strlen(path)); return -e;
}

static int64_t js_mkdirs(const char *path, int mode) {          // makes what is missing; the first one made is left in the buffer
    if (mkdir(path, (mode_t)mode) == 0) { if (!js_len_) js_add(path, (int64_t)strlen(path)); return 0; }
    int e = errno;
    struct stat s;
    if (e == EEXIST) return stat(path, &s) == 0 && S_ISDIR(s.st_mode) ? 0 : -EEXIST;
    if (e != ENOENT) return -e;
    char *up = strdup(path), *cut = up + strlen(up);
    while (cut > up && cut[-1] == '/') cut--;
    while (cut > up && cut[-1] != '/') cut--;
    while (cut > up + 1 && cut[-1] == '/') cut--;
    *cut = 0;
    int64_t r = *up && strcmp(up, path) ? js_mkdirs(up, mode) : -e;
    free(up);
    if (r) return r == -EEXIST ? -ENOTDIR : r;
    if (mkdir(path, (mode_t)mode) == 0) { if (!js_len_) js_add(path, (int64_t)strlen(path)); return 0; }
    e = errno;
    return e == EEXIST && stat(path, &s) == 0 && S_ISDIR(s.st_mode) ? 0 : -e;
}

static int64_t js_drain_fd(int fd, int64_t hint) {              // all that is left to read, into the buffer
    js_len_ = 0;
    js_room(hint > 0 ? hint + 1 : 8192);
    for (;;) {
        if (js_len_ == js_cap) { js_cap *= 2; js_buf = realloc(js_buf, (size_t)js_cap); if (!js_buf) abort(); }
        ssize_t r = read(fd, js_buf + js_len_, (size_t)(js_cap - js_len_));
        if (r < 0 && errno == EINTR) continue;
        if (r < 0) return -errno;
        if (r == 0) return js_len_;
        js_len_ += r;
    }
}

static int64_t js_write_fd(int fd, const char *p, int64_t n, int64_t at) {
    int64_t done = 0;
    while (done < n) {
        ssize_t w = at < 0 ? write(fd, p + done, (size_t)(n - done)) : pwrite(fd, p + done, (size_t)(n - done), (off_t)(at + done));
        if (w < 0 && errno == EINTR) continue;
        if (w < 0) return done ? done : -errno;
        if (w == 0) break;
        done += w;
    }
    return done;
}

static struct timespec js_time(int64_t us) { struct timespec t = { (time_t)(us / 1000000), (long)(us % 1000000) * 1000 }; if (t.tv_nsec < 0) { t.tv_sec--; t.tv_nsec += 1000000000; } return t; }

static int64_t js_read_at(int64_t fd, uint8_t *to, int64_t off, int64_t n, int64_t at) {
    ssize_t r; do r = at < 0 ? read((int)fd, to + off, (size_t)n) : pread((int)fd, to + off, (size_t)n, (off_t)at); while (r < 0 && errno == EINTR);
    return r < 0 ? -errno : r;
}
static int64_t js_write_at(int64_t fd, const uint8_t *from, int64_t off, int64_t n, int64_t at) { return js_write_fd((int)fd, (const char *)from + off, n, at); }

// a: a path; b: a second one, or bytes (n of them); x, y, z: numbers
static int64_t js_fs(int64_t op, const char *a, const char *b, int64_t n, int64_t x, int64_t y, int64_t z) {
    struct stat s;
    js_len_ = 0;
    switch (op) {
    case F_open_: { int fd; do fd = open(a, (int)x | O_CLOEXEC, (mode_t)y); while (fd < 0 && errno == EINTR); return fd < 0 ? -errno : fd; }
    case F_close_: return OK(close((int)x));
    case F_read_: {
        js_room(y);
        ssize_t r; do r = z < 0 ? read((int)x, js_buf, (size_t)y) : pread((int)x, js_buf, (size_t)y, (off_t)z); while (r < 0 && errno == EINTR);
        if (r < 0) return -errno;
        js_len_ = r;
        return r;
    }
    case F_write_: return js_write_fd((int)x, b, n, z);
    case F_stat_: if ((x ? stat(a, &s) : lstat(a, &s)) != 0) return -errno; js_put_stat(&s); return 0;
    case F_fstat_: if (fstat((int)x, &s) != 0) return -errno; js_put_stat(&s); return 0;
    case F_readdir_: return js_list(a, (int)x);
    case F_mkdir_: return y ? js_mkdirs(a, (int)x) : OK(mkdir(a, (mode_t)x));
    case F_rmdir_: return OK(rmdir(a));
    case F_unlink_: return OK(unlink(a));
    case F_rm_: return js_rm(a, (int)x);
    case F_rename_: return OK(rename(a, b));
    case F_link_: return OK(link(a, b));
    case F_symlink_: return OK(symlink(a, b));
    case F_readlink_: { js_room(4096); ssize_t r = readlink(a, js_buf, 4096); if (r < 0) return -errno; js_len_ = r; return 0; }
    case F_realpath_: { char *r = realpath(a, NULL); if (!r) return -errno; js_add(r, (int64_t)strlen(r)); free(r); return 0; }
    case F_access_: return OK(access(a, (int)x));
    case F_chmod_: return OK(fchmodat(AT_FDCWD, a, (mode_t)x, y ? 0 : AT_SYMLINK_NOFOLLOW));
    case F_fchmod_: return OK(fchmod((int)x, (mode_t)y));
    case F_chown_: return OK(z ? chown(a, (uid_t)x, (gid_t)y) : lchown(a, (uid_t)x, (gid_t)y));
    case F_fchown_: return OK(fchown((int)x, (uid_t)y, (gid_t)z));
    case F_utimes_: { struct timespec t[2] = { js_time(x), js_time(y) }; return OK(utimensat(AT_FDCWD, a, t, z ? 0 : AT_SYMLINK_NOFOLLOW)); }
    case F_futimes_: { struct timespec t[2] = { js_time(y), js_time(z) }; return OK(futimens((int)x, t)); }
    case F_truncate_: return OK(truncate(a, (off_t)x));
    case F_ftruncate_: return OK(ftruncate((int)x, (off_t)y));
    case F_fsync_: return OK(fsync((int)x));
    case F_fdatasync_:
#ifdef __APPLE__
        return OK(fsync((int)x));
#else
        return OK(fdatasync((int)x));
#endif
    case F_copyfile_: {
        int in = open(a, O_RDONLY | O_CLOEXEC);
        if (in < 0) return -errno;
        if (fstat(in, &s) != 0) { int e = errno; close(in); return -e; }
        if (S_ISDIR(s.st_mode)) { close(in); return -ENOTSUP; }
        int out = open(b, O_WRONLY | O_CREAT | O_CLOEXEC | (x & 1 ? O_EXCL : 0), s.st_mode & 07777);
        if (out < 0) { int e = errno; close(in); return -e; }
        struct stat t;
        if (fstat(out, &t) == 0 && t.st_dev == s.st_dev && t.st_ino == s.st_ino) { close(in); close(out); return 0; }
        int64_t r = 0;
        if (ftruncate(out, 0) != 0) r = -errno;
#ifdef __APPLE__
        if (!r && fcopyfile(in, out, NULL, COPYFILE_DATA) != 0) r = -errno;
#else
        char chunk[65536]; ssize_t k;
        while (!r && (k = read(in, chunk, sizeof chunk)) != 0) {
            if (k < 0) { if (errno != EINTR) r = -errno; continue; }
            if (js_write_fd(out, chunk, k, -1) != k) r = -errno;
        }
#endif
        if (!r && fchmod(out, s.st_mode & 07777) != 0) r = -errno;
        close(in);
        if (close(out) != 0 && !r) r = -errno;
        return r;
    }
    case F_statfs_: {
        struct statfs f;
        if (statfs(a, &f) != 0) return -errno;
        double d[7] = { (double)f.f_type, (double)f.f_bsize, (double)f.f_blocks, (double)f.f_bfree, (double)f.f_bavail, (double)f.f_files, (double)f.f_ffree };
        js_add(d, sizeof d);
        return 0;
    }
    case F_mkdtemp_: {
        size_t len = strlen(a);
        js_room((int64_t)len + 7);
        memcpy(js_buf, a, len); memcpy(js_buf + len, "XXXXXX", 7);
        if (!mkdtemp(js_buf)) return -errno;
        js_len_ = (int64_t)len + 6;
        return 0;
    }
    case F_readfile_: {
        int fd = (int)x;
        if (fd < 0) { do fd = open(a, (int)y | O_CLOEXEC, 0666); while (fd < 0 && errno == EINTR); if (fd < 0) return -errno; }
        int64_t hint = fstat(fd, &s) == 0 && S_ISREG(s.st_mode) ? (int64_t)s.st_size : 0;
        int64_t r = hint > 0x7fffffff ? -EFBIG : js_drain_fd(fd, hint);
        if (x < 0) close(fd);
        return r < 0 ? r : 0;
    }
    case F_writefile_: {
        int fd = (int)x;
        if (fd < 0) { do fd = open(a, (int)y | O_CLOEXEC, (mode_t)z); while (fd < 0 && errno == EINTR); if (fd < 0) return -errno; }
        int64_t r = js_write_fd(fd, b, n, -1);
        if (x < 0 && close(fd) != 0 && r >= 0) r = -errno;
        return r < 0 ? r : 0;
    }
    }
    return -ENOSYS;
}

// ---------------------------------------------------------------- descriptors to wait on
// Readable when the descriptor given is, when the process ends, when a watched file changes, or when woken.
static int64_t js_waiter(void) {
#ifdef __APPLE__
    int k = kqueue();
    if (k < 0) return -errno;
    fcntl(k, F_SETFD, FD_CLOEXEC);
    struct kevent e; EV_SET(&e, 1, EVFILT_USER, EV_ADD | EV_CLEAR, 0, 0, 0);
    kevent(k, &e, 1, 0, 0, 0);
    return k;
#else
    int k = epoll_create1(EPOLL_CLOEXEC);
    return k < 0 ? -errno : k;
#endif
}
static void js_wake(int64_t w) {
#ifdef __APPLE__
    struct kevent e; EV_SET(&e, 1, EVFILT_USER, 0, NOTE_TRIGGER, 0, 0);
    kevent((int)w, &e, 1, 0, 0, 0);
#else
    int f = eventfd(1, EFD_CLOEXEC | EFD_NONBLOCK);          // (left open: closing it would take it out of the set)
    struct epoll_event e = { .events = EPOLLIN };
    epoll_ctl((int)w, EPOLL_CTL_ADD, f, &e);
#endif
}
static int64_t js_wait_fd(int64_t w, int64_t fd) {
#ifdef __APPLE__
    struct kevent e; EV_SET(&e, fd, EVFILT_READ, EV_ADD, 0, 0, 0);
    return OK(kevent((int)w, &e, 1, 0, 0, 0));
#else
    struct epoll_event e = { .events = EPOLLIN };
    return OK(epoll_ctl((int)w, EPOLL_CTL_ADD, (int)fd, &e));
#endif
}
static int64_t js_wait_proc(int64_t w, int64_t pid) {         // -> minus the reason when it can't be (it has ended)
#ifdef __APPLE__
    struct kevent e; EV_SET(&e, pid, EVFILT_PROC, EV_ADD, NOTE_EXIT, 0, 0);
    return OK(kevent((int)w, &e, 1, 0, 0, 0));
#else
    int f = (int)syscall(SYS_pidfd_open, (pid_t)pid, 0);
    if (f < 0) return -errno;
    struct epoll_event e = { .events = EPOLLIN };
    return OK(epoll_ctl((int)w, EPOLL_CTL_ADD, f, &e));
#endif
}
// Watches a file or directory. -> the number js_drain will say when it changes (on macOS a descriptor, to be closed
// when done with), or minus the reason
#ifndef __APPLE__
struct js_in { int w, f; };
__attribute__((weak)) struct js_in js_inotify[256];
__attribute__((weak)) pthread_mutex_t js_inotify_mu = PTHREAD_MUTEX_INITIALIZER;     // (several threads may watch: threads.tn)
static int js_inotify_look(int w, int make) {
    for (int i = 0; i < 256; i++) if (js_inotify[i].w == w + 1) return js_inotify[i].f;
    if (!make) return -1;
    for (int i = 0; i < 256; i++) if (!js_inotify[i].w) {
        int f = inotify_init1(IN_NONBLOCK | IN_CLOEXEC);
        struct epoll_event e = { .events = EPOLLIN };
        if (f < 0 || epoll_ctl(w, EPOLL_CTL_ADD, f, &e) < 0) return -1;
        js_inotify[i].w = w + 1; js_inotify[i].f = f;
        return f;
    }
    return -1;
}
static int js_inotify_of(int w, int make) { pthread_mutex_lock(&js_inotify_mu); int f = js_inotify_look(w, make); pthread_mutex_unlock(&js_inotify_mu); return f; }
#endif
static int64_t js_wait_path(int64_t w, const char *path) {
#ifdef __APPLE__
    int f = open(path, O_EVTONLY | O_CLOEXEC);
    if (f < 0) return -errno;
    struct kevent e; EV_SET(&e, f, EVFILT_VNODE, EV_ADD | EV_CLEAR, NOTE_WRITE | NOTE_DELETE | NOTE_EXTEND | NOTE_ATTRIB | NOTE_LINK | NOTE_RENAME | NOTE_REVOKE, 0, 0);
    if (kevent((int)w, &e, 1, 0, 0, 0) < 0) { int why = errno; close(f); return -why; }
    return f;
#else
    int f = js_inotify_of((int)w, 1);
    if (f < 0) return -EMFILE;
    int r = inotify_add_watch(f, path, IN_MODIFY | IN_ATTRIB | IN_CLOSE_WRITE | IN_MOVED_FROM | IN_MOVED_TO | IN_CREATE | IN_DELETE | IN_DELETE_SELF | IN_MOVE_SELF);
    return r < 0 ? -errno : r;
#endif
}
static void js_drain(int64_t w) {                             // takes what it was readable for: the numbers that changed, as text
    js_len_ = 0;
    char one[24];
#ifdef __APPLE__
    struct kevent e[64]; struct timespec none = { 0, 0 };
    int n;
    do {
        n = kevent((int)w, 0, 0, e, 64, &none);
        for (int i = 0; i < n; i++) if (e[i].filter == EVFILT_VNODE) js_add(one, snprintf(one, sizeof one, "%d,", (int)e[i].ident));
    } while (n == 64);
#else
    struct epoll_event e[64]; _Alignas(8) char junk[4096];
    epoll_wait((int)w, e, 64, 0);
    int f = js_inotify_of((int)w, 0);
    ssize_t k;
    while (f >= 0 && (k = read(f, junk, sizeof junk)) > 0)
        for (char *p = junk; p < junk + k; ) { struct inotify_event *v = (struct inotify_event *)p; js_add(one, snprintf(one, sizeof one, "%d,", v->wd)); p += sizeof *v + v->len; }
#endif
}
static void js_waiter_close(int64_t w) {      // (what else the waiter holds: the descriptor itself is net.close's)
#ifndef __APPLE__
    int f = js_inotify_of((int)w, 0);
    if (f >= 0) { close(f); pthread_mutex_lock(&js_inotify_mu); for (int i = 0; i < 256; i++) if (js_inotify[i].w == (int)w + 1) js_inotify[i].w = 0; pthread_mutex_unlock(&js_inotify_mu); }
#else
    (void)w;
#endif
}

// ---------------------------------------------------------------- child processes
#define JS_STDIO 32
JS_KEPT int64_t js_ends[JS_STDIO];
static int64_t js_end(int64_t i) { return i >= 0 && i < JS_STDIO ? js_ends[i] : -1; }

static char **js_split(const char *block, int64_t count) {
    char **l = calloc((size_t)count + 1, sizeof *l);
    if (!l) abort();
    for (int64_t i = 0; i < count; i++) { l[i] = (char *)block; block += strlen(block) + 1; }
    return l;
}

// stdio: for each of the child's descriptors, in order and separated by commas: p (a pipe, whose other end js_end
// gives), i (/dev/null), - (none), or one of ours. -> the pid, or minus the reason
static int64_t js_spawn(const char *file, const char *args, int64_t argc, const char *vars, int64_t envc, const char *cwd, const char *stdio, int64_t detached) {
    int child[JS_STDIO], ours[JS_STDIO], n = 0, why = 0;
    for (const char *p = stdio; *p && n < JS_STDIO; n++) {
        child[n] = ours[n] = -1;
        int made = -1;
        if (*p == 'p') {
            int s[2];
            if (socketpair(AF_UNIX, SOCK_STREAM, 0, s) != 0) why = errno;
            else {
                fcntl(s[0], F_SETFD, FD_CLOEXEC); fcntl(s[1], F_SETFD, FD_CLOEXEC);
                fcntl(s[0], F_SETFL, fcntl(s[0], F_GETFL) | O_NONBLOCK);
#ifdef SO_NOSIGPIPE
                int one = 1; setsockopt(s[0], SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof one);
#endif
                int room = 1 << 17;                      // (the system's 8 KB on macOS would mean a turn of the loop each)
                for (int k = 0; k < 2; k++) { setsockopt(s[k], SOL_SOCKET, SO_SNDBUF, &room, sizeof room); setsockopt(s[k], SOL_SOCKET, SO_RCVBUF, &room, sizeof room); }
                ours[n] = s[0]; made = s[1];
            }
        } else if (*p == 'i') { made = open("/dev/null", O_RDWR | O_CLOEXEC); if (made < 0) why = errno; }
        else if (*p != '-') { made = fcntl(atoi(p), F_DUPFD_CLOEXEC, JS_STDIO); if (made < 0) why = errno; }
        if (made >= 0 && made < JS_STDIO) { int h = fcntl(made, F_DUPFD_CLOEXEC, JS_STDIO); close(made); made = h; }   // (so that putting one in place doesn't overwrite another)
        child[n] = made;
        while (*p && *p != ',') p++;
        if (*p == ',') p++;
    }
    char **argv = js_split(args, argc), **envp = js_split(vars, envc);
    pid_t pid = -1;
    if (!why) {
        posix_spawn_file_actions_t fa;
        posix_spawn_file_actions_init(&fa);
        for (int i = 0; i < n; i++) if (child[i] >= 0) posix_spawn_file_actions_adddup2(&fa, child[i], i);
        if (*cwd) posix_spawn_file_actions_addchdir_np(&fa, cwd);
        posix_spawnattr_t at;
        posix_spawnattr_init(&at);
        sigset_t all, none; sigfillset(&all); sigemptyset(&none);
        posix_spawnattr_setsigdefault(&at, &all);
        posix_spawnattr_setsigmask(&at, &none);
        short flags = POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK;
#ifdef POSIX_SPAWN_CLOEXEC_DEFAULT
        flags |= POSIX_SPAWN_CLOEXEC_DEFAULT;                 // (only what is put in place goes to the child)
#endif
        if (detached) {
#ifdef POSIX_SPAWN_SETSID
            flags |= POSIX_SPAWN_SETSID;
#else
            flags |= POSIX_SPAWN_SETPGROUP;
#endif
        }
        posix_spawnattr_setflags(&at, flags);
        if (strchr(file, '/')) why = posix_spawn(&pid, file, &fa, &at, argv, envp);
        else {                                                // along the PATH the child is given
            const char *path = "/usr/bin:/bin";
            for (int64_t i = 0; i < envc; i++) if (!strncmp(envp[i], "PATH=", 5)) path = envp[i] + 5;
            why = ENOENT;
            int refused = 0;
            while (*file && path) {
                const char *end = strchr(path, ':');
                size_t len = end ? (size_t)(end - path) : strlen(path);
                char *dir = strndup(len ? path : ".", len ? len : 1), *full = js_join(dir, file);
                why = posix_spawn(&pid, full, &fa, &at, argv, envp);
                free(dir); free(full);
                if (why == EACCES) refused = 1;
                if (why != ENOENT && why != ENOTDIR && why != EACCES) break;
                path = end ? end + 1 : NULL;
            }
            if (why && refused) why = EACCES;
        }
        posix_spawn_file_actions_destroy(&fa);
        posix_spawnattr_destroy(&at);
    }
    free(argv); free(envp);
    for (int i = 0; i < JS_STDIO; i++) js_ends[i] = -1;
    for (int i = 0; i < n; i++) {
        if (child[i] >= 0) close(child[i]);
        if (why && ours[i] >= 0) close(ours[i]);
        else js_ends[i] = ours[i];
    }
    return why ? -why : pid;
}

// -> -1 while it runs; its exit status; 1000 + the signal that ended it
static int64_t js_reap(int64_t pid, int64_t wait) {
    int st = 0;
    pid_t r;
    do r = waitpid((pid_t)pid, &st, wait ? 0 : WNOHANG); while (r < 0 && errno == EINTR);
    if (r == 0) return -1;
    if (r < 0) return 0;
    return WIFSIGNALED(st) ? 1000 + WTERMSIG(st) : WEXITSTATUS(st);
}

static int64_t js_now_ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000; }

// spawnSync: runs it to its end. What came from each pipe (descriptor i) is kept for js_output.
struct js_out { char *p; int64_t n, cap; };
JS_KEPT struct js_out js_outs[JS_STDIO];
JS_KEPT int64_t js_status_, js_why_;
static int64_t js_status(void) { return js_status_; }
static int64_t js_why(void) { return js_why_; }
static void *js_output(int64_t i) { return js_outs[i].p ? js_outs[i].p : (char *)""; }
static int64_t js_output_len(int64_t i) { return js_outs[i].n; }
static void js_forget(void) { for (int i = 0; i < JS_STDIO; i++) { free(js_outs[i].p); js_outs[i].p = NULL; js_outs[i].n = js_outs[i].cap = 0; } }
static void js_thread_ends(void) { js_forget(); free(js_buf); js_buf = NULL; js_cap = js_len_ = 0; }      // what these calls keep for each thread

static int64_t js_run(const char *file, const char *args, int64_t argc, const char *vars, int64_t envc, const char *cwd, const char *stdio, int64_t detached,
                      const char *input, int64_t inlen, int64_t has_input, int64_t timeout, int64_t most, int64_t killsig) {
    js_forget();
    js_status_ = -1; js_why_ = 0;
    int64_t pid = js_spawn(file, args, argc, vars, envc, cwd, stdio, detached);
    if (pid < 0) return pid;
    struct pollfd f[JS_STDIO]; int slot[JS_STDIO], n = 0, open_ = 0;
    int64_t sent = 0, total = 0, until = timeout > 0 ? js_now_ms() + timeout : 0;
    for (int i = 0; i < JS_STDIO; i++) if (js_ends[i] >= 0) {
        int fd = (int)js_ends[i];
        slot[n] = i;
        f[n] = (struct pollfd){ fd, POLLIN, 0 };
        if (i == 0) {
            if (has_input && inlen > 0) f[n].events = POLLOUT;
            else { shutdown(fd, SHUT_WR); close(fd); f[n].fd = -1; open_--; }
        }
        n++; open_++;
    }
    int killed = 0;
    while (open_ > 0 && !killed) {
        int wait = -1;
        if (until) { int64_t left = until - js_now_ms(); wait = left > 0 ? (int)left : 0; }
        int r = poll(f, (nfds_t)n, wait);
        if (r < 0 && errno != EINTR) break;
        if (until && js_now_ms() >= until) { js_why_ = ETIMEDOUT; killed = 1; break; }
        for (int i = 0; i < n && !killed; i++) {
            if (f[i].fd < 0 || !f[i].revents) continue;
            int at = slot[i], shut = 0;
            if (f[i].events & POLLOUT) {
                ssize_t w = write(f[i].fd, input + sent, (size_t)(inlen - sent));
                if (w > 0) sent += w;
                if (sent >= inlen || (w < 0 && errno != EAGAIN && errno != EINTR)) { shutdown(f[i].fd, SHUT_WR); shut = 1; }
            } else {
                if (js_outs[at].cap - js_outs[at].n < 65536) {
                    int64_t c = js_outs[at].cap ? js_outs[at].cap * 2 : 65536;
                    js_outs[at].p = realloc(js_outs[at].p, (size_t)c); js_outs[at].cap = c;
                    if (!js_outs[at].p) abort();
                }
                ssize_t got = read(f[i].fd, js_outs[at].p + js_outs[at].n, (size_t)(js_outs[at].cap - js_outs[at].n));
                if (got > 0) {
                    js_outs[at].n += got; total += got;
                    if (most >= 0 && total > most) { js_why_ = ENOBUFS; killed = 1; }
                } else if (got == 0 || (errno != EAGAIN && errno != EINTR)) shut = 1;
            }
            if (shut) { close(f[i].fd); f[i].fd = -1; open_--; }
        }
    }
    if (killed) kill((pid_t)pid, (int)killsig);
    for (int i = 0; i < n; i++) if (f[i].fd >= 0) close(f[i].fd);
    int64_t st = -1, ms = 1;
    while (st < 0) {
        st = js_reap(pid, !until || killed);
        if (st >= 0) break;
        if (js_now_ms() >= until) { js_why_ = ETIMEDOUT; killed = 1; kill((pid_t)pid, (int)killsig); continue; }
        struct timespec t = { 0, (long)ms * 1000000 }; nanosleep(&t, NULL);
        if (ms < 10) ms++;
    }
    js_status_ = st;
    return pid;
}

// ---------------------------------------------------------------- datagrams. Addresses are as sock.tn packs them.
JS_KEPT char js_from[128];
JS_KEPT int64_t js_from_len_;
static void *js_from_ptr(void) { return js_from; }
static int64_t js_from_len(void) { return js_from_len_; }
static int64_t js_udp(int64_t family) {
    int fd = socket((int)family, SOCK_DGRAM, 0);
    if (fd < 0) return -errno;
    fcntl(fd, F_SETFD, FD_CLOEXEC); fcntl(fd, F_SETFL, fcntl(fd, F_GETFL) | O_NONBLOCK);
    return fd;
}
static int64_t js_udp_bind(int64_t fd, const char *at, int64_t n, int64_t reuse, int64_t port_too, int64_t v6only) {
    int one = 1;
    if (reuse) {
        setsockopt((int)fd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
#if defined(__APPLE__)
        setsockopt((int)fd, SOL_SOCKET, SO_REUSEPORT, &one, sizeof one);
#endif
    }
    if (port_too) setsockopt((int)fd, SOL_SOCKET, SO_REUSEPORT, &one, sizeof one);
    if (v6only) setsockopt((int)fd, IPPROTO_IPV6, IPV6_V6ONLY, &one, sizeof one);
    return OK(bind((int)fd, (const struct sockaddr *)at, (socklen_t)n));
}
static int64_t js_udp_connect(int64_t fd, const char *at, int64_t n) {
    if (n == 0) {
        struct sockaddr none; memset(&none, 0, sizeof none); none.sa_family = AF_UNSPEC;
        int r = connect((int)fd, &none, sizeof none);
        return r < 0 && errno != EAFNOSUPPORT && errno != EADDRNOTAVAIL ? -errno : 0;
    }
    return OK(connect((int)fd, (const struct sockaddr *)at, (socklen_t)n));
}
static int64_t js_udp_send(int64_t fd, const char *p, int64_t n, const char *to, int64_t m) {
    ssize_t r;
    do r = m ? sendto((int)fd, p, (size_t)n, 0, (const struct sockaddr *)to, (socklen_t)m) : send((int)fd, p, (size_t)n, 0); while (r < 0 && errno == EINTR);
    return r < 0 ? -errno : r;
}
static int64_t js_udp_recv(int64_t fd) {
    js_room(65536);
    socklen_t m = sizeof js_from;
    ssize_t r;
    do r = recvfrom((int)fd, js_buf, 65536, 0, (struct sockaddr *)js_from, &m); while (r < 0 && errno == EINTR);
    if (r < 0) { js_len_ = 0; return -errno; }
    js_len_ = r; js_from_len_ = m;
    return r;
}
static int js_if4(const char *s, struct in_addr *a) { if (!*s) { a->s_addr = htonl(INADDR_ANY); return 1; } return inet_pton(AF_INET, s, a) == 1; }
static unsigned js_if6(const char *s) { const char *p = strchr(s, '%'); if (p) return if_nametoindex(p + 1); return *s ? if_nametoindex(s) : 0; }
// what: 0 broadcast, 1 ttl, 2 multicast ttl, 3 multicast loop, 4 multicast interface, 5 join, 6 leave, 7/8 set buffer
// sizes (receive, send), 9/10 ask for them
static int64_t js_udp_opt(int64_t sock, int64_t v6, int64_t what, int64_t v, const char *group, const char *iface) {
    int fd = (int)sock, i = (int)v;
    unsigned char c = (unsigned char)v;
    socklen_t m = sizeof i;
    switch (what) {
    case 0: return OK(setsockopt(fd, SOL_SOCKET, SO_BROADCAST, &i, sizeof i));
    case 1: return OK(v6 ? setsockopt(fd, IPPROTO_IPV6, IPV6_UNICAST_HOPS, &i, sizeof i) : setsockopt(fd, IPPROTO_IP, IP_TTL, &i, sizeof i));
    case 2: return OK(v6 ? setsockopt(fd, IPPROTO_IPV6, IPV6_MULTICAST_HOPS, &i, sizeof i) : setsockopt(fd, IPPROTO_IP, IP_MULTICAST_TTL, &c, sizeof c));
    case 3: { unsigned u = (unsigned)v; return OK(v6 ? setsockopt(fd, IPPROTO_IPV6, IPV6_MULTICAST_LOOP, &u, sizeof u) : setsockopt(fd, IPPROTO_IP, IP_MULTICAST_LOOP, &c, sizeof c)); }
    case 4: {
        if (v6) { unsigned u = js_if6(iface); return OK(setsockopt(fd, IPPROTO_IPV6, IPV6_MULTICAST_IF, &u, sizeof u)); }
        struct in_addr a;
        if (!js_if4(iface, &a)) return -EINVAL;
        return OK(setsockopt(fd, IPPROTO_IP, IP_MULTICAST_IF, &a, sizeof a));
    }
    case 5: case 6: {
        if (v6) {
            struct ipv6_mreq r;
            if (inet_pton(AF_INET6, group, &r.ipv6mr_multiaddr) != 1) return -EINVAL;
            r.ipv6mr_interface = js_if6(iface);
            return OK(setsockopt(fd, IPPROTO_IPV6, what == 5 ? IPV6_JOIN_GROUP : IPV6_LEAVE_GROUP, &r, sizeof r));
        }
        struct ip_mreq r;
        if (inet_pton(AF_INET, group, &r.imr_multiaddr) != 1 || !js_if4(iface, &r.imr_interface)) return -EINVAL;
        return OK(setsockopt(fd, IPPROTO_IP, what == 5 ? IP_ADD_MEMBERSHIP : IP_DROP_MEMBERSHIP, &r, sizeof r));
    }
    case 7: return OK(setsockopt(fd, SOL_SOCKET, SO_RCVBUF, &i, sizeof i));
    case 8: return OK(setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &i, sizeof i));
    case 9: case 10: return getsockopt(fd, SOL_SOCKET, what == 9 ? SO_RCVBUF : SO_SNDBUF, &i, &m) < 0 ? -errno : i;
    }
    return -ENOSYS;
}
#else
static int64_t js_fs(int64_t op, const char *a, const char *b, int64_t n, int64_t x, int64_t y, int64_t z) { (void)op; (void)a; (void)b; (void)n; (void)x; (void)y; (void)z; js_len_ = 0; return -ENOSYS; }
static int64_t js_waiter(void) { return -ENOSYS; }
static void js_wake(int64_t w) { (void)w; }
static void js_drain(int64_t w) { (void)w; js_len_ = 0; }
static void js_waiter_close(int64_t w) { (void)w; }
static int64_t js_wait_fd(int64_t w, int64_t fd) { (void)w; (void)fd; return -ENOSYS; }
static int64_t js_wait_proc(int64_t w, int64_t p) { (void)w; (void)p; return -ENOSYS; }
static int64_t js_wait_path(int64_t w, const char *p) { (void)w; (void)p; return -ENOSYS; }
static int64_t js_end(int64_t i) { (void)i; return -1; }
static int64_t js_read_at(int64_t f, uint8_t *t, int64_t o, int64_t n, int64_t a) { (void)f; (void)t; (void)o; (void)n; (void)a; return -ENOSYS; }
static int64_t js_write_at(int64_t f, const uint8_t *t, int64_t o, int64_t n, int64_t a) { (void)f; (void)t; (void)o; (void)n; (void)a; return -ENOSYS; }
static int64_t js_spawn(const char *f, const char *a, int64_t n, const char *e, int64_t m, const char *c, const char *s, int64_t d) { (void)f; (void)a; (void)n; (void)e; (void)m; (void)c; (void)s; (void)d; return -ENOSYS; }
static int64_t js_reap(int64_t p, int64_t w) { (void)p; (void)w; return 0; }
static int64_t js_run(const char *f, const char *a, int64_t n, const char *e, int64_t m, const char *c, const char *s, int64_t d, const char *i, int64_t l, int64_t h, int64_t t, int64_t x, int64_t k) { (void)f; (void)a; (void)n; (void)e; (void)m; (void)c; (void)s; (void)d; (void)i; (void)l; (void)h; (void)t; (void)x; (void)k; return -ENOSYS; }
static int64_t js_status(void) { return 0; }
static int64_t js_why(void) { return 0; }
static void *js_output(int64_t i) { (void)i; return (void *)""; }
static int64_t js_output_len(int64_t i) { (void)i; return 0; }
static void js_forget(void) {}
static void *js_from_ptr(void) { return (void *)""; }
static void js_thread_ends(void) { free(js_buf); js_buf = NULL; js_cap = js_len_ = 0; }
static int64_t js_from_len(void) { return 0; }
static int64_t js_udp(int64_t f) { (void)f; return -ENOSYS; }
static int64_t js_udp_bind(int64_t f, const char *a, int64_t n, int64_t r, int64_t p, int64_t v) { (void)f; (void)a; (void)n; (void)r; (void)p; (void)v; return -ENOSYS; }
static int64_t js_udp_connect(int64_t f, const char *a, int64_t n) { (void)f; (void)a; (void)n; return -ENOSYS; }
static int64_t js_udp_send(int64_t f, const char *p, int64_t n, const char *t, int64_t m) { (void)f; (void)p; (void)n; (void)t; (void)m; return -ENOSYS; }
static int64_t js_udp_recv(int64_t f) { (void)f; return -ENOSYS; }
static int64_t js_udp_opt(int64_t f, int64_t v6, int64_t w, int64_t v, const char *g, const char *i) { (void)f; (void)v6; (void)w; (void)v; (void)g; (void)i; return -ENOSYS; }
#endif

// ------------------------------------------------ the environment
#ifdef _WIN32
#define js_environ _environ
#else
extern char **environ;
#define js_environ environ
#endif
#ifdef _WIN32
static void js_set_zone(const char *name, bool given) { (void)name; (void)given; }     // (Windows has zones of other names)
#else
static void js_set_zone(const char *name, bool given) { if (given) setenv("TZ", name, 1); else unsetenv("TZ"); tzset(); }
#endif
static const char *js_env_at(int64_t i) { return js_environ && js_environ[i] ? js_environ[i] : ""; }   // "NAME=value"; "" after the last

// What p is, in out: 0 nothing, 1 a file, 2 a directory, and 4 more for a link to one; its size; when it was changed.
#if !defined(_WIN32) && !defined(__wasm__)
#include <sys/stat.h>
static bool js_look(const char *p, double *out) {
    struct stat st; bool link = false;
    out[0] = out[1] = out[2] = 0;
    if (lstat(p, &st) != 0) return true;
    if (S_ISLNK(st.st_mode)) { link = true; if (stat(p, &st) != 0) return true; }
    out[0] = (S_ISDIR(st.st_mode) ? 2 : 1) + (link ? 4 : 0);
    out[1] = (double)st.st_size;
#ifdef __APPLE__
    out[2] = (double)st.st_mtimespec.tv_sec + st.st_mtimespec.tv_nsec / 1e9;      // (as Tern's fs.stat gives it)
#else
    out[2] = (double)st.st_mtim.tv_sec + st.st_mtim.tv_nsec / 1e9;
#endif
    return true;
}
#else
static bool js_look(const char *p, double *out) { (void)p; (void)out; return false; }
#endif
