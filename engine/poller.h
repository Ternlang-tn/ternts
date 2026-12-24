// One poller for all of an engine's sockets (js/poll.tn): kqueue or epoll, told of each socket once. It says when
// something new has come (edges), so that reading again costs no system call; and it is what the loop sleeps on.
#include <stdint.h>
#include <stdlib.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#ifdef __APPLE__
#include <sys/event.h>
#elif defined(__linux__)
#include <sys/epoll.h>
#include <sys/eventfd.h>
#endif
#include "unix.h"

#define JS_POLL_MANY 256
typedef struct { int fd, bell, asleep, n; int64_t ids[JS_POLL_MANY]; char *room; } js_poller;
#define JS_P ((js_poller *)(intptr_t)p)

static int64_t js_poll_new(void) {
    js_poller *q = (js_poller *)calloc(1, sizeof *q);
    if (!q) abort();
    q->fd = q->bell = -1;
    return (int64_t)(intptr_t)q;
}
static int64_t js_poll_open(int64_t p) {    // before the first socket; false: this system has none, each wait is a task's then
    if (JS_P->fd >= 0) return 1;
#if defined(__APPLE__) || defined(__linux__)
    int bell = -1;
#ifdef __APPLE__
    int fd = kqueue();
    struct kevent64_s e; EV_SET64(&e, 0, EVFILT_USER, EV_ADD | EV_CLEAR, 0, 0, 0, 0, 0);
    int bad = fd < 0 || kevent64(fd, &e, 1, NULL, 0, 0, NULL) < 0;
    if (fd >= 0) fcntl(fd, F_SETFD, FD_CLOEXEC);
#else
    int fd = epoll_create1(EPOLL_CLOEXEC); bell = eventfd(0, EFD_NONBLOCK | EFD_CLOEXEC);
    struct epoll_event e = { .events = EPOLLIN | EPOLLET, .data = { .u64 = 0 } };
    int bad = fd < 0 || bell < 0 || epoll_ctl(fd, EPOLL_CTL_ADD, bell, &e) < 0;
#endif
    if (bad) { if (fd >= 0) close(fd); if (bell >= 0) close(bell); return 0; }
    JS_P->bell = bell; __atomic_store_n(&JS_P->fd, fd, __ATOMIC_SEQ_CST);
    return 1;
#else
    return 0;
#endif
}
static int64_t js_poll_fd(int64_t p) { return JS_P->fd; }
static int64_t js_poll_add(int64_t p, int64_t fd, int64_t id) {     // whether it can be waited for
#ifdef __APPLE__
    struct kevent64_s e; EV_SET64(&e, fd, EVFILT_READ, EV_ADD | EV_CLEAR, 0, 0, (uint64_t)id, 0, 0);
    return kevent64(JS_P->fd, &e, 1, NULL, 0, 0, NULL) == 0;
#elif defined(__linux__)
    struct epoll_event e = { .events = EPOLLIN | EPOLLRDHUP | EPOLLET, .data = { .u64 = (uint64_t)id } };
    return epoll_ctl(JS_P->fd, EPOLL_CTL_ADD, (int)fd, &e) == 0;
#else
    (void)p; (void)fd; (void)id; return 0;
#endif
}
// Looks, without waiting, what has come: how many; each is its socket's id times 2, and 1 if that has ended too.
static int64_t js_poll_look(int64_t p) {
    int n = 0;
#ifdef __APPLE__
    struct kevent64_s e[JS_POLL_MANY];
    int k = kevent64(JS_P->fd, NULL, 0, e, JS_POLL_MANY, KEVENT_FLAG_IMMEDIATE, NULL);
    for (int i = 0; i < k; i++) if (e[i].filter == EVFILT_READ) JS_P->ids[n++] = (int64_t)(e[i].udata * 2) | ((e[i].flags & EV_EOF) != 0);
#elif defined(__linux__)
    struct epoll_event e[JS_POLL_MANY];
    int k = epoll_wait(JS_P->fd, e, JS_POLL_MANY, 0);
    for (int i = 0; i < k; i++) if (e[i].data.u64) JS_P->ids[n++] = (int64_t)(e[i].data.u64 * 2) | ((e[i].events & (EPOLLRDHUP | EPOLLHUP | EPOLLERR)) != 0);
#else
    (void)p;
#endif
    return n;
}
static int64_t js_poll_id(int64_t p, int64_t i) { return JS_P->ids[i]; }
static void js_poll_sleep(int64_t p, int64_t yes) { __atomic_store_n(&JS_P->asleep, (int)yes, __ATOMIC_SEQ_CST); __atomic_thread_fence(__ATOMIC_SEQ_CST); }
static void js_poll_ring(int64_t p) {       // from any thread: wakes the loop, if it sleeps
    __atomic_thread_fence(__ATOMIC_SEQ_CST);
    if (!__atomic_load_n(&JS_P->asleep, __ATOMIC_SEQ_CST) || !__atomic_exchange_n(&JS_P->asleep, 0, __ATOMIC_SEQ_CST)) return;
#ifdef __APPLE__
    struct kevent64_s e; EV_SET64(&e, 0, EVFILT_USER, 0, NOTE_TRIGGER, 0, 0, 0, 0);
    kevent64(__atomic_load_n(&JS_P->fd, __ATOMIC_SEQ_CST), &e, 1, NULL, 0, 0, NULL);
#elif defined(__linux__)
    uint64_t one = 1; if (write(JS_P->bell, &one, 8) < 0) {}
#endif
}
static void js_poll_close(int64_t p) {      // (its few bytes stay: somebody may still ring)
    int fd = __atomic_exchange_n(&JS_P->fd, -1, __ATOMIC_SEQ_CST);
    if (fd >= 0) close(fd);
    if (JS_P->bell >= 0) { fd = JS_P->bell; JS_P->bell = -1; close(fd); }
    free(JS_P->room); JS_P->room = NULL;
}
#define JS_ROOM 65536
static void *js_poll_room(int64_t p) {      // where sockets are read into: one place for all of them
    if (!JS_P->room && !(JS_P->room = (char *)malloc(JS_ROOM))) abort();
    return JS_P->room;
}
// The next connection of a listener that doesn't wait, itself not waiting and not passed on; or minus the reason.
static int64_t js_accept(int64_t l) {
#ifdef _WIN32
    (void)l; return -ENOSYS;
#else
    int fd;
    do fd = (int)accept((int)l, NULL, NULL); while (fd < 0 && (errno == EINTR || errno == ECONNABORTED));
    if (fd < 0) return -errno;
    fcntl(fd, F_SETFL, fcntl(fd, F_GETFL) | O_NONBLOCK); fcntl(fd, F_SETFD, FD_CLOEXEC);
#ifdef SO_NOSIGPIPE
    int one = 1; setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &one, sizeof one);
#endif
    return fd;
#endif
}
