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
#endif
