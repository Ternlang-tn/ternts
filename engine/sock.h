// What js/sock.tn needs of C: the system's reason for a failure, which can only be asked for at once, and signals.
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <string.h>
#include <unistd.h>
#ifndef _WIN32
#include <poll.h>
#include <sys/socket.h>
#endif

// Each gives what the call gives, or minus the reason.
static int64_t js_recv(int64_t fd, void *p, int64_t n) { ssize_t r; do r = recv((int)fd, p, (size_t)n, 0); while (r < 0 && errno == EINTR); return r < 0 ? -errno : r; }
static int64_t js_ended(int64_t fd) { char c; return recv((int)fd, &c, 1, MSG_PEEK) == 0; }   // closed by the other side, if without TLS's own goodbye
static int64_t js_gone(int64_t fd) { struct pollfd p = { (int)fd, POLLOUT, 0 }; return poll(&p, 1, 0) > 0 && (p.revents & (POLLHUP | POLLERR)) != 0; }   // nobody can read what is written (macOS looks at nothing when no events are asked for)
static int64_t js_bind(int64_t fd, void *at, int64_t n) { return bind((int)fd, (struct sockaddr *)at, (socklen_t)n) < 0 ? -errno : 0; }
static int64_t js_listen(int64_t fd, int64_t n) { return listen((int)fd, (int)n) < 0 ? -errno : 0; }
static int64_t js_connect(int64_t fd, void *at, int64_t n) { return connect((int)fd, (struct sockaddr *)at, (socklen_t)n) < 0 ? -errno : 0; }
static int64_t js_socket(int64_t family) { int fd = socket((int)family, SOCK_STREAM, 0); return fd < 0 ? -errno : fd; }

// Its name, 16 bytes with zeros after it.
static void *js_error_name(int64_t e) {
    static const struct { int e; char name[16]; } all[] = {
        { EACCES, "EACCES" }, { EADDRINUSE, "EADDRINUSE" }, { EADDRNOTAVAIL, "EADDRNOTAVAIL" }, { EAGAIN, "EAGAIN" }, { EBADF, "EBADF" }, { ECONNABORTED, "ECONNABORTED" }, { ECONNREFUSED, "ECONNREFUSED" },
        { ECONNRESET, "ECONNRESET" }, { EHOSTUNREACH, "EHOSTUNREACH" }, { EINVAL, "EINVAL" }, { EMFILE, "EMFILE" }, { ENETDOWN, "ENETDOWN" }, { ENETUNREACH, "ENETUNREACH" }, { ENFILE, "ENFILE" }, { ENOBUFS, "ENOBUFS" }, { ENOENT, "ENOENT" },
        { ENOTCONN, "ENOTCONN" }, { ENOTDIR, "ENOTDIR" }, { EPERM, "EPERM" }, { EPIPE, "EPIPE" }, { ETIMEDOUT, "ETIMEDOUT" }, { EAFNOSUPPORT, "EAFNOSUPPORT" }, { ENOTSOCK, "ENOTSOCK" }, { ENAMETOOLONG, "ENAMETOOLONG" }, { 0, "UNKNOWN" } };
    int i = 0;
    while (all[i].e != 0 && all[i].e != (int)e) i++;
    return (void *)all[i].name;
}

// Signals as bytes of a pipe, so that a task can wait for them as for a socket.
static int js_signals[2] = { -1, -1 };
static void js_on_signal(int sig) { int e = errno; char c = (char)sig; if (write(js_signals[1], &c, 1) < 0) {} errno = e; }
static int64_t js_watch(int64_t sig) {      // the end to read from, or -1
#ifdef _WIN32
    (void)sig; return -1;
#else
    if (js_signals[0] < 0) {
        if (pipe(js_signals) != 0) return -1;
        for (int i = 0; i < 2; i++) { fcntl(js_signals[i], F_SETFL, O_NONBLOCK); fcntl(js_signals[i], F_SETFD, FD_CLOEXEC); }
    }
    struct sigaction a; memset(&a, 0, sizeof a); a.sa_handler = js_on_signal; a.sa_flags = SA_RESTART;
    return sigaction((int)sig, &a, NULL) == 0 ? js_signals[0] : -1;
#endif
}
static void js_unwatch(int64_t sig) { signal((int)sig, SIG_DFL); }
