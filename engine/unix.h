// The system calls the engine makes by their own names.
#ifndef JS_UNIX_H
#define JS_UNIX_H
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <unistd.h>
#ifndef _WIN32
#include <netdb.h>
#include <poll.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <sys/time.h>
#define js_span timeval
#else
// (sockets and files: Tern's runtime has these names)
struct js_span { int64_t tv_sec, tv_usec; };
struct js_rusage { struct js_span ru_utime, ru_stime; int64_t ru_maxrss; };
#define rusage js_rusage
#define getrusage(who, u) (memset(u, 0, sizeof *(u)), -1)
#define getppid() 0
#define getuid() 0
#define getgid() 0
#endif
// the name and the service of an address, a line each, in out; 0, 1: it has none, 2: nobody could say
static inline int js_family(int k) { return k == 6 ? AF_INET6 : k == 4 ? AF_INET : AF_UNSPEC; }
static inline int js_name_info(const char *at, int n, char *out, int size) {
    char host[1025], service[64];
    int r = getnameinfo((const struct sockaddr *)at, (socklen_t)n, host, sizeof host, service, sizeof service, NI_NAMEREQD);
    if (r != 0) return r == EAI_AGAIN || r == EAI_FAIL ? 2 : 1;
    size_t a = strlen(host), b = strlen(service);
    if (a + b + 2 > (size_t)size) return 1;
    memcpy(out, host, a); out[a] = 10; memcpy(out + a + 1, service, b + 1);
    return 0;
}
static inline int js_kill(int pid, int sig) { return kill(pid, sig) == 0 ? 0 : -errno; }
#endif
