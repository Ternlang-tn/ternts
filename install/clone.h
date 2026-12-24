// Copies of directories that share their data with the original until one of them is changed.
#include <errno.h>
#include <fcntl.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#if !defined(_WIN32) && !defined(__wasm__)
#include <dirent.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <sys/clonefile.h>
#else
#include <sys/ioctl.h>
#ifndef FICLONE
#define FICLONE _IOW(0x94, 9, int)
#endif
#endif

static bool tn_copy_file(const char *from, const char *to, const struct stat *st) {
#ifdef __APPLE__
    if (clonefile(from, to, CLONE_NOFOLLOW) == 0) return true;
#endif
    int a = open(from, O_RDONLY | O_CLOEXEC), b = -1;
    if (a < 0) return false;
    b = open(to, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, st->st_mode & 0777);
    bool ok = b >= 0;
#ifndef __APPLE__
    if (ok && ioctl(b, FICLONE, a) == 0) goto done;
#endif
    if (ok) {
        static _Thread_local char buf[1 << 17]; ssize_t n;
        while (ok && (n = read(a, buf, sizeof buf)) != 0) {
            if (n < 0) { ok = false; break; }
            for (ssize_t k = 0; k < n; ) { ssize_t w = write(b, buf + k, (size_t)(n - k)); if (w <= 0) { ok = false; break; } k += w; }
        }
    }
#ifndef __APPLE__
done:
#endif
    if (ok) {                                        // (the same time: what goes by size and time still holds)
#ifdef __APPLE__
        struct timespec t[2] = { st->st_atimespec, st->st_mtimespec };
#else
        struct timespec t[2] = { st->st_atim, st->st_mtim };
        fchmod(b, st->st_mode & 0777);
#endif
        futimens(b, t);
    }
    close(a);
    if (b >= 0) close(b);
    return ok;
}

static bool tn_copy_dir(const char *from, const char *to) {
    struct stat st; DIR *d = opendir(from); struct dirent *e; bool ok = true;
    if (!d) return false;
    if (stat(from, &st) != 0 || (mkdir(to, 0700) != 0)) { closedir(d); return false; }
    while (ok && (e = readdir(d))) {
        if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
        char a[4096], b[4096], l[4096]; struct stat s;
        if (snprintf(a, sizeof a, "%s/%s", from, e->d_name) >= (int)sizeof a || snprintf(b, sizeof b, "%s/%s", to, e->d_name) >= (int)sizeof b) { ok = false; break; }
        if (lstat(a, &s) != 0) { ok = false; break; }
        if (S_ISDIR(s.st_mode)) ok = tn_copy_dir(a, b);
        else if (S_ISLNK(s.st_mode)) { ssize_t n = readlink(a, l, sizeof l - 1); ok = n >= 0; if (ok) { l[n] = 0; ok = symlink(l, b) == 0; } }
        else if (S_ISREG(s.st_mode)) ok = tn_copy_file(a, b, &s);
    }
    closedir(d);
    return ok && chmod(to, st.st_mode & 0777) == 0;
}

// `to` must not exist. False: nothing usable is there (errno says why).
static bool tn_clone_dir(const char *from, const char *to) {
#ifdef __APPLE__
    if (clonefile(from, to, CLONE_NOFOLLOW) == 0) return true;
    if (errno != EXDEV && errno != ENOTSUP) return false;
#endif
    return tn_copy_dir(from, to);
}
// Waits until no other process holds this lock; it is held until this one ends or gives it back.
static int64_t tn_lock(const char *path) { int fd = open(path, O_RDWR | O_CREAT | O_CLOEXEC, 0600); if (fd < 0) return -1; while (flock(fd, LOCK_EX) != 0) if (errno != EINTR) { close(fd); return -1; } return fd; }
static void tn_unlock(int64_t fd) { if (fd >= 0) close((int)fd); }
static void tn_touch(const char *path) { utimes(path, 0); }
#else
static bool tn_clone_dir(const char *from, const char *to) { (void)from; (void)to; return false; }
static int64_t tn_lock(const char *path) { (void)path; return -1; }
static void tn_unlock(int64_t fd) { (void)fd; }
static void tn_touch(const char *path) { (void)path; }
#endif
